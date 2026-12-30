import type { TestState } from "../lib/types";

export const THEME: Record<TestState, { rgb: string; hex: string; label: string }> = {
  idle: { rgb: "180 184 192", hex: "#b4b8c0", label: "IDLE" },
  testing: { rgb: "88 156 255", hex: "#589cff", label: "TESTING" },
  pass: { rgb: "52 211 135", hex: "#34d387", label: "PASS" },
  fail: { rgb: "248 96 96", hex: "#f86060", label: "FAIL" },
};

/**
 * Строгий монохромный оптический фон (никаких фиолетово-циановых градиентов).
 * Геометрические дуги, тонкая сетка и мягкий нейтральный свет дают стеклу
 * реальные линии и контраст для честного преломления на кромках.
 */
export function Ambient(_props: { state: TestState }) {
  return (
    <div className="optical-backdrop" aria-hidden>
      <div className="optical-light optical-light-1" />
      <div className="optical-light optical-light-2" />
      <div className="optical-light optical-light-3" />
      <div className="optical-grid" />
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        {/* Строгие монохромные оптические линии — красиво изгибаются под линзами карточек */}
        <circle cx="210" cy="240" r="240" stroke="white" strokeOpacity="0.11" strokeWidth="1.25" />
        <circle cx="210" cy="240" r="320" stroke="white" strokeOpacity="0.065" strokeWidth="1" />
        <circle cx="980" cy="600" r="260" stroke="white" strokeOpacity="0.1" strokeWidth="1.25" />
        <circle cx="980" cy="600" r="360" stroke="white" strokeOpacity="0.055" strokeWidth="1" />
        <line x1="0" y1="540" x2="1200" y2="120" stroke="white" strokeOpacity="0.09" strokeWidth="1.5" />
        <line x1="0" y1="620" x2="1200" y2="200" stroke="white" strokeOpacity="0.055" strokeWidth="1" />
        <line x1="120" y1="0" x2="900" y2="800" stroke="white" strokeOpacity="0.045" strokeWidth="1" />
        {/* Аккуратные световые полосы — создают видимое смещение RGB и кривизну линзы */}
        <rect x="64" y="138" width="220" height="2" fill="white" fillOpacity="0.18" />
        <rect x="860" y="210" width="260" height="2" fill="white" fillOpacity="0.15" />
        <rect x="520" y="458" width="380" height="1.5" fill="white" fillOpacity="0.16" />
        <rect x="180" y="646" width="300" height="2" fill="white" fillOpacity="0.14" />
        <circle cx="620" cy="285" r="96" fill="white" fillOpacity="0.04" stroke="white" strokeOpacity="0.11" />
        <circle cx="340" cy="480" r="54" fill="white" fillOpacity="0.045" stroke="white" strokeOpacity="0.12" />
        <circle cx="885" cy="390" r="72" fill="white" fillOpacity="0.035" stroke="white" strokeOpacity="0.1" />
      </svg>
    </div>
  );
}
