//! Загрузка memtest_vulkan.exe из GitHub Releases (в Rust-бэкенде, без CORS)
//! с прогрессом, отменой, распаковкой .zip и проверкой sha256 (если GitHub отдаёт digest).

use crate::error::{io_error, AppError, AppResult};
use crate::settings::{self, BinaryStatus, EXE_NAME};
use futures_util::StreamExt;
use reqwest::header::HeaderMap;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

const LATEST_URL: &str = "https://api.github.com/repos/GpuZelenograd/memtest_vulkan/releases/latest";
const USER_AGENT: &str = "memtest-vulkan-gui/0.1 (+https://github.com/GpuZelenograd/memtest_vulkan)";

#[derive(Debug, Deserialize, Clone)]
struct Asset {
    name: String,
    #[serde(default)]
    size: u64,
    browser_download_url: String,
    /// Например "sha256:abcd…" (есть в новых ответах GitHub API).
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Debug, Serialize, Clone)]
pub struct ReleaseInfo {
    pub tag: String,
    pub asset: String,
    pub size: u64,
}

#[derive(Debug, Serialize, Clone)]
struct Progress<'a> {
    /// "resolving" | "downloading" | "extracting" | "done"
    phase: &'a str,
    downloaded: u64,
    total: Option<u64>,
    percent: Option<f64>,
    asset: &'a str,
    version: &'a str,
}

fn client() -> AppResult<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| AppError::new("http", format!("Не удалось создать HTTP-клиент: {e}")))
}

fn network_error(e: reqwest::Error) -> AppError {
    if e.is_timeout() {
        AppError::new("offline", "Превышено время ожидания ответа от GitHub. Проверьте подключение к интернету.")
    } else if e.is_connect() || e.is_request() {
        AppError::new(
            "offline",
            "Нет подключения к интернету или GitHub недоступен (проверьте сеть, VPN и прокси).",
        )
    } else if e.is_body() || e.is_decode() {
        AppError::new("offline", "Соединение прервалось во время загрузки. Повторите попытку.")
    } else {
        AppError::new("http", format!("Сетевая ошибка: {e}"))
    }
}

fn http_error(status: reqwest::StatusCode, headers: &HeaderMap) -> AppError {
    let remaining = headers.get("x-ratelimit-remaining").and_then(|v| v.to_str().ok());
    if status.as_u16() == 429 || (status.as_u16() == 403 && remaining == Some("0")) {
        let wait = headers
            .get("x-ratelimit-reset")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<u64>().ok())
            .and_then(|reset| {
                let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
                Some(reset.saturating_sub(now).div_ceil(60).max(1))
            });
        let hint = wait.map(|m| format!(" Лимит сбросится примерно через {m} мин.")).unwrap_or_default();
        return AppError::new(
            "rate_limit",
            format!(
                "Превышен лимит запросов GitHub API (60 в час без авторизации).{hint} \
                 Либо скачайте memtest_vulkan.exe вручную и нажмите «Выбрать вручную»."
            ),
        );
    }
    match status.as_u16() {
        403 => AppError::new("http", "GitHub отклонил запрос (HTTP 403). Возможно, доступ блокирует прокси или VPN."),
        404 => AppError::new("no_asset", "Релиз memtest_vulkan не найден в репозитории GitHub (HTTP 404)."),
        s if s >= 500 => AppError::new("http", format!("Сервер GitHub временно недоступен (HTTP {s}). Попробуйте позже.")),
        s => AppError::new("http", format!("GitHub вернул ошибку HTTP {s}.")),
    }
}

async fn fetch_release(client: &reqwest::Client) -> AppResult<Release> {
    let resp = client
        .get(LATEST_URL)
        .header("Accept", "application/vnd.github+json")
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .map_err(network_error)?;
    if !resp.status().is_success() {
        return Err(http_error(resp.status(), resp.headers()));
    }
    resp.json::<Release>()
        .await
        .map_err(|e| AppError::new("http", format!("Некорректный ответ GitHub API: {e}")))
}

