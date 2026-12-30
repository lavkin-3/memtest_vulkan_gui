import { motion, type HTMLMotionProps } from "framer-motion";
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { getLensMap } from "../lib/refract";

export const SPRING = { duration: 0.18, ease: [0.22, 1, 0.36, 1] } as const;
export const SOFT_SPRING = { duration: 0.2, ease: [0.22, 1, 0.36, 1] } as const;

interface LensState {
  href: string;
  w: number;
  h: number;
}

interface GlassCardProps extends HTMLMotionProps<"div"> {
  children?: ReactNode;
  /** Сила оптического преломления в пикселях (по умолчанию 22). */
  refract?: number;
  /** Ширина изогнутой фаски по кромке стекла в пикселях. */
  bevel?: number;
  /** Скругление углов (синхронизировано с SDF линзы). */
  radius?: number;
  /** Радиус лёгкого матирования стекла. */
  blur?: number;
  /** Хроматическая дисперсия (микро-разделение R/G/B на самом краю). */
  dispersion?: number;
  /** Подсветка стекла: "surface" (прозрачная линза) или "menu" (плотнее для оверлеев). */
  tone?: "surface" | "menu";
}

/**
 * Честный Liquid Glass с реальным SVG <feDisplacementMap> + хроматической дисперсией
 * по физическому SDF скруглённого прямоугольника и интерактивным Френель-бликом.
 */
export function GlassCard({
  className = "",
  style,
  children,
  refract = 22,
  bevel = 26,
  radius = 22,
  blur = 2.5,
  dispersion = 3.5,
  tone = "surface",
  onPointerMove,
  ...rest
}: GlassCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rawId = useId();
  const filterId = `lg-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [lens, setLens] = useState<LensState | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || refract <= 0) return;

    let raf = 0;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      if (w < 36 || h < 36) return;
      const map = getLensMap(w, h, radius, bevel);
      if (!map.href) return;
      setLens((prev) => (prev && prev.href === map.href && prev.w === w && prev.h === h ? prev : { href: map.href, w, h }));
    };

    measure();
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [radius, bevel, refract]);

  const handlePointer = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      el.style.setProperty("--gx", `${x.toFixed(1)}%`);
      el.style.setProperty("--gy", `${y.toFixed(1)}%`);
    }
    onPointerMove?.(e);
  };

  const backdrop = lens
    ? `url(#${filterId}) blur(${blur}px) saturate(140%) brightness(1.06)`
    : `blur(${tone === "menu" ? 16 : 8}px) saturate(138%) brightness(1.05)`;

  return (
    <>
      {lens && (
        <svg
          aria-hidden
          width={0}
          height={0}
          style={{ position: "fixed", left: -9999, top: -9999, width: 0, height: 0, pointerEvents: "none" }}
        >
          <defs>
            <filter
              id={filterId}
              x={0}
              y={0}
              width={lens.w}
              height={lens.h}
              filterUnits="userSpaceOnUse"
              primitiveUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={lens.href}
                x={0}
                y={0}
                width={lens.w}
                height={lens.h}
                preserveAspectRatio="none"
                result="map"
              />
              {dispersion > 0 ? (
                <>
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="map"
                    scale={refract + dispersion}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="dispR"
                  />
                  <feColorMatrix
                    in="dispR"
                    type="matrix"
                    values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                    result="chR"
                  />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="map"
                    scale={refract}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="dispG"
                  />
                  <feColorMatrix
                    in="dispG"
                    type="matrix"
                    values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                    result="chG"
                  />
                  <feDisplacementMap
                    in="SourceGraphic"
                    in2="map"
                    scale={Math.max(1, refract - dispersion)}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="dispB"
                  />
                  <feColorMatrix
                    in="dispB"
                    type="matrix"
                    values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                    result="chB"
                  />
                  <feBlend in="chR" in2="chG" mode="screen" result="chRG" />
                  <feBlend in="chRG" in2="chB" mode="screen" />
                </>
              ) : (
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="map"
                  scale={refract}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              )}
            </filter>
          </defs>
        </svg>
      )}
      <motion.div
        ref={ref}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SOFT_SPRING}
        onPointerMove={handlePointer}
        className={`glass ${tone === "menu" ? "glass-menu" : ""} ${className}`}
        style={{
          borderRadius: radius,
          WebkitBackdropFilter: backdrop,
          backdropFilter: backdrop,
          ...style,
        }}
        {...rest}
      >
        {children}
      </motion.div>
    </>
  );
}

interface BtnProps extends HTMLMotionProps<"button"> {
  variant?: "default" | "primary" | "danger";
  size?: "sm" | "md" | "lg";
}

export function GlassButton({ variant = "default", size = "md", className = "", children, disabled, ...rest }: BtnProps) {
  const v = variant === "primary" ? "btn-primary" : variant === "danger" ? "btn-danger" : "";
  const s = size === "lg" ? "btn-lg" : size === "sm" ? "btn-sm" : "";
  return (
    <motion.button className={`btn ${v} ${s} ${className}`} disabled={disabled} {...rest}>
      {children}
    </motion.button>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg className="spin" width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.24" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function ProgressBar({ value, rgb = "88 156 255" }: { value: number | null; rgb?: string }) {
  const indeterminate = value == null;
  return (
    <div className="bar" style={{ ["--bar" as string]: rgb }}>
      {indeterminate ? (
        <motion.div
          style={{ width: "30%" }}
          animate={{ x: ["-100%", "340%"] }}
          transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }}
        />
      ) : (
        <motion.div
          initial={false}
          animate={{ width: `${Math.max(1, Math.min(100, value))}%` }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        />
      )}
    </div>
  );
}
