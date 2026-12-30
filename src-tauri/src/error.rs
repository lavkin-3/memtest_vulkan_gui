//! Единый тип ошибки: код (для UI) + понятное сообщение на русском.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    pub code: &'static str,
    pub message: String,
}

pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self { code, message: message.into() }
    }

    pub fn cancelled() -> Self {
        Self::new("cancelled", "Операция отменена.")
    }
}

/// Превращает системную ошибку ввода-вывода в понятный текст
/// (антивирус, занятый файл, нет прав).
pub fn io_error(context: &str, e: &std::io::Error) -> AppError {
    match e.raw_os_error() {
        // ERROR_VIRUS_INFECTED / ERROR_VIRUS_DELETED
        Some(225) | Some(226) => AppError::new(
            "av_blocked",
            format!(
                "{context}: файл заблокирован антивирусом (Windows Defender или сторонним). \
                 Добавьте папку приложения в исключения и повторите попытку."
            ),
        ),
        // ERROR_ACCESS_DENIED / ERROR_SHARING_VIOLATION / ERROR_LOCK_VIOLATION
        Some(5) | Some(32) | Some(33) => AppError::new(
            "file_locked",
            format!(
                "{context}: доступ к файлу запрещён или он занят другим процессом \
                 (возможно, его проверяет антивирус или запущен тест). Подождите пару секунд и повторите."
            ),
        ),
        // ERROR_DISK_FULL / ERROR_HANDLE_DISK_FULL
        Some(112) | Some(39) => AppError::new("disk_full", format!("{context}: недостаточно места на диске.")),
        _ => AppError::new("io", format!("{context}: {e}")),
    }
}
