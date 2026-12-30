import { AnimatePresence, motion } from "framer-motion";
import { IconWarn } from "./icons";
import type { AppError } from "../lib/types";
import { SPRING } from "./ui";

const TITLES: Record<string, string> = {
  offline: "Нет соединения",
  rate_limit: "Лимит GitHub API",
  av_blocked: "Заблокировано антивирусом",
  file_locked: "Файл занят",
  disk_full: "Нет места на диске",
  vulkan: "Проблема с Vulkan",
  checksum: "Файл повреждён",
  corrupt: "Файл повреждён",
  no_asset: "Сборка не найдена",
  not_found: "Файл не найден",
  already_running: "Операция недоступна",
};

export function ErrorBanner({ error, onClose, action }: { error: AppError | null; onClose?: () => void; action?: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {error && (
        <motion.div
          key={error.message}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={SPRING}
          style={{ overflow: "hidden" }}
        >
          <div className="flex items-start gap-2.5 rounded-[10px] border border-red-500/35 bg-red-500/[0.08] px-3.5 py-2.5 text-[13px] leading-snug">
            <IconWarn className="mt-0.5 shrink-0 text-red-400" width={16} height={16} />
            <div className="min-w-0 flex-1 selectable">
              <div className="font-semibold text-red-200">{TITLES[error.code] ?? "Ошибка"}</div>
              <div className="text-red-200/80">{error.message}</div>
              {action && <div className="mt-2">{action}</div>}
            </div>
            {onClose && (
              <button onClick={onClose} className="text-red-200/50 hover:text-red-100" aria-label="Закрыть">
                ✕
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
