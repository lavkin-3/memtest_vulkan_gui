import { fmtClock } from "./format";
import type { BinaryStatus, GpuInfo, LogLine, Snapshot, SpeedPoint } from "./types";

interface ReportInput {
  snap: Snapshot;
  lines: LogLine[];
  history: SpeedPoint[];
  presetTitle: string;
  startedAt: Date | null;
  gpu: GpuInfo | null;
  maxTempC: number | null;
  binary: BinaryStatus | null;
}

const VERDICT: Record<string, string> = {
  pass: "PASS — ошибок не найдено",
  fail: "FAIL — тест не пройден",
  testing: "ТЕСТ НЕ ЗАВЕРШЁН",
  idle: "ТЕСТ НЕ ЗАПУСКАЛСЯ",
};

const avg = (v: (number | null)[]) => {
  const a = v.filter((x): x is number => x != null);
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
};

export function buildReport(r: ReportInput): string {
  const { snap } = r;
  const f = (v: number | null, d = 1) => (v == null ? "—" : v.toFixed(d));
  const gpu = snap.gpu_name ?? r.gpu?.name ?? "—";
  const out: string[] = [];
  out.push("=== Отчёт memtest_vulkan GUI ===");
  out.push(`Дата:            ${(r.startedAt ?? new Date()).toLocaleString("ru-RU")}`);
  out.push(`Видеокарта:      #${snap.gpu_index ?? r.gpu?.index ?? "?"} ${gpu}${r.gpu ? ` (${r.gpu.vram_gb} ГБ, Bus ${r.gpu.bus}, DevId ${r.gpu.dev_id})` : ""}`);
  out.push(`Пресет:          ${r.presetTitle}`);
  out.push(`Утилита:         ${r.binary?.path ?? "—"}${r.binary?.version ? ` (${r.binary.version})` : ""}`);
  out.push("");
  out.push(`РЕЗУЛЬТАТ:       ${VERDICT[snap.state]}`);
  if (snap.message) out.push(`Пояснение:       ${snap.message}`);
  out.push(`Длительность:    ${fmtClock(snap.elapsed_secs)}`);
  out.push(`Итераций:        ${snap.iteration}`);
  out.push(`Скорость записи: ${f(snap.write_gbps)} ГБ/с (последняя), ${f(avg(r.history.map((h) => h.write)))} ГБ/с (средняя)`);
  out.push(`Скорость чтения: ${f(snap.read_gbps)} ГБ/с (последняя), ${f(avg(r.history.map((h) => h.read)))} ГБ/с (средняя)`);
  out.push(`Макс. температура GPU: ${r.maxTempC != null ? `${r.maxTempC} °C` : "нет данных (nvidia-smi недоступен)"}`);
  out.push("");
  out.push(`Ошибок: событий ${snap.error_events}, ошибочных слов ${snap.total_errors}`);
  if (snap.bad_ranges.length) {
    out.push("Диапазоны битых адресов:");
    snap.bad_ranges.forEach((x) => out.push(`  ${x}`));
  }
  if (snap.fatal) out.push(`Сообщение утилиты: ${snap.fatal}`);
  out.push("");
  out.push("--- Сырой лог (последние 200 строк) ---");
  r.lines.slice(-200).forEach((l) => out.push(l.text));
  return out.join("\r\n") + "\r\n";
}
