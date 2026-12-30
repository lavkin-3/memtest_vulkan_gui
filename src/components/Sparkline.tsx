import type { SpeedPoint } from "../lib/types";

const W = 600;
const H = 88;

function path(vals: (number | null)[], max: number) {
  const pts = vals.map((v, i) =>
    v == null ? null : ([vals.length < 2 ? W / 2 : (i / (vals.length - 1)) * W, H - 6 - (v / max) * (H - 14)] as const),
  );
  return pts
    .filter(Boolean)
    .map((p, i) => `${i ? "L" : "M"}${p![0].toFixed(1)},${p![1].toFixed(1)}`)
    .join(" ");
}

export function Sparkline({ history }: { history: SpeedPoint[] }) {
  const all = history.flatMap((h) => [h.read ?? 0, h.write ?? 0]);
  const max = Math.max(1, ...all) * 1.1;
  const read = path(
    history.map((h) => h.read),
    max,
  );
  const write = path(
    history.map((h) => h.write),
    max,
  );

  if (history.length < 2) {
    return <div className="faint grid h-[88px] place-items-center text-xs">График появится после нескольких итераций</div>;
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[88px] w-full overflow-visible">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="white" strokeOpacity="0.07" />
      ))}
      <path d={write} fill="none" stroke="#8e929b" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={read} fill="none" stroke="#f0f1f3" strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
