import type { StartArgs } from "./types";

export type PresetId = "quick" | "standard" | "stress" | "custom";

export interface PresetDef {
  id: PresetId;
  title: string;
  subtitle: string;
}

export const PRESETS: PresetDef[] = [
  { id: "quick", title: "Быстрый", subtitle: "2 минуты" },
  { id: "standard", title: "Стандартный", subtitle: "~5–10 минут" },
  { id: "stress", title: "Стресс", subtitle: "бесконечно" },
  { id: "custom", title: "Свой", subtitle: "время / память" },
];

export interface CustomLimits {
  minutes: string; // пусто = без ограничения
  memoryMb: string; // пусто = авто
}

function posInt(s: string): number | null {
  const n = Math.floor(Number(s.replace(",", ".")));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseCustom(c: CustomLimits) {
  const minutes = c.minutes.trim() ? Number(c.minutes.replace(",", ".")) : null;
  return {
    timeLimitSecs: minutes && Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : null,
    memoryMb: posInt(c.memoryMb),
  };
}

export function buildArgs(preset: PresetId, custom: CustomLimits, gpuIndex: number | null): StartArgs {
  const base = { gpuIndex, memoryMb: null as number | null };
  switch (preset) {
    case "quick":
      return { ...base, timeLimitSecs: 120, stopOnStandardPass: false, expectedSecs: 120 };
    case "standard":
      // утилита сама печатает «Standard 5-minute test PASSed» (~5,5 мин) — останавливаемся на нём;
      // 10 минут — страховочный лимит для версий без такого сообщения.
      return { ...base, timeLimitSecs: 600, stopOnStandardPass: true, expectedSecs: 330 };
    case "stress":
      return { ...base, timeLimitSecs: null, stopOnStandardPass: false, expectedSecs: null };
    case "custom": {
      const { timeLimitSecs, memoryMb } = parseCustom(custom);
      return { gpuIndex, memoryMb, timeLimitSecs, stopOnStandardPass: false, expectedSecs: timeLimitSecs };
    }
  }
}
