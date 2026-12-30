import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { LogLine } from "../lib/types";
import { IconChevron, IconTerminal } from "./icons";
import { GlassCard, SOFT_SPRING, SPRING } from "./ui";

const VISIBLE = 400;

export function RawLog({ lines, onCopy }: { lines: LogLine[]; onCopy: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (open && el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines, open]);

  const shown = lines.length > VISIBLE ? lines.slice(lines.length - VISIBLE) : lines;

  return (
    <GlassCard className="overflow-hidden" refract={20} bevel={24} radius={22} blur={2.5} dispersion={3}>
      <div className="flex items-center justify-between px-4 py-3.5">
        <button className="flex flex-1 items-center gap-2 text-left" onClick={() => setOpen((o) => !o)}>
          <IconTerminal width={16} height={16} className="dim" />
          <span className="text-[13px] font-semibold">Сырой лог</span>
          <span className="faint num text-xs">{lines.length}</span>
          <motion.span animate={{ rotate: open ? 180 : 0 }} transition={SPRING} className="faint">
            <IconChevron />
          </motion.span>
        </button>
        {open && lines.length > 0 && (
          <button className="faint text-xs transition-colors hover:text-white" onClick={onCopy}>
            Копировать
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 224, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SOFT_SPRING}
          >
            <div
              ref={box}
              onScroll={(e) => {
                const el = e.currentTarget;
                stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
              }}
              className="log mx-3 mb-3 h-[212px] rounded-xl bg-black/48 p-3 shadow-[inset_0_2px_8px_rgba(0,0,0,0.6),inset_0_0_0_1px_rgba(255,255,255,0.08)]"
            >
              {shown.length === 0 && <span className="k-info">Вывод memtest_vulkan.exe появится здесь после запуска теста…</span>}
              {shown.map((l, i) => (
                <div key={i} className={l.stream === "err" && l.kind === "info" ? "k-err-stream" : `k-${l.kind}`}>
                  {l.text}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassCard>
  );
}
