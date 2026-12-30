# Memtest Vulkan GUI

Нативная Windows GUI-оболочка над консольной утилитой `memtest_vulkan.exe` (Tauri 2 + React + TypeScript + Tailwind CSS).

> **Важно:** бинарник `memtest_vulkan.exe` **не включён** в репозиторий и не бандлится в установщик. При первом запуске приложение само предлагает скачать последний релиз с GitHub (`GpuZelenograd/memtest_vulkan`) или выбрать файл вручную.

## Возможности
- **Сдержанный тёмный интерфейс:** плоский тёмный фон без цветных градиентов и свечений, чёткие тонкие рамки, матовые полупрозрачные панели и семантические акценты только для статуса (`IDLE` / `TESTING` / `PASS` / `FAIL`).
- **Поиск и загрузка `memtest_vulkan.exe`** — ищет по порядку: путь, выбранный вручную → папка приложения → `app_data_dir` → системный `PATH`. Загрузка идёт через Rust-бэкенд (GitHub Releases API с `User-Agent`), поддерживает прямой `.exe` и `.zip` с авто-распаковкой, проверяет SHA-256 (если указан в релизе) и заголовок `MZ`, стримит прогресс с отменой и запоминает версию.
- **Выбор GPU** — парсит список видеокарт из вывода утилиты (индекс, название, VRAM, Bus, DevId).
- **Режимы теста** — Быстрый (2 мин), Стандартный (~5–10 мин, останавливается на `Standard 5-minute test PASSed`), Стресс (бесконечный), Свой (ручной лимит времени и объём памяти в МБ).
- **Живой вывод без лагов** — запуск со скрытым окном (`CREATE_NO_WINDOW`), построчный батч-стриминг `stdout`/`stderr`, корректное завершение дерева процессов (`taskkill /F /T /PID`) по кнопке «Стоп» и при закрытии окна.
- **Парсинг метрик** — итерация, скорость чтения/записи (ГБ/с) + спарклайн, количество ошибок, диапазоны битых адресов, объяснение фатальных ошибок (нет `vulkan-1.dll`, `ERROR_DEVICE_LOST`, несовместимый драйвер, OOM и т.д.).
- **Мониторинг NVIDIA** — температура, загрузка и энергопотребление через `nvidia-smi.exe` (без падений на AMD/Intel или при отсутствии утилиты).
- **Отчёт и сырой лог** — экспорт результата в `.txt` + копирование в буфер обмена; сворачиваемая моноширинная панель сырого лога.

## Структура проекта
```text
├── .gitignore
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── src/
│   ├── App.tsx
│   ├── index.css                     # Liquid Glass, ambient-фон, анимации
│   ├── hooks/useApp.ts               # хуки бинарника, загрузки, GPU, теста, телеметрии
│   ├── lib/                          # api, presets, report, format, types
│   └── components/                   # Ambient, TitleBar, StatusPanel, ControlsPanel,
│                                     # StatsGrid, Sparkline, RawLog, SetupScreen,
│                                     # SettingsDrawer, DownloadProgressPanel, ErrorBanner, ui, icons
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json
    ├── capabilities/default.json
    └── src/
        ├── main.rs                   # Tauri-команды и очистка процесса при закрытии
        ├── error.rs                  # Единый тип ошибок (коды + тексты на русском)
        ├── settings.rs               # settings.json и поиск memtest_vulkan.exe
        ├── download.rs               # GitHub Releases API, прогресс, отмена, zip, sha256
        ├── parser.rs                 # Парсер вывода v0.3–v0.5 + unit-тесты
        ├── runner.rs                 # CREATE_NO_WINDOW, стриминг, taskkill /F /T /PID
        └── monitor.rs                # nvidia-smi.exe телеметрия
```

## Разработка и сборка (Windows)
Требования: Node.js, Rust (`x86_64-pc-windows-msvc`), WebView2 Runtime (встроен в Windows 10/11).

```powershell
npm.cmd install
npm.cmd run tauri -- dev      # запуск в режиме разработки
cargo test --manifest-path src-tauri/Cargo.toml   # unit-тесты парсера
npm.cmd run tauri -- build    # релизный .exe и NSIS-установщик
```

Готовые файлы после сборки:
- `src-tauri/target/release/memtest-vulkan-gui.exe`
- `src-tauri/target/release/bundle/nsis/Memtest Vulkan GUI_0.1.0_x64-setup.exe`

## Лицензия и дисклеймер
Этот проект — **неофициальная** GUI-оболочка, не связанная с автором `GpuZelenograd`. Код оболочки распространяется под лицензией [MIT](LICENSE). Оригинальная утилита `memtest_vulkan` (автор [GpuZelenograd](https://github.com/GpuZelenograd/memtest_vulkan)) распространяется под лицензией zlib и не входит в данный репозиторий.
