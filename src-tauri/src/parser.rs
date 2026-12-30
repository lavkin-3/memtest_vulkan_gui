//! Разбор вывода memtest_vulkan (форматы v0.3 … v0.5).
//!
//! Реальный вывод v0.5.0 (Windows):
//! ```text
//! https://github.com/GpuZelenograd/memtest_vulkan v0.5.0 by GpuZelenograd
//! To finish testing use Ctrl+C
//!
//! 1: Bus=0x2B:00 DevId=0x1F06   8GB NVIDIA GeForce RTX 2060 SUPER
//! Standard 5-minute test of 1: Bus=0x2B:00 DevId=0x1F06   8GB NVIDIA GeForce RTX 2060 SUPER
//!       1 iteration. Passed  0.0276 seconds  written:    3.2GB 380.7GB/sec        checked:    6.5GB 340.2GB/sec
//! ```
//! Старый формат (v0.3/v0.4):
//! `      1 iteration. Since last report passed 271.3561ms      written     1.8GB, read:     3.5GB     19.3GB/sec`

use regex::Regex;
use serde::Serialize;
use std::sync::LazyLock;

macro_rules! re {
    ($name:ident, $pat:expr) => {
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($pat).unwrap());
    };
}

re!(RE_ITER, r"(?i)^\s*(\d+)\s+iteration\.\s*(.*)$");
re!(RE_SECS, r"(?i)passed\s+([\d.]+)\s*(seconds|sec|ms|µs|us|ns|s)\b");
re!(
    RE_NEW,
    r"(?i)written:?\s*([\d.]+)\s*GB\s+([\d.]+)\s*GB/sec\s+checked:?\s*([\d.]+)\s*GB\s+([\d.]+)\s*GB/sec"
);
re!(RE_OLD, r"(?i)written:?\s*([\d.]+)\s*GB,?\s*read:?\s*([\d.]+)\s*GB\s+([\d.]+)\s*GB/sec");
re!(
    RE_GPU,
    r"^\s*(\d+):\s+Bus=(0x[0-9A-Fa-f]+:[0-9A-Fa-f]+)\s+DevId=(0x[0-9A-Fa-f]+)\s+(\d+(?:\.\d+)?)\s*(GB|MB)\s+(.+?)\s*$"
);
re!(
    RE_TESTING,
    r"(?i)^\s*(?:testing|(?:[\w\-]+\s+){0,3}test of)\s+(\d+):\s+Bus=\S+\s+DevId=\S+\s+\d+(?:\.\d+)?\s*[GM]B\s+(.+?)\s*$"
);
re!(RE_STD_PASS, r"(?i)standard\s+\d+-minute\s+test\s+passed");
re!(
    RE_ERR,
    r"(?i)error found\.\s*mode\s+(\w+),\s*total errors\s+(0x[0-9a-f]+|\d+)\s+out of\s+(0x[0-9a-f]+|\d+)\s*\(([\d.]+)%\)"
);
re!(RE_RANGE, r"(?i)errors address range:\s*(0x[0-9a-f]+)\s*\.\.=?\s*(0x[0-9a-f]+)");
re!(
    RE_FATAL,
    r"(?i)(runtime error:.*|early exit during init:.*|(init or first )?testing failed due to runtime error.*)"
);
re!(RE_FINAL_PASS, r"(?i)no any errors,?\s*testing\s+passed");
re!(RE_PRESS_KEY, r"(?i)press any key");

