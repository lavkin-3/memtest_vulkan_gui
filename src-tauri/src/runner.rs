//! Запуск memtest_vulkan.exe: скрытое окно, построчный стриминг stdout/stderr,
//! парсинг, ограничение по времени, принудительная остановка всего дерева процессов.

use crate::error::{AppError, AppResult};
use crate::parser::{explain_fatal, GpuInfo, LineKind, Parser, Snapshot, TestState};
use crate::settings;
use crate::AppState;
use serde::{Deserialize, Serialize};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::process::Command;
use tokio::sync::mpsc;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StopReason {
    User,
    Limit,
    StandardPass,
    Exit,
}

impl StopReason {
    fn as_str(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::Limit => "limit",
            Self::StandardPass => "standard_pass",
            Self::Exit => "exit",
        }
    }
}

pub type ReasonSlot = Arc<Mutex<Option<StopReason>>>;

pub struct ActiveTest {
    pub pid: u32,
    pub reason: ReasonSlot,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartArgs {
    /// Номер GPU (1-based, как печатает утилита).
    pub gpu_index: Option<u32>,
    /// Объём тестируемой памяти в МБ (второй позиционный аргумент утилиты — байты).
    pub memory_mb: Option<u64>,
    /// Жёсткий лимит времени: по истечении процесс принудительно останавливается.
    pub time_limit_secs: Option<u64>,
    /// Остановить тест сразу после «Standard 5-minute test PASSed».
    pub stop_on_standard_pass: bool,
    /// Ожидаемая длительность — только для расчёта прогресса.
    pub expected_secs: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
struct LogLine {
    stream: &'static str,
    text: String,
    kind: LineKind,
    t: f64,
}

type LineMsg = (&'static str, String);

fn hidden_command(exe: &std::path::Path) -> Command {
    let mut cmd = Command::new(exe);
    if let Some(dir) = exe.parent() {
        cmd.current_dir(dir);
    }
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn spawn_error(e: &std::io::Error) -> AppError {
    match e.raw_os_error() {
        Some(225) | Some(226) => AppError::new(
            "av_blocked",
            "Запуск memtest_vulkan.exe заблокирован антивирусом. Добавьте файл в исключения (Windows Defender → Защита от вирусов → Исключения) и повторите.",
        ),
        Some(193) => AppError::new(
            "corrupt",
            "memtest_vulkan.exe повреждён или не является приложением Windows x64. Скачайте утилиту заново (Настройки → Перекачать).",
        ),
        Some(5) | Some(32) => AppError::new(
            "file_locked",
            "Нет доступа к memtest_vulkan.exe (файл занят или заблокирован антивирусом). Подождите и повторите.",
        ),
        Some(2) | Some(3) => AppError::new("not_found", "memtest_vulkan.exe не найден — возможно, его удалили. Скачайте утилиту заново."),
        _ => AppError::new("spawn_failed", format!("Не удалось запустить memtest_vulkan.exe: {e}")),
    }
}

/// Читает поток побайтово, режет на строки по \n и \r (прогресс-строки с \r тоже не теряются).
/// Недописанная строка без перевода строки сбрасывается через 300 мс.
fn spawn_reader<R>(mut r: R, stream: &'static str, tx: mpsc::UnboundedSender<LineMsg>)
where
    R: AsyncRead + Unpin + Send + 'static,
{
    tokio::spawn(async move {
        let mut buf = [0u8; 8192];
        let mut acc: Vec<u8> = Vec::new();
        let flush = |acc: &mut Vec<u8>| {
            if !acc.is_empty() {
                let text = String::from_utf8_lossy(acc).trim_end().to_string();
                acc.clear();
                if !text.is_empty() {
                    let _ = tx.send((stream, text));
                }
            }
        };
        loop {
            match tokio::time::timeout(Duration::from_millis(300), r.read(&mut buf)).await {
                Err(_) => flush(&mut acc),
                Ok(Ok(0)) | Ok(Err(_)) => break,
                Ok(Ok(n)) => {
                    for &b in &buf[..n] {
                        if b == b'\n' || b == b'\r' {
                            flush(&mut acc);
                        } else {
                            acc.push(b);
                        }
                    }
                }
            }
        }
        flush(&mut acc);
    });
}

/// Убивает процесс вместе с деревом потомков: `taskkill /F /T /PID`.
pub async fn kill_tree(pid: u32) {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
    let _ = Command::new(format!("{root}\\System32\\taskkill.exe"))
        .args(["/F", "/T", "/PID", &pid.to_string()])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .await;
}

/// Синхронный вариант — для закрытия окна приложения.
pub fn kill_tree_blocking(pid: u32) {
    use std::os::windows::process::CommandExt;
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
    let _ = std::process::Command::new(format!("{root}\\System32\\taskkill.exe"))
        .args(["/F", "/T", "/PID", &pid.to_string()])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

async fn request_stop(pid: u32, slot: &ReasonSlot, why: StopReason) {
    {
        let mut g = slot.lock().unwrap();
        if g.is_none() {
            *g = Some(why);
        }
    }
    kill_tree(pid).await;
}

pub async fn stop(state: &AppState) {
    let active = state.test.lock().unwrap().as_ref().map(|a| (a.pid, a.reason.clone()));
    if let Some((pid, reason)) = active {
        request_stop(pid, &reason, StopReason::User).await;
    }
}

pub fn start(app: &AppHandle, state: &AppState, args: StartArgs) -> AppResult<()> {
    let exe = settings::binary_path(app)?;

    let mut cmd = hidden_command(&exe);
    if let Some(gpu) = args.gpu_index.or(args.memory_mb.map(|_| 1)) {
        cmd.arg(gpu.to_string());
    }
    if let Some(mb) = args.memory_mb.filter(|m| *m > 0) {
        cmd.arg((mb.saturating_mul(1024 * 1024)).to_string());
    }

    let reason: ReasonSlot = Arc::new(Mutex::new(None));
    let (child, pid) = {
        let mut slot = state.test.lock().unwrap();
        if slot.is_some() {
            return Err(AppError::new("already_running", "Тест уже выполняется."));
        }
        let child = cmd.spawn().map_err(|e| spawn_error(&e))?;
        let pid = child.id().ok_or_else(|| AppError::new("spawn_failed", "Процесс завершился сразу после запуска."))?;
        *slot = Some(ActiveTest { pid, reason: reason.clone() });
        (child, pid)
    };

    let app = app.clone();
    tauri::async_runtime::spawn(run_loop(app, child, pid, args, reason));
    Ok(())
}

fn fmt_duration(secs: f64) -> String {
    let s = secs.max(0.0) as u64;
    if s >= 3600 {
        format!("{} ч {} мин", s / 3600, (s % 3600) / 60)
    } else if s >= 60 {
        format!("{} мин {} с", s / 60, s % 60)
    } else {
        format!("{s} с")
    }
}

fn flush(app: &AppHandle, batch: &mut Vec<LogLine>, snap: &Snapshot) {
    if !batch.is_empty() {
        let _ = app.emit("test://lines", &*batch);
        batch.clear();
    }
    let _ = app.emit("test://snapshot", snap);
}

async fn run_loop(app: AppHandle, mut child: tokio::process::Child, pid: u32, args: StartArgs, reason: ReasonSlot) {
    let started = Instant::now();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let _stdin = child.stdin.take(); // держим открытым, чтобы утилита не получила EOF

    let (tx, mut rx) = mpsc::unbounded_channel::<LineMsg>();
    if let Some(o) = stdout {
        spawn_reader(o, "out", tx.clone());
    }
    if let Some(e) = stderr {
        spawn_reader(e, "err", tx.clone());
    }
    drop(tx);

    let mut parser = Parser::default();
    parser.snap.state = TestState::Testing;
    parser.snap.phase = "Запуск утилиты…".into();
    parser.snap.gpu_index = args.gpu_index;
    parser.snap.time_limit_secs = args.time_limit_secs;
    let _ = app.emit("test://snapshot", &parser.snap);

    let mut batch: Vec<LogLine> = Vec::new();
    let mut tick = tokio::time::interval(Duration::from_millis(150));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut last_snap = Instant::now();
    let mut dirty = false;
    let mut kill_sent = false;
    let mut exit_status: Option<std::io::Result<std::process::ExitStatus>> = None;
    let mut exit_at: Option<Instant> = None;

    loop {
        tokio::select! {
            st = child.wait(), if exit_status.is_none() => {
                exit_status = Some(st);
                exit_at = Some(Instant::now());
            }
            msg = rx.recv() => match msg {
                Some((stream, text)) => {
                    let kind = parser.feed(&text);
                    batch.push(LogLine { stream, text, kind, t: started.elapsed().as_secs_f64() });
                    dirty = true;
                    if !kill_sent {
                        if parser.snap.standard_passed && args.stop_on_standard_pass {
                            kill_sent = true;
                            request_stop(pid, &reason, StopReason::StandardPass).await;
                        } else if parser.press_key_seen {
                            // Утилита закончила и ждёт нажатия клавиши — завершаем её сами.
                            kill_sent = true;
                            request_stop(pid, &reason, StopReason::Exit).await;
                        }
                    }
                }
                None => break,
            },
            _ = tick.tick() => {
                let elapsed = started.elapsed().as_secs_f64();
                parser.snap.elapsed_secs = elapsed;
                parser.snap.progress = match (args.expected_secs.or(args.time_limit_secs), parser.snap.standard_passed) {
                    (_, true) => Some(1.0),
                    (Some(t), false) if t > 0 => Some((elapsed / t as f64).min(0.99)),
                    _ => None,
                };
                if !kill_sent {
                    if let Some(limit) = args.time_limit_secs {
                        if elapsed >= limit as f64 {
                            kill_sent = true;
                            request_stop(pid, &reason, StopReason::Limit).await;
                        }
                    }
                }
                if exit_at.map_or(false, |t| t.elapsed() > Duration::from_secs(2)) {
                    break;
                }
                if dirty || last_snap.elapsed() >= Duration::from_millis(500) || !batch.is_empty() {
                    flush(&app, &mut batch, &parser.snap);
                    last_snap = Instant::now();
                    dirty = false;
                }
            }
        }
    }

    // Дожидаемся завершения процесса (на случай, если закрылись только пайпы).
    let status = match exit_status {
        Some(s) => s,
        None => match tokio::time::timeout(Duration::from_secs(3), child.wait()).await {
            Ok(s) => s,
            Err(_) => {
                kill_tree(pid).await;
                child.wait().await
            }
        },
    };

    let why = *reason.lock().unwrap();
    let code = status.ok().and_then(|s| s.code());
    let elapsed = started.elapsed().as_secs_f64();
    {
        let s = &mut parser.snap;
        s.elapsed_secs = elapsed;
        s.exit_code = code;
        s.stop_reason = why.map(|w| w.as_str().to_string());
        let (state, msg) = verdict(s, why, code, parser.final_pass_seen);
        s.state = state;
        s.message = Some(msg);
        if s.state != TestState::Testing {
            s.phase = match s.state {
                TestState::Pass => "Завершено".into(),
                TestState::Fail => "Тест не пройден".into(),
                _ => "Остановлено".into(),
            };
        }
        if s.state == TestState::Pass {
            s.progress = Some(1.0);
        }
    }

    app.state::<AppState>().test.lock().unwrap().take();
    flush(&app, &mut batch, &parser.snap);
}

fn verdict(s: &Snapshot, why: Option<StopReason>, code: Option<i32>, final_pass: bool) -> (TestState, String) {
    if s.error_events > 0 {
        return (
            TestState::Fail,
            format!(
                "Обнаружены ошибки памяти: {} событий, {} ошибочных слов. Это признак аппаратной проблемы (VRAM, разгон, питание или охлаждение).",
                s.error_events, s.total_errors
            ),
        );
    }
    if let Some(f) = &s.fatal {
        return (TestState::Fail, explain_fatal(f));
    }
    if s.iteration == 0 {
        return match why {
            Some(StopReason::User) => (TestState::Idle, "Тест остановлен до завершения первой итерации.".into()),
            _ => (
                TestState::Fail,
                match code {
                    Some(c) if c != 0 => format!(
                        "Утилита завершилась до начала теста (код 0x{:08X}). Проверьте драйвер видеокарты и поддержку Vulkan 1.1.",
                        c as u32
                    ),
                    _ => "Утилита завершилась, не выполнив ни одной итерации. Вероятно, нет Vulkan-совместимой видеокарты или драйвер её не отдаёт.".into(),
                },
            ),
        };
    }
    let t = fmt_duration(s.elapsed_secs);
    match why {
        Some(StopReason::StandardPass) => (
            TestState::Pass,
            format!("Стандартный 5-минутный тест пройден за {t}: ошибок не найдено ({} итераций).", s.iteration),
        ),
        Some(StopReason::Limit) => (
            TestState::Pass,
            format!("Лимит времени достигнут ({t}): ошибок не найдено ({} итераций).", s.iteration),
        ),
        Some(StopReason::User) => {
            let tail = if s.standard_passed || s.elapsed_secs >= 360.0 {
                ""
            } else {
                " Тест был короче рекомендуемых 6 минут — редкие ошибки могли не проявиться."
            };
            (TestState::Pass, format!("Остановлено пользователем через {t}: ошибок не найдено ({} итераций).{tail}", s.iteration))
        }
        Some(StopReason::Exit) | None => match code {
            Some(c) if c != 0 && !final_pass && why.is_none() => (
                TestState::Fail,
                format!(
                    "Процесс аварийно завершился (код 0x{:08X}) через {t}. Возможен сбой драйвера или перезагрузка GPU.",
                    c as u32
                ),
            ),
            _ => (TestState::Pass, format!("Тест завершён за {t}: ошибок не найдено ({} итераций).", s.iteration)),
        },
    }
}

/// Сканирует список видеокарт: запускает утилиту без аргументов, читает шапку и сразу останавливает.
pub async fn list_gpus(app: &AppHandle, state: &AppState) -> AppResult<Vec<GpuInfo>> {
    if state.test.lock().unwrap().is_some() {
        return Err(AppError::new("already_running", "Нельзя сканировать видеокарты во время теста."));
    }
    let exe = settings::binary_path(app)?;
    let mut child = hidden_command(&exe).spawn().map_err(|e| spawn_error(&e))?;
    let pid = child.id().unwrap_or(0);
    let _stdin = child.stdin.take();
    let (tx, mut rx) = mpsc::unbounded_channel::<LineMsg>();
    if let Some(o) = child.stdout.take() {
        spawn_reader(o, "out", tx.clone());
    }
    if let Some(e) = child.stderr.take() {
        spawn_reader(e, "err", tx.clone());
    }
    drop(tx);

    let mut parser = Parser::default();
    let deadline = tokio::time::sleep(Duration::from_secs(12));
    tokio::pin!(deadline);
    loop {
        tokio::select! {
            msg = rx.recv() => match msg {
                Some((_, line)) => {
                    parser.feed(&line);
                    if parser.list_done || parser.snap.fatal.is_some() || parser.press_key_seen { break; }
                }
                None => break,
            },
            _ = &mut deadline => break,
        }
    }
    if pid != 0 {
        kill_tree(pid).await;
    }
    let _ = tokio::time::timeout(Duration::from_secs(3), child.wait()).await;

    if !parser.gpus.is_empty() {
        return Ok(parser.gpus);
    }
    match &parser.snap.fatal {
        Some(f) => Err(AppError::new("vulkan", explain_fatal(f))),
        None => Err(AppError::new(
            "vulkan",
            "Vulkan-видеокарты не найдены. Проверьте, что установлен актуальный драйвер видеокарты с поддержкой Vulkan 1.1.",
        )),
    }
}
