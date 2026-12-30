import { motion } from "framer-motion";
import type { DownloadProgress } from "../lib/types";
import { fmtMb } from "../lib/format";
import { GlassButton, ProgressBar } from "./ui";

const PHASE: Record<string, string> = {
  resolving: "Запрашиваю последнюю версию на GitHub…",
  downloading: "Скачивание",
  extracting: "Распаковка архива…",
  done: "Готово",
};

export function DownloadProgressPanel({ progress, onCancel }: { progress: DownloadProgress | null; onCancel: () => void }) {
  const p = progress;
  const pct = p?.phase === "downloading" ? p.percent : p?.phase === "extracting" || p?.phase === "done" ? 100 : null;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="w-full space-y-3">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{PHASE[p?.phase ?? "resolving"]}</span>
        <span className="num dim">
          {p?.phase === "downloading" && (
            <>
              {p.percent != null ? `${p.percent.toFixed(0)}% · ` : ""}
              {fmtMb(p.downloaded)}
              {p.total ? ` / ${fmtMb(p.total)}` : ""} МБ
            </>
          )}
        </span>
      </div>
      <ProgressBar value={pct} />
      <div className="flex items-center justify-between">
        <span className="faint selectable truncate text-xs">{p?.asset ? `${p.asset}${p.version ? ` · ${p.version}` : ""}` : "\u00A0"}</span>
        <GlassButton size="sm" onClick={onCancel}>
          Отмена
        </GlassButton>
      </div>
    </motion.div>
  );
}
