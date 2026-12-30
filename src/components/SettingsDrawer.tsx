import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { api, toAppError } from "../lib/api";
import { SOURCE_LABEL, fmtMb } from "../lib/format";
import type { AppError, BinaryStatus, DownloadProgress, ReleaseInfo } from "../lib/types";
import { DownloadProgressPanel } from "./DownloadProgressPanel";
import { ErrorBanner } from "./ErrorBanner";
import { IconClose, IconDownload, IconFolder, IconRefresh } from "./icons";
import { GlassButton, GlassCard, SPRING, Spinner } from "./ui";

interface Props {
  open: boolean;
  onClose: () => void;
  binary: BinaryStatus | null;
  busy: boolean;
  download: {
    running: boolean;
    progress: DownloadProgress | null;
    error: AppError | null;
    start: () => void;
    cancel: () => void;
    setError: (e: AppError | null) => void;
  };
  onPick: () => void;
  onClearCustom: () => void;
  pickError: AppError | null;
}

export function SettingsDrawer({ open, onClose, binary, busy, download, onPick, onClearCustom, pickError }: Props) {
  const [latest, setLatest] = useState<ReleaseInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<AppError | null>(null);

  const check = async () => {
    setChecking(true);
    setCheckError(null);
    try {
      setLatest(await api.latestRelease());
    } catch (e) {
      setCheckError(toAppError(e));
    } finally {
      setChecking(false);
    }
  };

  const outdated = latest && binary?.version && latest.tag !== binary.version;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/35"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SPRING}
            onClick={onClose}
          />
          <motion.div
            className="fixed bottom-3 right-3 top-[52px] z-50 w-[404px]"
            initial={{ x: 28, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 28, opacity: 0 }}
            transition={SPRING}
          >
            <GlassCard
              tone="menu"
              refract={30}
              bevel={34}
              radius={24}
              blur={5}
              dispersion={4.5}
              className="flex h-full flex-col gap-5 overflow-auto p-6"
            >
              <div className="flex items-center justify-between border-b border-white/[0.1] pb-3">
                <h2 className="text-[15px] font-semibold">Настройки</h2>
                <button className="title-btn" onClick={onClose} aria-label="Закрыть">
                  <IconClose />
                </button>
              </div>

              <section className="space-y-2.5">
                <div className="label">Утилита memtest_vulkan</div>
                <div className="rounded-xl bg-black/28 p-3.5 text-[13px] shadow-[inset_0_1px_4px_rgba(0,0,0,0.45),inset_0_0_0_1px_rgba(255,255,255,0.1)]">
                  {binary?.found ? (
                    <dl className="space-y-2">
                      <div>
                        <dt className="faint text-[11px]">Путь</dt>
                        <dd className="selectable break-all font-mono text-[12px] text-zinc-100">{binary.path}</dd>
                      </div>
                      <div className="flex gap-6">
                        <div>
                          <dt className="faint text-[11px]">Источник</dt>
                          <dd>{binary.source ? SOURCE_LABEL[binary.source] : "—"}</dd>
                        </div>
                        <div>
                          <dt className="faint text-[11px]">Версия</dt>
                          <dd className="selectable">{binary.version ?? "неизвестна"}</dd>
                        </div>
                      </div>
                    </dl>
                  ) : (
                    <span className="dim">Файл не найден.</span>
                  )}
                </div>

                <ErrorBanner error={pickError} />

                <div className="flex flex-wrap gap-2">
                  <GlassButton size="sm" onClick={onPick} disabled={busy || download.running}>
                    <IconFolder width={15} height={15} />
                    Сменить путь
                  </GlassButton>
                  {binary?.source === "custom" && (
                    <GlassButton size="sm" onClick={onClearCustom} disabled={busy || download.running}>
                      Сбросить
                    </GlassButton>
                  )}
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="label">Загрузка и обновление</div>
                <ErrorBanner
                  error={download.error ?? checkError}
                  onClose={() => {
                    download.setError(null);
                    setCheckError(null);
                  }}
                />

                {download.running ? (
                  <DownloadProgressPanel progress={download.progress} onCancel={download.cancel} />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <GlassButton size="sm" variant="primary" onClick={download.start} disabled={busy}>
                      <IconDownload width={15} height={15} />
                      {binary?.found ? "Перекачать / обновить" : "Скачать"}
                    </GlassButton>
                    <GlassButton size="sm" onClick={check} disabled={checking}>
                      {checking ? <Spinner size={14} /> : <IconRefresh width={14} height={14} />}
                      Проверить версию
                    </GlassButton>
                  </div>
                )}
                {busy && <p className="faint text-xs">Остановите тест, чтобы заменить файл утилиты.</p>}

                {latest && (
                  <div className="selectable rounded-xl bg-black/28 p-3 text-[12.5px] shadow-[inset_0_1px_4px_rgba(0,0,0,0.45),inset_0_0_0_1px_rgba(255,255,255,0.1)]">
                    Последний релиз: <b>{latest.tag}</b> · {latest.asset} · {fmtMb(latest.size)} МБ
                    <div className={outdated ? "mt-1 text-amber-300" : "dim mt-1"}>
                      {outdated
                        ? "Доступно обновление."
                        : binary?.version
                          ? "Установлена актуальная версия."
                          : "Версия текущего файла неизвестна."}
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-1.5 border-t border-white/[0.1] pt-4">
                <div className="label">Папка данных</div>
                <p className="faint selectable break-all font-mono text-[11.5px]">{binary?.app_data_dir}</p>
                <p className="faint text-[11.5px] leading-snug">
                  Скачанный файл хранится здесь, поэтому права администратора не нужны. Утилита не входит в установщик.
                </p>
              </section>
            </GlassCard>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
