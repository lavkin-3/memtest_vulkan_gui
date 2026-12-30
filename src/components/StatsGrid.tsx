import type { ReactNode } from "react";
import type { Snapshot, SpeedPoint, Telemetry } from "../lib/types";
import { fmtClock, fmtInt, fmtSpeed } from "../lib/format";
import { GlassCard } from "./ui";
import { Sparkline } from "./Sparkline";

function Tile({
  label,
  value,
  unit,
  sub,
  color,
  tintRgb,
  title,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  color?: string;
  tintRgb?: string;
  title?: string;
}) {
  return (
    <GlassCard
      title={title}
      className="px-4 py-3.5"
      refract={18}
      bevel={22}
      radius={20}
      blur={2}
      dispersion={2.8}
      style={
        tintRgb
          ? {
              background: `rgb(${tintRgb} / 0.08)`,
              boxShadow: `inset 0 1px 0 rgba(255,255,255,0.32), inset 0 0 0 1px rgb(${tintRgb} / 0.24), 0 16px 34px -18px rgba(0,0,0,0.72)`,
            }
          : undefined
      }
    >
      <div className="label">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="num text-[26px] font-semibold leading-none tracking-tight" style={color ? { color } : undefined}>
          {value}
        </span>
        {unit && <span className="faint text-xs">{unit}</span>}
      </div>
      <div className="faint mt-1.5 min-h-[1rem] truncate text-[11.5px]">{sub}</div>
    </GlassCard>
  );
}

interface Props {
  snap: Snapshot;
  history: SpeedPoint[];
  telemetry: Telemetry | null;
  maxTemp: number | null;
}

export function StatsGrid({ snap, history, telemetry, maxTemp }: Props) {
  const hasErr = snap.error_events > 0;
  const t = telemetry?.available ? telemetry : null;
  const temp = t?.temperature_c;
  const tempColor = temp == null ? undefined : temp >= 85 ? "#f86060" : temp >= 75 ? "#f59e0b" : undefined;
  const tempRgb = temp == null ? undefined : temp >= 85 ? "248 96 96" : temp >= 75 ? "245 158 11" : undefined;
  const tempSub = t
    ? [
        t.utilization_pct != null ? `загрузка ${t.utilization_pct.toFixed(0)}%` : null,
        t.power_w != null ? `${t.power_w.toFixed(0)} Вт` : null,
        maxTemp != null ? `макс ${maxTemp.toFixed(0)}°` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "nvidia-smi недоступен";

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-3 gap-3.5">
        <Tile
          label="Итерация"
          value={snap.iteration > 0 ? fmtInt(snap.iteration) : "—"}
          sub={snap.last_pass_secs != null ? `последняя ${snap.last_pass_secs.toFixed(2)} с` : undefined}
        />
        <Tile
          label="Чтение"
          value={fmtSpeed(snap.read_gbps)}
          unit="ГБ/с"
          sub={snap.checked_gb != null ? `проверено ${snap.checked_gb.toFixed(1)} ГБ` : undefined}
        />
        <Tile
          label="Запись"
          value={fmtSpeed(snap.write_gbps)}
          unit="ГБ/с"
          sub={snap.written_gb != null ? `записано ${snap.written_gb.toFixed(1)} ГБ` : undefined}
        />
        <Tile
          label="Ошибки"
          value={fmtInt(snap.total_errors)}
          sub={hasErr ? `событий: ${snap.error_events}${snap.error_mode ? ` · ${snap.error_mode}` : ""}` : snap.iteration > 0 ? "без ошибок" : undefined}
          color={hasErr ? "#f86060" : snap.iteration > 0 ? "#34d387" : undefined}
          tintRgb={hasErr ? "248 96 96" : undefined}
        />
        <Tile
          label="Время"
          value={fmtClock(snap.elapsed_secs)}
          sub={snap.standard_passed ? "стандартный тест пройден" : undefined}
        />
        <Tile
          label="Температура"
          value={temp != null ? temp.toFixed(0) : "—"}
          unit={temp != null ? "°C" : undefined}
          sub={tempSub}
          color={tempColor}
          tintRgb={tempRgb}
          title={telemetry && !telemetry.available ? telemetry.reason ?? undefined : undefined}
        />
      </div>

      <GlassCard className="px-4 py-3.5" refract={22} bevel={26} radius={22} blur={2.5} dispersion={3.2}>
        <div className="mb-2 flex items-center justify-between">
          <span className="label">Пропускная способность</span>
          <span className="dim flex items-center gap-3.5 text-[11.5px]">
            <span className="flex items-center gap-1.5">
              <i className="inline-block h-[2px] w-3 bg-[#f0f1f3]" />
              чтение
            </span>
            <span className="flex items-center gap-1.5">
              <i className="inline-block h-[2px] w-3 bg-[#8e929b]" />
              запись
            </span>
          </span>
        </div>
        <Sparkline history={history} />
      </GlassCard>

      {snap.bad_ranges.length > 0 && (
        <GlassCard
          className="px-4 py-3.5"
          refract={18}
          bevel={22}
          radius={20}
          blur={2.5}
          dispersion={2.5}
          style={{
            background: "rgba(248, 96, 96, 0.08)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.28), inset 0 0 0 1px rgba(248, 96, 96, 0.3)",
          }}
        >
          <div className="label mb-2 !text-red-300">Битые адреса ({snap.bad_ranges.length})</div>
          <ul className="selectable max-h-28 space-y-1 overflow-auto font-mono text-[12px] text-red-100">
            {snap.bad_ranges.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </GlassCard>
      )}
    </div>
  );
}
