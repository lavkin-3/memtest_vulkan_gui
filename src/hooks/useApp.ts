import { useCallback, useEffect, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { api, pickExe, toAppError } from "../lib/api";
import {
  EMPTY_SNAPSHOT,
  type AppError,
  type BinaryStatus,
  type DownloadProgress,
  type GpuInfo,
  type LogLine,
  type Snapshot,
  type SpeedPoint,
  type StartArgs,
  type Telemetry,
} from "../lib/types";

/** Подписка на событие Tauri с корректной отпиской (в т.ч. под React StrictMode). */
function useTauriEvent<T>(name: string, handler: (payload: T) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    let dead = false;
    let un: UnlistenFn | null = null;
    listen<T>(name, (e) => ref.current(e.payload)).then((f) => {
      if (dead) f();
      else un = f;
    });
    return () => {
      dead = true;
      un?.();
    };
  }, [name]);
}

export function useBinary() {
  const [status, setStatus] = useState<BinaryStatus | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await api.binaryStatus());
    } catch (e) {
      setError(toAppError(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pick = useCallback(async () => {
    setError(null);
    try {
      const path = await pickExe();
      if (path) setStatus(await api.setCustomBinary(path));
    } catch (e) {
      setError(toAppError(e));
    }
  }, []);

  const clearCustom = useCallback(async () => {
    setError(null);
    try {
      setStatus(await api.clearCustomBinary());
    } catch (e) {
      setError(toAppError(e));
    }
  }, []);

  return { status, setStatus, error, setError, refresh, pick, clearCustom };
}

export function useDownload(onDone: (s: BinaryStatus) => void) {
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  useTauriEvent<DownloadProgress>("download://progress", setProgress);

  const start = useCallback(async () => {
    setError(null);
    setProgress(null);
    setRunning(true);
    try {
      onDone(await api.download());
    } catch (e) {
      const err = toAppError(e);
      if (err.code !== "cancelled") setError(err);
    } finally {
      setRunning(false);
      setProgress(null);
    }
  }, [onDone]);

  const cancel = useCallback(() => void api.cancelDownload(), []);

  return { progress, running, error, setError, start, cancel };
}

export function useGpus(enabled: boolean, busy: boolean) {
  const [gpus, setGpus] = useState<GpuInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [selected, setSelected] = useState<number | null>(() => {
    const v = localStorage.getItem("gpuIndex");
    return v ? Number(v) : null;
  });

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listGpus();
      setGpus(list);
      setSelected((cur) => (cur != null && list.some((g) => g.index === cur) ? cur : list[0]?.index ?? null));
    } catch (e) {
      setGpus([]);
      setError(toAppError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled && !busy) void reload();
    // перескан при появлении/смене бинарника; во время теста не трогаем
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const select = useCallback((i: number) => {
    setSelected(i);
    localStorage.setItem("gpuIndex", String(i));
  }, []);

  return { gpus, loading, error, selected, select, reload };
}

export function useTest() {
  const [snap, setSnap] = useState<Snapshot>(EMPTY_SNAPSHOT);
  const [lines, setLines] = useState<LogLine[]>([]);
  const [history, setHistory] = useState<SpeedPoint[]>([]);
  const [startError, setStartError] = useState<AppError | null>(null);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const lastIter = useRef(0);

  useTauriEvent<LogLine[]>("test://lines", (batch) =>
    setLines((prev) => {
      const next = prev.concat(batch);
      return next.length > 5000 ? next.slice(next.length - 5000) : next;
    }),
  );

  useTauriEvent<Snapshot>("test://snapshot", (s) => {
    setSnap(s);
    if (s.iteration > 0 && s.iteration !== lastIter.current) {
      lastIter.current = s.iteration;
      setHistory((h) => {
        const next = h.concat({ iteration: s.iteration, read: s.read_gbps, write: s.write_gbps });
        return next.length > 240 ? next.slice(next.length - 240) : next;
      });
    }
  });

  const start = useCallback(async (args: StartArgs) => {
    setStartError(null);
    setLines([]);
    setHistory([]);
    lastIter.current = 0;
    setSnap({ ...EMPTY_SNAPSHOT, state: "testing", phase: "Запуск утилиты…", time_limit_secs: args.timeLimitSecs });
    setStartedAt(new Date());
    try {
      await api.startTest(args);
    } catch (e) {
      setSnap(EMPTY_SNAPSHOT);
      setStartError(toAppError(e));
    }
  }, []);

  const stop = useCallback(async () => {
    try {
      await api.stopTest();
    } catch (e) {
      setStartError(toAppError(e));
    }
  }, []);

  return { snap, lines, history, startError, setStartError, startedAt, start, stop };
}

export interface TempStats {
  current: Telemetry | null;
  max: number | null;
}

/** Опрос nvidia-smi раз в 2 секунды, пока идёт тест; один раз — при смене карты. */
export function useTelemetry(gpuName: string | null, testing: boolean, resetKey: unknown): TempStats {
  const [current, setCurrent] = useState<Telemetry | null>(null);
  const [max, setMax] = useState<number | null>(null);

  useEffect(() => setMax(null), [resetKey]);

  useEffect(() => {
    let dead = false;
    const poll = async () => {
      try {
        const t = await api.telemetry(gpuName);
        if (dead) return;
        setCurrent(t);
        if (t.temperature_c != null) setMax((m) => (m == null ? t.temperature_c : Math.max(m, t.temperature_c!)));
      } catch {
        /* мониторинг необязателен */
      }
    };
    void poll();
    if (!testing) return () => void (dead = true);
    const id = setInterval(poll, 2000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, [gpuName, testing]);

  return { current, max };
}
