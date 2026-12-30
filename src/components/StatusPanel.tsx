import { AnimatePresence, motion } from "framer-motion";
import type { Snapshot } from "../lib/types";
import { fmtClock } from "../lib/format";
import { GlassButton, GlassCard, ProgressBar, SOFT_SPRING, SPRING, Spinner } from "./ui";
import { THEME } from "./Ambient";
import { IconCheck, IconChip, IconCross, IconExport, IconPlay, IconStop } from "./icons";

function StateIcon({ state }: { state: Snapshot["state"] }) {
  if (state === "pass") return <IconCheck width={34} height={34} />;
  if (state === "fail") return <IconCross width={34} height={34} />;
  return <IconChip width={34} height={34} />;
}

interface Props {
  snap: Snapshot;
  stopping: boolean;
  canStart: boolean;
  onStart: () => void;
  onStop: () => void;
  onExport: () => void;
  canExport: boolean;
}

export function StatusPanel({ snap, stopping, canStart, onStart, onStop, onExport, canExport }: Props) {
  const st = snap.state;
  const { rgb, hex, label } = THEME[st];
  const testing = st === "testing";
  const pct = snap.progress != null ? snap.progress * 100 : null;

  return (
    <GlassCard className="flex flex-col items-center gap-5 p-6" refract={24} bevel={28} radius={24} blur={2.5} dispersion={3.5}>
      <div className="flex w-full items-center justify-between">
        <span className="label">Статус</span>
        <span className="faint text-[11px] font-medium tracking-wide">
          {testing ? "идёт тест" : st === "pass" ? "пройден" : st === "fail" ? "ошибка" : "ожидание"}
        </span>
      </div>

      {/* Крупная стеклянная линза статуса — честное преломление без неонового слопа */}
      <div
        className="glass flex h-[176px] w-[176px] flex-col items-center justify-center gap-2"
        style={{
          borderRadius: 9999,
          background: `rgb(${rgb} / ${st === "idle" ? 0.06 : 0.14})`,
          WebkitBackdropFilter: "blur(3px) saturate(150%) brightness(1.1)",
          backdropFilter: "blur(3px) saturate(150%) brightness(1.1)",
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -1px 0 rgba(255,255,255,0.12), inset 0 0 28px rgb(${rgb} / ${st === "idle" ? 0.08 : 0.22}), 0 18px 36px -14px rgba(0,0,0,0.72)`,
        }}
      >
        <div className="flex flex-col items-center gap-1.5" style={{ color: hex }}>
          <StateIcon state={st} />
          <span className="text-[24px] font-bold leading-none tracking-[0.12em]">{label}</span>
        </div>
      </div>

      <div className="min-h-[3rem] w-full text-center selectable text-[13px] leading-snug">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={st + (snap.message ?? snap.phase ?? "")}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SOFT_SPRING}
          >
            {testing ? (
              <>
                <div className="font-semibold text-zinc-100">{snap.phase || "Запуск…"}</div>
                <div className="dim mt-0.5 truncate">{snap.gpu_name ?? "Ожидание ответа утилиты…"}</div>
              </>
            ) : snap.message ? (
              <div className={st === "fail" ? "text-red-300" : "dim"}>{snap.message}</div>
            ) : (
              <div className="dim">Выберите видеокарту и режим, затем запустите тест.</div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {testing && (
        <div className="w-full space-y-1.5">
          <ProgressBar value={pct} rgb={rgb} />
          <div className="faint num flex justify-between text-xs">
            <span>{fmtClock(snap.elapsed_secs)}</span>
            <span>
              {pct != null ? `${Math.round(pct)}%` : "без лимита"}
              {snap.time_limit_secs ? ` · лимит ${fmtClock(snap.time_limit_secs)}` : ""}
            </span>
          </div>
        </div>
      )}

      <div className="flex w-full flex-col gap-2.5">
        <AnimatePresence mode="wait" initial={false}>
          {testing ? (
            <motion.div key="stop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={SPRING}>
              <GlassButton variant="danger" size="lg" className="w-full" onClick={onStop} disabled={stopping}>
                {stopping ? <Spinner /> : <IconStop width={15} height={15} />}
                {stopping ? "Останавливаю…" : "Стоп"}
              </GlassButton>
            </motion.div>
          ) : (
            <motion.div key="start" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={SPRING}>
              <GlassButton variant="primary" size="lg" className="w-full" onClick={onStart} disabled={!canStart}>
                <IconPlay width={15} height={15} />
                {st === "pass" || st === "fail" ? "Запустить снова" : "Запустить тест"}
              </GlassButton>
            </motion.div>
          )}
        </AnimatePresence>
        <GlassButton size="sm" onClick={onExport} disabled={!canExport}>
          <IconExport width={14} height={14} />
          Экспорт отчёта
        </GlassButton>
      </div>
    </GlassCard>
  );
}