#[derive(Debug, Clone, Copy, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TestState {
    #[default]
    Idle,
    Testing,
    Pass,
    Fail,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct Snapshot {
    pub state: TestState,
    pub phase: String,
    pub gpu_index: Option<u32>,
    pub gpu_name: Option<String>,
    pub iteration: u64,
    pub write_gbps: Option<f64>,
    pub read_gbps: Option<f64>,
    pub last_pass_secs: Option<f64>,
    pub written_gb: Option<f64>,
    pub checked_gb: Option<f64>,
    pub error_events: u32,
    pub total_errors: u64,
    pub error_mode: Option<String>,
    pub error_percent: Option<f64>,
    pub bad_ranges: Vec<String>,
    pub standard_passed: bool,
    pub elapsed_secs: f64,
    pub progress: Option<f64>,
    pub time_limit_secs: Option<u64>,
    pub message: Option<String>,
    pub stop_reason: Option<String>,
    pub exit_code: Option<i32>,
    pub fatal: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GpuInfo {
    pub index: u32,
    pub bus: String,
    pub dev_id: String,
    pub vram_gb: f64,
    pub name: String,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum LineKind {
    Info,
    Iter,
    Error,
    Ok,
}

#[derive(Debug, Clone, Default)]
pub struct Parser {
    pub snap: Snapshot,
    pub gpus: Vec<GpuInfo>,
    /// Увидели «Override index» / начало теста — список GPU уже выведен полностью.
    pub list_done: bool,
    pub press_key_seen: bool,
    pub final_pass_seen: bool,
}

fn parse_num(s: &str) -> Option<u64> {
    match s.strip_prefix("0x").or_else(|| s.strip_prefix("0X")) {
        Some(h) => u64::from_str_radix(h, 16).ok(),
        None => s.parse().ok(),
    }
}

fn f(s: &str) -> Option<f64> {
    s.parse().ok()
}

impl Parser {
    /// Разбирает одну строку, обновляет состояние, возвращает тип строки для подсветки в логе.
    pub fn feed(&mut self, line: &str) -> LineKind {
        let s = &mut self.snap;

        if RE_PRESS_KEY.is_match(line) {
            self.press_key_seen = true;
            return LineKind::Info;
        }
        if line.to_lowercase().contains("override index") || line.to_lowercase().contains("autoselected") {
            self.list_done = true;
            return LineKind::Info;
        }

        if let Some(c) = RE_ITER.captures(line) {
            self.list_done = true;
            s.iteration = c[1].parse().unwrap_or(s.iteration);
            let rest = &c[2];
            let mut secs = None;
            if let Some(m) = RE_SECS.captures(rest) {
                let v = f(&m[1]);
                secs = v.map(|v| match m[2].to_lowercase().as_str() {
                    "ms" => v / 1e3,
                    "µs" | "us" => v / 1e6,
                    "ns" => v / 1e9,
                    _ => v,
                });
                s.last_pass_secs = secs;
            }
            if let Some(m) = RE_NEW.captures(rest) {
                s.written_gb = f(&m[1]);
                s.write_gbps = f(&m[2]);
                s.checked_gb = f(&m[3]);
                s.read_gbps = f(&m[4]);
            } else if let Some(m) = RE_OLD.captures(rest) {
                // Старый формат: одна суммарная скорость — считаем раздельные по объёму и времени.
                s.written_gb = f(&m[1]);
                s.checked_gb = f(&m[2]);
                match secs.filter(|t| *t > 0.0) {
                    Some(t) => {
                        s.write_gbps = s.written_gb.map(|g| g / t);
                        s.read_gbps = s.checked_gb.map(|g| g / t);
                    }
                    None => {
                        s.write_gbps = None;
                        s.read_gbps = f(&m[3]);
                    }
                }
            }
            if s.state == TestState::Idle {
                s.state = TestState::Testing;
            }
            return LineKind::Iter;
        }

        if let Some(c) = RE_GPU.captures(line) {
            if !self.list_done {
                let mut vram = f(&c[4]).unwrap_or(0.0);
                if c[5].eq_ignore_ascii_case("MB") {
                    vram /= 1024.0;
                }
                self.gpus.push(GpuInfo {
                    index: c[1].parse().unwrap_or(0),
                    bus: c[2].to_string(),
                    dev_id: c[3].to_string(),
                    vram_gb: vram,
                    name: c[6].to_string(),
                });
            }
            return LineKind::Info;
        }

        if let Some(c) = RE_TESTING.captures(line) {
            self.list_done = true;
            s.gpu_index = c[1].parse().ok();
            s.gpu_name = Some(c[2].to_string());
            s.phase = if line.to_lowercase().contains("standard") {
                "Стандартный 5-минутный тест".into()
            } else {
                "Тестирование".into()
            };
            return LineKind::Info;
        }

        if RE_STD_PASS.is_match(line) {
            s.standard_passed = true;
            s.phase = "Расширенный (бесконечный) тест".into();
            return LineKind::Ok;
        }

        if let Some(c) = RE_ERR.captures(line) {
            s.error_events += 1;
            s.total_errors = s.total_errors.saturating_add(parse_num(&c[2]).unwrap_or(1));
            s.error_mode = Some(c[1].to_string());
            s.error_percent = f(&c[4]);
            return LineKind::Error;
        }

        if let Some(c) = RE_RANGE.captures(line) {
            let r = format!("{} … {}", &c[1].to_uppercase().replace("0X", "0x"), &c[2].to_uppercase().replace("0X", "0x"));
            if !s.bad_ranges.contains(&r) && s.bad_ranges.len() < 64 {
                s.bad_ranges.push(r);
            }
            return LineKind::Error;
        }

        if let Some(c) = RE_FATAL.captures(line) {
            if s.fatal.is_none() {
                s.fatal = Some(c[1].trim().to_string());
            }
            return LineKind::Error;
        }

        if RE_FINAL_PASS.is_match(line) {
            self.final_pass_seen = true;
            return LineKind::Ok;
        }

        let l = line.to_lowercase();
        if l.contains("actual_max") || l.contains("errbicnt") || l.contains("membicnt") || l.contains("err1bidx") {
            return LineKind::Error;
        }
        LineKind::Info
    }
}

/// Человекочитаемое объяснение фатальных сообщений утилиты.
pub fn explain_fatal(raw: &str) -> String {
    let l = raw.to_lowercase();
    if l.contains("library failed to load") || l.contains("failed to load") {
        "Не найден Vulkan Loader (vulkan-1.dll). Установите или обновите драйвер видеокарты — Vulkan входит в его состав.".into()
    } else if l.contains("incompatible_driver") {
        "Драйвер не поддерживает Vulkan 1.1 (ERROR_INCOMPATIBLE_DRIVER). Обновите драйвер видеокарты.".into()
    } else if l.contains("no device at given index") {
        "Видеокарты с таким номером нет. Обновите список GPU и выберите другую.".into()
    } else if l.contains("device_lost") {
        "Видеокарта перестала отвечать (ERROR_DEVICE_LOST): сброс драйвера, перегрев или нестабильная память/разгон. Тест считается проваленным.".into()
    } else if l.contains("out_of_device_memory") || l.contains("out_of_host_memory") || l.contains("not enough memory") {
        "Не хватает видеопамяти для теста. Закройте игры и браузеры, либо задайте меньший объём памяти. Для встроенной графики зарезервируйте не менее 1,5 ГБ.".into()
    } else if l.contains("testing failed due to runtime error") {
        "Не удалось запустить тест: вероятно, устаревший драйвер или конфликт нескольких Vulkan-драйверов. Обновите драйвер видеокарты.".into()
    } else {
        format!("Утилита сообщила об ошибке: {raw}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_v050_output() {
        let mut p = Parser::default();
        for l in [
            "https://github.com/GpuZelenograd/memtest_vulkan v0.5.0 by GpuZelenograd",
            "To finish testing use Ctrl+C",
            "1: Bus=0x2B:00 DevId=0x1F06   8GB NVIDIA GeForce RTX 2060 SUPER",
        ] {
            p.feed(l);
        }
        assert_eq!(p.gpus.len(), 1);
        assert_eq!(p.gpus[0].name, "NVIDIA GeForce RTX 2060 SUPER");
        assert_eq!(p.gpus[0].vram_gb, 8.0);
        assert!(!p.list_done);
        p.feed("Standard 5-minute test of 1: Bus=0x2B:00 DevId=0x1F06   8GB NVIDIA GeForce RTX 2060 SUPER");
        assert!(p.list_done);
        assert_eq!(p.snap.gpu_index, Some(1));
        assert_eq!(p.snap.gpu_name.as_deref(), Some("NVIDIA GeForce RTX 2060 SUPER"));
        let k = p.feed("    211 iteration. Passed  5.0149 seconds  written:  562.2GB 360.1GB/sec        checked: 1124.5GB 325.6GB/sec");
        assert_eq!(k, LineKind::Iter);
        assert_eq!(p.snap.iteration, 211);
        assert_eq!(p.snap.write_gbps, Some(360.1));
        assert_eq!(p.snap.read_gbps, Some(325.6));
        assert_eq!(p.snap.last_pass_secs, Some(5.0149));
        p.feed("Standard 5-minute test PASSed! Just press Ctrl+C unless you plan long test run.");
        assert!(p.snap.standard_passed);
    }

    #[test]
    fn parses_old_format_and_errors() {
        let mut p = Parser::default();
        p.feed("    409 iteration. Since last report passed 100.2136744s    written   642.2GB, read:  1284.5GB     19.2GB/sec");
        assert_eq!(p.snap.iteration, 409);
        assert!((p.snap.write_gbps.unwrap() - 6.408).abs() < 0.01);
        p.feed("Error found. Mode NEXT_RE_READ, total errors 0x3C7EC3 out of 0x3C000000 (0.39384872%)");
        p.feed("Errors address range: 0x9D66148C..=0xDCD3036B  deatils:");
        assert_eq!(p.snap.error_events, 1);
        assert_eq!(p.snap.total_errors, 0x3C7EC3);
        assert_eq!(p.snap.bad_ranges, vec!["0x9D66148C … 0xDCD3036B".to_string()]);
        p.feed("Runtime error: ERROR_DEVICE_LOST while getting () in context wait_for_fences");
        assert!(p.snap.fatal.as_deref().unwrap().contains("DEVICE_LOST"));
        let mut q = Parser::default();
        q.feed("Runtime error: No device at given index");
        assert!(explain_fatal(q.snap.fatal.as_deref().unwrap()).contains("номером"));
    }

    #[test]
    fn parses_multi_gpu_and_override_prompt() {
        let mut p = Parser::default();
        p.feed("1: Bus=0x01:00 DevId=0x2204  24GB NVIDIA GeForce RTX 3090");
        p.feed("2: Bus=0x00:00 DevId=0x9A49   8GB Intel(R) Iris(R) Xe Graphics");
        p.feed("(first device will be autoselected in 10 seconds)   Override index to test:");
        assert!(p.list_done);
        assert_eq!(p.gpus.len(), 2);
        assert_eq!(p.gpus[1].index, 2);
    }

    #[test]
    fn parses_fatal_vulkan_missing() {
        let mut p = Parser::default();
        p.feed("memtest_vulkan: early exit during init: The library failed to load");
        assert!(p.snap.fatal.is_some());
        assert!(explain_fatal(p.snap.fatal.as_deref().unwrap()).contains("vulkan-1.dll"));
    }
}
