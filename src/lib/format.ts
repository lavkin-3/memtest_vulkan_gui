export function fmtClock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}

export function fmtMb(bytes: number): string {
  return (bytes / 1048576).toFixed(1);
}

export function fmtSpeed(v: number | null): string {
  if (v == null) return "—";
  return v >= 100 ? v.toFixed(0) : v.toFixed(1);
}

export function fmtInt(n: number): string {
  return n.toLocaleString("ru-RU");
}

export const SOURCE_LABEL: Record<string, string> = {
  custom: "выбран вручную",
  app_dir: "папка приложения",
  app_data: "данные приложения",
  path: "системный PATH",
};
