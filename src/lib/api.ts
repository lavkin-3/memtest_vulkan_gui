import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type {
  AppError,
  BinaryStatus,
  GpuInfo,
  ReleaseInfo,
  StartArgs,
  Telemetry,
} from "./types";

/** Приводит любую ошибку (объект бэкенда, строку, Error) к AppError. */
export function toAppError(e: unknown): AppError {
  if (e && typeof e === "object" && "message" in e) {
    const o = e as { code?: unknown; message: unknown };
    return { code: typeof o.code === "string" ? o.code : "unknown", message: String(o.message) };
  }
  return { code: "unknown", message: typeof e === "string" ? e : "Неизвестная ошибка." };
}

export const api = {
  binaryStatus: () => invoke<BinaryStatus>("get_binary_status"),
  setCustomBinary: (path: string) => invoke<BinaryStatus>("set_custom_binary", { path }),
  clearCustomBinary: () => invoke<BinaryStatus>("clear_custom_binary"),
  latestRelease: () => invoke<ReleaseInfo>("fetch_latest_release"),
  download: () => invoke<BinaryStatus>("download_binary"),
  cancelDownload: () => invoke<void>("cancel_download"),
  listGpus: () => invoke<GpuInfo[]>("list_gpus"),
  startTest: (args: StartArgs) => invoke<void>("start_test", { args }),
  stopTest: () => invoke<void>("stop_test"),
  telemetry: (gpuName: string | null) => invoke<Telemetry>("get_gpu_telemetry", { gpuName }),
  writeTextFile: (path: string, content: string) => invoke<void>("write_text_file", { path, content }),
};

export async function pickExe(): Promise<string | null> {
  const r = await open({
    multiple: false,
    directory: false,
    title: "Выберите memtest_vulkan.exe",
    filters: [{ name: "Исполняемый файл", extensions: ["exe"] }],
  });
  return typeof r === "string" ? r : null;
}

export async function pickSavePath(defaultName: string): Promise<string | null> {
  return save({
    title: "Экспорт отчёта",
    defaultPath: defaultName,
    filters: [{ name: "Текстовый файл", extensions: ["txt"] }],
  });
}

export async function copyText(text: string): Promise<void> {
  try {
    await writeText(text);
  } catch {
    await navigator.clipboard.writeText(text);
  }
}
