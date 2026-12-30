//! Настройки приложения (settings.json в app_data_dir) и поиск memtest_vulkan.exe.

use crate::error::{io_error, AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const EXE_NAME: &str = "memtest_vulkan.exe";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Путь, выбранный пользователем вручную.
    pub custom_path: Option<String>,
    /// Версия (тег релиза), скачанная самим приложением.
    pub version: Option<String>,
    /// Куда именно мы её скачали (чтобы не приписывать версию чужому exe).
    pub installed_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct BinaryStatus {
    pub found: bool,
    pub path: Option<String>,
    /// "custom" | "app_dir" | "app_data" | "path"
    pub source: Option<&'static str>,
    pub version: Option<String>,
    pub app_data_dir: String,
    pub app_dir: String,
}

pub fn app_data_dir(app: &AppHandle) -> AppResult<PathBuf> {
    app.path()
        .app_data_dir()
        .map_err(|e| AppError::new("io", format!("Не удалось определить папку данных приложения: {e}")))
}

fn app_dir() -> Option<PathBuf> {
    std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf))
}

fn settings_file(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_dir(app)?.join("settings.json"))
}

pub fn load_settings(app: &AppHandle) -> Settings {
    settings_file(app)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_settings(app: &AppHandle, s: &Settings) -> AppResult<()> {
    let file = settings_file(app)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| io_error("Не удалось создать папку данных", &e))?;
    }
    let json = serde_json::to_string_pretty(s).map_err(|e| AppError::new("io", e.to_string()))?;
    std::fs::write(&file, json).map_err(|e| io_error("Не удалось сохранить настройки", &e))
}

fn norm(p: &Path) -> String {
    p.to_string_lossy().to_lowercase().replace('/', "\\")
}

/// Порядок поиска: выбранный вручную путь → папка приложения → app_data_dir → PATH.
pub fn locate(app: &AppHandle) -> BinaryStatus {
    let settings = load_settings(app);
    let data_dir = app_data_dir(app).unwrap_or_default();
    let exe_dir = app_dir().unwrap_or_default();

    let mut candidates: Vec<(&'static str, PathBuf)> = Vec::new();
    if let Some(c) = &settings.custom_path {
        candidates.push(("custom", PathBuf::from(c)));
    }
    candidates.push(("app_dir", exe_dir.join(EXE_NAME)));
    candidates.push(("app_data", data_dir.join(EXE_NAME)));
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            if !dir.as_os_str().is_empty() {
                candidates.push(("path", dir.join(EXE_NAME)));
            }
        }
    }

    let hit = candidates.into_iter().find(|(_, p)| p.is_file());
    let (source, path) = match hit {
        Some((s, p)) => (Some(s), Some(p)),
        None => (None, None),
    };

    let version = match (&path, &settings.installed_path) {
        (Some(p), Some(inst)) if norm(p) == norm(Path::new(inst)) => settings.version.clone(),
        _ => None,
    };

    BinaryStatus {
        found: path.is_some(),
        path: path.map(|p| p.to_string_lossy().into_owned()),
        source,
        version,
        app_data_dir: data_dir.to_string_lossy().into_owned(),
        app_dir: exe_dir.to_string_lossy().into_owned(),
    }
}

pub fn binary_path(app: &AppHandle) -> AppResult<PathBuf> {
    locate(app).path.map(PathBuf::from).ok_or_else(|| {
        AppError::new("not_found", "memtest_vulkan.exe не найден. Скачайте утилиту или укажите путь к ней.")
    })
}

pub fn set_custom_path(app: &AppHandle, path: &str) -> AppResult<()> {
    let p = Path::new(path);
    let is_exe = p.extension().map(|e| e.eq_ignore_ascii_case("exe")).unwrap_or(false);
    if !p.is_file() || !is_exe {
        return Err(AppError::new("invalid_path", "Выбранный файл не существует или не является .exe."));
    }
    let mut s = load_settings(app);
    s.custom_path = Some(path.to_string());
    save_settings(app, &s)
}

pub fn clear_custom_path(app: &AppHandle) -> AppResult<()> {
    let mut s = load_settings(app);
    s.custom_path = None;
    save_settings(app, &s)
}
