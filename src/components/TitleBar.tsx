import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { IconClose, IconGear, IconMax, IconMin, IconPulse } from "./icons";

export function TitleBar({ onSettings }: { onSettings: () => void }) {
  const win = getCurrentWindow();
  const [maxed, setMaxed] = useState(false);

  useEffect(() => {
    let un: (() => void) | undefined;
    const sync = () => win.isMaximized().then(setMaxed).catch(() => {});
    void sync();
    win.onResized(sync).then((f) => (un = f)).catch(() => {});
    return () => un?.();
  }, [win]);

  return (
    <header
      data-tauri-drag-region
      className="relative z-20 flex h-[46px] shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#08090b]/45 px-4 backdrop-blur-md"
    >
      <div data-tauri-drag-region className="pointer-events-none flex items-center gap-2.5">
        <span className="grid h-6 w-6 place-items-center rounded-md border border-white/15 bg-white/[0.06] text-zinc-200">
          <IconPulse width={14} height={14} />
        </span>
        <span className="text-[13px] font-semibold tracking-tight text-zinc-100">
          memtest_vulkan <span className="faint font-normal">GUI</span>
        </span>
      </div>
      <div className="flex items-center gap-0.5">
        <button className="title-btn" onClick={onSettings} title="Настройки" aria-label="Настройки">
          <IconGear width={15} height={15} />
        </button>
        <button className="title-btn" onClick={() => win.minimize()} aria-label="Свернуть">
          <IconMin />
        </button>
        <button className="title-btn" onClick={() => win.toggleMaximize()} aria-label={maxed ? "Восстановить" : "Развернуть"}>
          <IconMax />
        </button>
        <button className="title-btn close" onClick={() => win.close()} aria-label="Закрыть">
          <IconClose />
        </button>
      </div>
    </header>
  );
}