/// Выбор Windows-ассета: прямой .exe предпочтительнее, затем .zip.
fn pick_asset(assets: &[Asset]) -> Option<&Asset> {
    const BAD: [&str; 9] = ["linux", "macos", "darwin", "android", ".tar", ".xz", ".sha", ".sig", ".txt"];
    assets
        .iter()
        .filter_map(|a| {
            let n = a.name.to_lowercase();
            if !n.contains("memtest_vulkan") || BAD.iter().any(|b| n.contains(b)) {
                return None;
            }
            let mut score = if n.ends_with(".exe") {
                100
            } else if n.ends_with(".zip") {
                50
            } else {
                return None;
            };
            if n.contains("win") {
                score += 10;
            }
            if n.contains("x86_64") || n.contains("x64") || n.contains("amd64") {
                score += 5;
            }
            if n.contains("aarch64") || n.contains("arm") {
                score -= 40;
            }
            Some((score, a))
        })
        .max_by_key(|(s, _)| *s)
        .map(|(_, a)| a)
}

pub async fn fetch_latest() -> AppResult<ReleaseInfo> {
    let client = client()?;
    let rel = fetch_release(&client).await?;
    let asset = pick_asset(&rel.assets).ok_or_else(no_asset_error)?;
    Ok(ReleaseInfo { tag: rel.tag_name.clone(), asset: asset.name.clone(), size: asset.size })
}

fn no_asset_error() -> AppError {
    AppError::new(
        "no_asset",
        "В последнем релизе нет сборки для Windows (.exe или .zip). Скачайте утилиту вручную со страницы релизов.",
    )
}

fn extract_exe(zip_path: &Path, out: &Path) -> AppResult<()> {
    let file = std::fs::File::open(zip_path).map_err(|e| io_error("Не удалось открыть архив", &e))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError::new("zip", format!("Архив повреждён или имеет неизвестный формат: {e}")))?;

    let mut chosen: Option<usize> = None;
    for i in 0..archive.len() {
        let Ok(entry) = archive.by_index(i) else { continue };
        let name = entry.name().to_lowercase();
        if entry.is_dir() || !name.ends_with(".exe") {
            continue;
        }
        let preferred = name.contains("memtest_vulkan");
        if chosen.is_none() || preferred {
            chosen = Some(i);
        }
        if preferred {
            break;
        }
    }
    let idx = chosen.ok_or_else(|| AppError::new("zip", "В архиве не найден .exe файл."))?;
    let mut entry = archive
        .by_index(idx)
        .map_err(|e| AppError::new("zip", format!("Не удалось прочитать файл из архива: {e}")))?;
    let mut dst = std::fs::File::create(out).map_err(|e| io_error("Не удалось создать файл", &e))?;
    std::io::copy(&mut entry, &mut dst).map_err(|e| io_error("Не удалось распаковать файл", &e))?;
    Ok(())
}

fn looks_like_exe(path: &Path) -> bool {
    use std::io::Read;
    let Ok(meta) = std::fs::metadata(path) else { return false };
    let mut magic = [0u8; 2];
    meta.len() > 64 * 1024
        && std::fs::File::open(path).and_then(|mut f| f.read_exact(&mut magic)).is_ok()
        && &magic == b"MZ"
}

pub async fn download(app: AppHandle, cancel: Arc<AtomicBool>) -> AppResult<BinaryStatus> {
    let dir = settings::app_data_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| io_error("Не удалось создать папку данных", &e))?;
    let tmp_dl = dir.join("memtest_vulkan.download");
    let tmp_exe = dir.join("memtest_vulkan.exe.new");

    let result = download_inner(&app, &cancel, &dir, &tmp_dl, &tmp_exe).await;
    let _ = std::fs::remove_file(&tmp_dl);
    let _ = std::fs::remove_file(&tmp_exe);
    result
}

