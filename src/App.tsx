import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, copyText, pickSavePath, toAppError } from "./lib/api";
import { buildArgs, PRESETS, type CustomLimits, type PresetId } from "./lib/presets";
import { buildReport } from "./lib/report";
import { useBinary, useDownload, useGpus, useTelemetry, useTest } from "./hooks/useApp";
import { Ambient } from "./components/Ambient";
import { ControlsPanel } from "./components/ControlsPanel";
import { ErrorBanner } from "./components/ErrorBanner";
import { RawLog } from "./components/RawLog";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { SetupScreen } from "./components/SetupScreen";
import { StatsGrid } from "./components/StatsGrid";
import { StatusPanel } from "./components/StatusPanel";
import { TitleBar } from "./components/TitleBar";
import { SPRING } from "./components/ui";

export default function App() {
  const binary = useBinary();
  const download = useDownload(binary.setStatus);
  const test = useTest();
  const testing = test.snap.state === "testing";
  const found = binary.status?.found ?? false;
  const gpuList = useGpus(found, testing);
  const selectedGpu = gpuList.gpus.find((g) => g.index === gpuList.selected) ?? null;

  const [preset, setPreset] = useState<PresetId>("standard");
  const [custom, setCustom] = useState<CustomLimits>({ minutes: "", memoryMb: "" });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [presetUsed, setPresetUsed] = useState<PresetId>("standard");

  useEffect(() => {
    if (!testing) setStopping(false);
  }, [testing]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const gpuName = test.snap.gpu_name ?? selectedGpu?.name ?? null;
  const temp = useTelemetry(gpuName, testing, test.startedAt);

  const start = useCallback(() => {
    setPresetUsed(preset);
    void test.start(buildArgs(preset, custom, gpuList.selected));
  }, [preset, custom, gpuList.selected, test]);

  const stop = useCallback(() => {
    setStopping(true);
    void test.stop();
  }, [test]);

  const report = useCallback(
    () =>
      buildReport({
        snap: test.snap,
        lines: test.lines,
        history: test.history,
        presetTitle: PRESETS.find((p) => p.id === presetUsed)?.title ?? presetUsed,
        startedAt: test.startedAt,
        gpu: selectedGpu,
        maxTempC: temp.max,
        binary: binary.status,
      }),
    [test.snap, test.lines, test.history, test.startedAt, presetUsed, selectedGpu, temp.max, binary.status],
  );

  const exportReport = useCallback(async () => {
    const text = report();
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    const name = `memtest_vulkan_report_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.txt`;
    let saved = false;
    try {
      const path = await pickSavePath(name);
      if (path) {
        await api.writeTextFile(path, text);
        saved = true;
      }
    } catch (e) {
      setToast(toAppError(e).message);
      return;
    }
    try {
      await copyText(text);
      setToast(saved ? "Отчёт сохранён и скопирован в буфер обмена" : "Отчёт скопирован в буфер обмена");
    } catch {
      setToast(saved ? "Отчёт сохранён (в буфер скопировать не удалось)" : "Не удалось скопировать отчёт");
    }
  }, [report]);

  const copyLog = useCallback(async () => {
    try {
      await copyText(test.lines.map((l) => l.text).join("\r\n"));
      setToast("Лог скопирован");
    } catch {
      setToast("Не удалось скопировать лог");
    }
  }, [test.lines]);

  const canStart = useMemo(() => found && !testing && !download.running, [found, testing, download.running]);
  const hasResult = test.snap.state === "pass" || test.snap.state === "fail" || test.snap.iteration > 0;

  return (
    <div className="relative flex h-full flex-col">
      <Ambient state={test.snap.state} />
      <TitleBar onSettings={() => setSettingsOpen(true)} />

      <main className="relative z-10 min-h-0 flex-1 overflow-auto">
        <AnimatePresence mode="wait" initial={false}>
          {binary.status == null ? (
            <motion.div key="boot" className="grid h-full place-items-center faint text-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              Загрузка…
            </motion.div>
          ) : !found ? (
            <motion.div key="setup" className="h-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={SPRING}>
              <SetupScreen
                running={download.running}
                progress={download.progress}
                error={download.error}
                pickError={binary.error}
                onDownload={download.start}
                onCancel={download.cancel}
                onPick={binary.pick}
                onDismiss={() => {
                  download.setError(null);
                  binary.setError(null);
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="main"
              className="mx-auto grid max-w-[1160px] grid-cols-[336px_minmax(0,1fr)] gap-4 px-5 py-5"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={SPRING}
            >
              <div className="space-y-4">
                <StatusPanel
                  snap={test.snap}
                  stopping={stopping}
                  canStart={canStart}
                  onStart={start}
                  onStop={stop}
                  onExport={exportReport}
                  canExport={hasResult && !testing}
                />
                <ControlsPanel
                  gpus={gpuList.gpus}
                  loading={gpuList.loading}
                  error={gpuList.error}
                  selected={gpuList.selected}
                  disabled={testing}
                  onSelect={gpuList.select}
                  onReload={gpuList.reload}
                  preset={preset}
                  custom={custom}
                  onPreset={setPreset}
                  onCustom={setCustom}
                />
              </div>

              <div className="min-w-0 space-y-3.5">
                <ErrorBanner error={test.startError} onClose={() => test.setStartError(null)} />
                <StatsGrid snap={test.snap} history={test.history} telemetry={temp.current} maxTemp={temp.max} />
                <RawLog lines={test.lines} onCopy={copyLog} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        binary={binary.status}
        busy={testing}
        download={download}
        onPick={binary.pick}
        onClearCustom={binary.clearCustom}
        pickError={binary.error}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            className="glass glass-menu fixed bottom-5 left-1/2 z-[60] rounded-lg px-4 py-2.5 text-[13px] font-medium"
            initial={{ opacity: 0, y: 12, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 8, x: "-50%" }}
            transition={SPRING}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
