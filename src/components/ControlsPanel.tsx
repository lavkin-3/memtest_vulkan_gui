import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { AppError, GpuInfo } from "../lib/types";
import { PRESETS, type CustomLimits, type PresetId } from "../lib/presets";
import { ErrorBanner } from "./ErrorBanner";
import { IconChevron, IconRefresh } from "./icons";
import { GlassCard, SOFT_SPRING, SPRING, Spinner } from "./ui";

interface GpuProps {
  gpus: GpuInfo[];
  loading: boolean;
  error: AppError | null;
  selected: number | null;
  disabled: boolean;
  onSelect: (i: number) => void;
  onReload: () => void;
}

function GpuSelect({ gpus, loading, error, selected, disabled, onSelect, onReload }: GpuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = gpus.find((g) => g.index === selected);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [open]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="label">Видеокарта</span>
        <button
          className="faint flex items-center gap-1.5 text-xs transition-colors hover:text-white disabled:opacity-40"
          onClick={onReload}
          disabled={loading || disabled}
        >
          {loading ? <Spinner size={12} /> : <IconRefresh width={12} height={12} />}
          {loading ? "Сканирую…" : "Обновить"}
        </button>
      </div>

      <div ref={root} className="relative">
        <button
          disabled={disabled || gpus.length === 0}
          onClick={() => setOpen((o) => !o)}
          className="field flex items-center justify-between gap-2.5 text-left disabled:opacity-55"
        >
          <span className="min-w-0 flex-1 truncate">
            {current ? (
              <>
                <span className="mr-2 rounded-md bg-white/12 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-100">
                  #{current.index}
                </span>
                {current.name}
                <span className="faint ml-2 text-xs">{current.vram_gb} ГБ</span>
              </>
            ) : (
              <span className="faint">{loading ? "Поиск видеокарт…" : "Видеокарты не найдены"}</span>
            )}
          </span>
          <motion.span animate={{ rotate: open ? 180 : 0 }} transition={SPRING} className="faint">
            <IconChevron />
          </motion.span>
        </button>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={SPRING}
              className="absolute left-0 right-0 top-[calc(100%+8px)] z-30"
            >
              <GlassCard tone="menu" refract={22} bevel={22} radius={16} blur={12} dispersion={3} className="max-h-60 overflow-auto p-1.5">
                <ul>
                  {gpus.map((g) => (
                    <li key={g.index}>
                      <button
                        onClick={() => {
                          onSelect(g.index);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/10 ${
                          g.index === selected ? "bg-white/12" : ""
                        }`}
                      >
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/10 font-mono text-[11px] font-semibold">
                          {g.index}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">{g.name}</span>
                          <span className="faint block text-[11.5px]">
                            {g.vram_gb} ГБ · Bus {g.bus} · {g.dev_id}
                          </span>
                        </span>
                        {g.index === selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <ErrorBanner error={error} />
    </div>
  );
}

interface Props extends GpuProps {
  preset: PresetId;
  custom: CustomLimits;
  onPreset: (p: PresetId) => void;
  onCustom: (c: CustomLimits) => void;
}

export function ControlsPanel({ preset, custom, onPreset, onCustom, ...gpu }: Props) {
  const lock = gpu.disabled;
  return (
    <GlassCard className="space-y-5 p-5" style={{ zIndex: 5 }} refract={22} bevel={26} radius={24} blur={2.5} dispersion={3.2}>
      <GpuSelect {...gpu} />

      <div className="space-y-2">
        <span className="label">Режим теста</span>
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => {
            const active = p.id === preset;
            return (
              <button
                key={p.id}
                disabled={lock}
                onClick={() => onPreset(p.id)}
                className={`rounded-xl px-3 py-2.5 text-left transition-all disabled:opacity-55 ${
                  active
                    ? "bg-white/[0.15] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.42),inset_0_0_0_1px_rgba(255,255,255,0.22)]"
                    : "bg-white/[0.04] text-zinc-200 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] hover:bg-white/[0.08]"
                }`}
              >
                <span className="block text-[13px] font-semibold leading-tight">{p.title}</span>
                <span className="faint mt-0.5 block text-[11.5px]">{p.subtitle}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence initial={false}>
          {preset === "custom" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={SOFT_SPRING}
              style={{ overflow: "hidden" }}
            >
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <label className="space-y-1">
                  <span className="faint text-xs">Лимит, мин</span>
                  <input
                    className="field"
                    inputMode="decimal"
                    placeholder="∞"
                    disabled={lock}
                    value={custom.minutes}
                    onChange={(e) => onCustom({ ...custom, minutes: e.target.value.replace(/[^\d.,]/g, "") })}
                  />
                </label>
                <label className="space-y-1">
                  <span className="faint text-xs">Память, МБ</span>
                  <input
                    className="field"
                    inputMode="numeric"
                    placeholder="авто"
                    disabled={lock}
                    value={custom.memoryMb}
                    onChange={(e) => onCustom({ ...custom, memoryMb: e.target.value.replace(/\D/g, "") })}
                  />
                </label>
              </div>
              <p className="faint pt-2 text-[11.5px] leading-snug">
                Пустое время — бесконечный тест. Объём передаётся вторым аргументом в байтах (пусто — авто).
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </GlassCard>
  );
}
