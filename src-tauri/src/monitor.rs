//! Необязательный мониторинг температуры/нагрузки через nvidia-smi.exe (только NVIDIA).
//! Любая недоступность — не ошибка: возвращается `available: false` с причиной.

use serde::Serialize;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Serialize, Default)]
pub struct Telemetry {
    pub available: bool,
    pub reason: Option<String>,
    pub name: Option<String>,
    pub temperature_c: Option<f64>,
    pub utilization_pct: Option<f64>,
    pub memory_used_mb: Option<f64>,
    pub memory_total_mb: Option<f64>,
    pub power_w: Option<f64>,
}

fn unavailable(reason: &str) -> Telemetry {
    Telemetry { available: false, reason: Some(reason.into()), ..Default::default() }
}

fn find_nvidia_smi() -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    if let Some(root) = std::env::var_os("SystemRoot") {
        dirs.push(PathBuf::from(root).join("System32"));
    }
    if let Some(pf) = std::env::var_os("ProgramFiles") {
        dirs.push(PathBuf::from(pf).join("NVIDIA Corporation").join("NVSMI"));
    }
    dirs.into_iter().map(|d| d.join("nvidia-smi.exe")).find(|p| p.is_file())
}

fn num(s: &str) -> Option<f64> {
    s.trim().parse().ok() // "[N/A]" и пустые значения → None
}

fn looks_nvidia(name: &str) -> bool {
    let n = name.to_lowercase();
    ["nvidia", "geforce", "quadro", "tesla", "rtx", "gtx", "titan"].iter().any(|k| n.contains(k))
}

pub async fn query(gpu_name: Option<String>) -> Telemetry {
    if let Some(n) = &gpu_name {
        if !looks_nvidia(n) {
            return unavailable("Температура через nvidia-smi доступна только для видеокарт NVIDIA.");
        }
    }
    let Some(exe) = find_nvidia_smi() else {
        return unavailable("nvidia-smi.exe не найден (нужен драйвер NVIDIA).");
    };

    let fut = Command::new(exe)
        .args([
            "--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw",
            "--format=csv,noheader,nounits",
        ])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let out = match tokio::time::timeout(Duration::from_secs(4), fut).await {
        Ok(Ok(o)) if o.status.success() => o,
        Ok(Ok(_)) => return unavailable("nvidia-smi вернул ошибку."),
        Ok(Err(_)) => return unavailable("Не удалось запустить nvidia-smi."),
        Err(_) => return unavailable("nvidia-smi не ответил вовремя."),
    };

    let text = String::from_utf8_lossy(&out.stdout);
    let rows: Vec<Vec<&str>> = text
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.split(',').map(str::trim).collect())
        .filter(|r: &Vec<&str>| r.len() >= 6)
        .collect();
    if rows.is_empty() {
        return unavailable("nvidia-smi не вернул данных.");
    }

    let wanted = gpu_name.as_deref().map(str::to_lowercase);
    let row = wanted
        .as_ref()
        .and_then(|w| rows.iter().find(|r| {
            let n = r[0].to_lowercase();
            w.contains(&n) || n.contains(w.as_str())
        }))
        .unwrap_or(&rows[0]);

    Telemetry {
        available: true,
        reason: None,
        name: Some(row[0].to_string()),
        temperature_c: num(row[1]),
        utilization_pct: num(row[2]),
        memory_used_mb: num(row[3]),
        memory_total_mb: num(row[4]),
        power_w: num(row[5]),
    }
}
