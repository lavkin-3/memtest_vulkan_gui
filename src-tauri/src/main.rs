#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod download;
mod error;
mod monitor;
mod parser;
mod runner;
mod settings;

use error::{io_error, AppError, AppResult};
use parser::GpuInfo;
use runner::{ActiveTest, StartArgs};
use settings::BinaryStatus;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct AppState {
    pub test: Mutex<Option<ActiveTest>>,
    pub download_cancel: Mutex<Option<Arc<AtomicBool>>>,
}

#[tauri::command]
fn get_binary_status(app: AppHandle) -> BinaryStatus {
    settings::locate(&app)
}

#[tauri::command]
fn set_custom_binary(app: AppHandle, path: String) -> AppResult<BinaryStatus> {
    settings::set_custom_path(&app, &path)?;
    Ok(settings::locate(&app))
}

#[tauri::command]
fn clear_custom_binary(app: AppHandle) -> AppResult<BinaryStatus> {
    settings::clear_custom_path(&app)?;
    Ok(settings::locate(&app))
}

#[tauri::command]
async fn fetch_latest_release() -> AppResult<download::ReleaseInfo> {
    download::fetch_latest().await
}

#[tauri::command]
async fn download_binary(app: AppHandle, state: State<'_, AppState>) -> AppResult<BinaryStatus> {
    if state.test.lock().unwrap().is_some() {
        return Err(AppError::new("already_running", "Остановите тест перед обновлением утилиты."));
    }
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut slot = state.download_cancel.lock().unwrap();
        if slot.is_some() {
            return Err(AppError::new("busy", "Загрузка уже выполняется."));
        }
        *slot = Some(cancel.clone());
    }
    let result = download::download(app, cancel).await;
    state.download_cancel.lock().unwrap().take();
    result
}

#[tauri::command]
fn cancel_download(state: State<'_, AppState>) {
    if let Some(flag) = state.download_cancel.lock().unwrap().as_ref() {
        flag.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
async fn list_gpus(app: AppHandle, state: State<'_, AppState>) -> AppResult<Vec<GpuInfo>> {
    runner::list_gpus(&app, &state).await
}

#[tauri::command]
async fn start_test(app: AppHandle, state: State<'_, AppState>, args: StartArgs) -> AppResult<()> {
    runner::start(&app, &state, args)
}

#[tauri::command]
async fn stop_test(state: State<'_, AppState>) -> AppResult<()> {
    runner::stop(&state).await;
    Ok(())
}

#[tauri::command]
async fn get_gpu_telemetry(gpu_name: Option<String>) -> monitor::Telemetry {
    monitor::query(gpu_name).await
}

#[tauri::command]
async fn write_text_file(path: String, content: String) -> AppResult<()> {
    if !path.to_lowercase().ends_with(".txt") {
        return Err(AppError::new("invalid_path", "Отчёт можно сохранять только в .txt файл."));
    }
    tokio::fs::write(&path, content).await.map_err(|e| io_error("Не удалось сохранить отчёт", &e))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_binary_status,
            set_custom_binary,
            clear_custom_binary,
            fetch_latest_release,
            download_binary,
            cancel_download,
            list_gpus,
            start_test,
            stop_test,
            get_gpu_telemetry,
            write_text_file,
        ])
        .on_window_event(|window, event| {
            // Закрытие окна не должно оставлять memtest_vulkan.exe работающим в фоне.
            if let tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed = event {
                let state = window.state::<AppState>();
                let pid = state.test.lock().unwrap().as_ref().map(|a| a.pid);
                if let Some(pid) = pid {
                    runner::kill_tree_blocking(pid);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("ошибка запуска приложения Tauri");
}
