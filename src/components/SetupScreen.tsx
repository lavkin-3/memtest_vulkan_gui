import type { AppError, DownloadProgress } from "../lib/types";
import { DownloadProgressPanel } from "./DownloadProgressPanel";
import { ErrorBanner } from "./ErrorBanner";
import { IconDownload, IconFolder } from "./icons";
import { GlassButton, GlassCard } from "./ui";

interface Props {
  running: boolean;
  progress: DownloadProgress | null;
  error: AppError | null;
  pickError: AppError | null;
  onDownload: () => void;
  onCancel: () => void;
  onPick: () => void;
  onDismiss: () => void;
}

export function SetupScreen({ running, progress, error, pickError, onDownload, onCancel, onPick, onDismiss }: Props) {
  return (
    <div className="grid h-full place-items-center px-6 pb-8">
      <GlassCard className="w-full max-w-[500px] space-y-5 p-8" refract={28} bevel={32} radius={26} blur={3} dispersion={4.2}>
        <div className="space-y-2.5">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.08] text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.38),inset_0_0_0_1px_rgba(255,255,255,0.14)]">
            <IconDownload width={22} height={22} />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">Не найден memtest_vulkan.exe</h1>
          <p className="dim text-[13.5px] leading-relaxed">
            Утилита не найдена в папке приложения, в данных приложения и в <span className="font-mono text-zinc-200">PATH</span>. Она не входит в
            установщик — скачайте последний релиз с GitHub (<span className="font-mono text-[12.5px] text-zinc-200">GpuZelenograd/memtest_vulkan</span>)
            или укажите путь вручную.
          </p>
        </div>

        <ErrorBanner error={error ?? pickError} onClose={onDismiss} />

        {running ? (
          <DownloadProgressPanel progress={progress} onCancel={onCancel} />
        ) : (
          <div className="flex flex-col gap-2.5 pt-1">
            <GlassButton variant="primary" size="lg" onClick={onDownload}>
              <IconDownload width={16} height={16} />
              Скачать memtest_vulkan
            </GlassButton>
            <GlassButton onClick={onPick}>
              <IconFolder width={16} height={16} />
              Выбрать вручную
            </GlassButton>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