async fn download_inner(
    app: &AppHandle,
    cancel: &AtomicBool,
    dir: &Path,
    tmp_dl: &PathBuf,
    tmp_exe: &PathBuf,
) -> AppResult<BinaryStatus> {
    let emit = |phase: &str, downloaded: u64, total: Option<u64>, asset: &str, version: &str| {
        let percent = total.filter(|t| *t > 0).map(|t| (downloaded as f64 / t as f64 * 100.0).min(100.0));
        let _ = app.emit("download://progress", Progress { phase, downloaded, total, percent, asset, version });
    };

    emit("resolving", 0, None, "", "");
    let client = client()?;
    let release = fetch_release(&client).await?;
    let asset = pick_asset(&release.assets).ok_or_else(no_asset_error)?.clone();
    let version = release.tag_name.clone();
    if cancel.load(Ordering::SeqCst) {
        return Err(AppError::cancelled());
    }

    let resp = client
        .get(&asset.browser_download_url)
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .map_err(network_error)?;
    if !resp.status().is_success() {
        return Err(http_error(resp.status(), resp.headers()));
    }
    let total = resp.content_length().or(Some(asset.size).filter(|s| *s > 0));

    let mut file = tokio::fs::File::create(tmp_dl)
        .await
        .map_err(|e| io_error("Не удалось создать временный файл", &e))?;
    let mut hasher = Sha256::new();
    let mut stream = Box::pin(resp.bytes_stream());
    let mut downloaded = 0u64;
    let mut last_emit = Instant::now() - Duration::from_secs(1);
    let mut last_data = Instant::now();

    loop {
        if cancel.load(Ordering::SeqCst) {
            return Err(AppError::cancelled());
        }
        let next = match tokio::time::timeout(Duration::from_millis(400), stream.next()).await {
            Ok(v) => v,
            Err(_) => {
                if last_data.elapsed() > Duration::from_secs(30) {
                    return Err(AppError::new(
                        "offline",
                        "Загрузка зависла: данные не поступают более 30 секунд. Проверьте подключение.",
                    ));
                }
                continue;
            }
        };
        match next {
            None => break,
            Some(Err(e)) => return Err(network_error(e)),
            Some(Ok(chunk)) => {
                last_data = Instant::now();
                hasher.update(&chunk);
                file.write_all(&chunk).await.map_err(|e| io_error("Ошибка записи файла", &e))?;
                downloaded += chunk.len() as u64;
                if last_emit.elapsed() >= Duration::from_millis(100) {
                    last_emit = Instant::now();
                    emit("downloading", downloaded, total, &asset.name, &version);
                }
            }
        }
    }
    file.flush().await.map_err(|e| io_error("Ошибка записи файла", &e))?;
    drop(file);
    emit("downloading", downloaded, total, &asset.name, &version);

    if let Some(expected) = asset.digest.as_deref().and_then(|d| d.strip_prefix("sha256:")) {
        let actual: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if !actual.eq_ignore_ascii_case(expected) {
            return Err(AppError::new(
                "checksum",
                "Контрольная сумма скачанного файла не совпала с указанной на GitHub. Файл повреждён — повторите загрузку.",
            ));
        }
    }

    let ready: &PathBuf = if asset.name.to_lowercase().ends_with(".zip") {
        emit("extracting", downloaded, total, &asset.name, &version);
        let (zip_p, out_p) = (tmp_dl.clone(), tmp_exe.clone());
        tokio::task::spawn_blocking(move || extract_exe(&zip_p, &out_p))
            .await
            .map_err(|e| AppError::new("zip", format!("Сбой распаковки: {e}")))??;
        tmp_exe
    } else {
        tmp_dl
    };

    if !looks_like_exe(ready) {
        return Err(AppError::new(
            "corrupt",
            "Скачанный файл не похож на программу Windows (возможно, его подменил прокси или обрезал антивирус).",
        ));
    }

    let final_path = dir.join(EXE_NAME);
    if final_path.exists() {
        std::fs::remove_file(&final_path)
            .map_err(|e| io_error("Не удалось заменить старый memtest_vulkan.exe", &e))?;
    }
    std::fs::rename(ready, &final_path).map_err(|e| io_error("Не удалось сохранить memtest_vulkan.exe", &e))?;

    let mut s = settings::load_settings(app);
    s.version = Some(version.clone());
    s.installed_path = Some(final_path.to_string_lossy().into_owned());
    s.custom_path = None; // свежескачанный файл должен использоваться, а не старый ручной путь
    settings::save_settings(app, &s)?;

    emit("done", downloaded, total, &asset.name, &version);
    Ok(settings::locate(app))
}
