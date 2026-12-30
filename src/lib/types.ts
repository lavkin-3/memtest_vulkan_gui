export type TestState = "idle" | "testing" | "pass" | "fail";

export interface AppError {
  code: string;
  message: string;
}

export interface BinaryStatus {
  found: boolean;
  path: string | null;
  source: "custom" | "app_dir" | "app_data" | "path" | null;
  version: string | null;
  app_data_dir: string;
  app_dir: string;
}

export interface DownloadProgress {
  phase: "resolving" | "downloading" | "extracting" | "done";
  downloaded: number;
  total: number | null;
  percent: number | null;
  asset: string;
  version: string;
}

export interface ReleaseInfo {
  tag: string;
  asset: string;
  size: number;
}

export interface GpuInfo {
  index: number;
  bus: string;
  dev_id: string;
  vram_gb: number;
  name: string;
}

export interface Snapshot {
  state: TestState;
  phase: string;
  gpu_index: number | null;
  gpu_name: string | null;
  iteration: number;
  write_gbps: number | null;
  read_gbps: number | null;
  last_pass_secs: number | null;
  written_gb: number | null;
  checked_gb: number | null;
  error_events: number;
  total_errors: number;
  error_mode: string | null;
  error_percent: number | null;
  bad_ranges: string[];
  standard_passed: boolean;
  elapsed_secs: number;
  progress: number | null;
  time_limit_secs: number | null;
  message: string | null;
  stop_reason: string | null;
  exit_code: number | null;
  fatal: string | null;
}

export interface LogLine {
  stream: "out" | "err";
  text: string;
  kind: "info" | "iter" | "error" | "ok";
  t: number;
}

export interface Telemetry {
  available: boolean;
  reason: string | null;
  name: string | null;
  temperature_c: number | null;
  utilization_pct: number | null;
  memory_used_mb: number | null;
  memory_total_mb: number | null;
  power_w: number | null;
}

export interface StartArgs {
  gpuIndex: number | null;
  memoryMb: number | null;
  timeLimitSecs: number | null;
  stopOnStandardPass: boolean;
  expectedSecs: number | null;
}

export interface SpeedPoint {
  iteration: number;
  read: number | null;
  write: number | null;
}

export const EMPTY_SNAPSHOT: Snapshot = {
  state: "idle",
  phase: "",
  gpu_index: null,
  gpu_name: null,
  iteration: 0,
  write_gbps: null,
  read_gbps: null,
  last_pass_secs: null,
  written_gb: null,
  checked_gb: null,
  error_events: 0,
  total_errors: 0,
  error_mode: null,
  error_percent: null,
  bad_ranges: [],
  standard_passed: false,
  elapsed_secs: 0,
  progress: null,
  time_limit_secs: null,
  message: null,
  stop_reason: null,
  exit_code: null,
  fatal: null,
};
