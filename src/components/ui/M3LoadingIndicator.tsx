import { useEffect, useMemo, useState } from "react";

export interface M3LoadingIndicatorProps {
  size?: "lg" | "md" | "compact";
  contained?: boolean;
  label?: string;
  layout?: "row" | "column";
  className?: string;
}

const SAMPLE_COUNT = 48;
const CX = 24;
const CY = 24;
const BASE_R = 16.5;

type ShapeRadiusFn = (theta: number) => number;

// 6 Material 3 Expressive rounded polygon generators sampled at uniform angles
const SHAPE_FUNCTIONS: ShapeRadiusFn[] = [
  // 0: Soft Burst (8-lobed rounded star)
  (t) => BASE_R * (0.86 + 0.14 * Math.cos(8 * t)),
  // 1: 7-Sided Cookie (static fallback for prefers-reduced-motion)
  (t) => BASE_R * (0.9 + 0.1 * Math.cos(7 * t)),
  // 2: 4-Leaf Clover
  (t) => BASE_R * (0.8 + 0.2 * Math.cos(4 * t)),
  // 3: Squircle Pill (superellipse-like 4-fold rounded form)
  (t) => {
    const c = Math.abs(Math.cos(t));
    const s = Math.abs(Math.sin(t));
    return (BASE_R * 0.94) / Math.pow(Math.pow(c, 3.2) + Math.pow(s, 3.2), 1 / 3.2);
  },
  // 4: 9-Sided Cookie
  (t) => BASE_R * (0.92 + 0.08 * Math.cos(9 * t)),
  // 5: Soft Pentagon
  (t) => {
    const sector = (2 * Math.PI) / 5;
    const local = ((t % sector) + sector) % sector - sector / 2;
    const poly = Math.cos(Math.PI / 5) / Math.cos(local);
    return BASE_R * (0.88 + 0.1 * Math.min(poly, 1.18));
  },
];

function sampleRadii(fn: ShapeRadiusFn): number[] {
  const out: number[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const theta = (i / SAMPLE_COUNT) * Math.PI * 2;
    out.push(fn(theta));
  }
  return out;
}

const SAMPLED_SHAPES = SHAPE_FUNCTIONS.map(sampleRadii);

function buildSmoothClosedPath(radii: number[], rotationRad: number): string {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const theta = (i / SAMPLE_COUNT) * Math.PI * 2 + rotationRad;
    const r = radii[i];
    pts.push({
      x: CX + r * Math.cos(theta),
      y: CY + r * Math.sin(theta),
    });
  }

  // Quadratic midpoint smoothing across all sampled vertices
  const firstMidX = (pts[SAMPLE_COUNT - 1].x + pts[0].x) / 2;
  const firstMidY = (pts[SAMPLE_COUNT - 1].y + pts[0].y) / 2;
  let d = `M ${firstMidX.toFixed(2)} ${firstMidY.toFixed(2)}`;

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % SAMPLE_COUNT];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    d += ` Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }

  return `${d} Z`;
}

function interpolateRadii(a: number[], b: number[], t: number): number[] {
  const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const out: number[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    out.push(a[i] + (b[i] - a[i]) * eased);
  }
  return out;
}

export function M3LoadingIndicator({
  size = "lg",
  contained = true,
  label,
  layout = "row",
  className = "",
}: M3LoadingIndicatorProps) {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  const [phase, setPhase] = useState<number>(1);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;

    let rafId = 0;
    const start = performance.now();
    const msPerShape = 650;

    const tick = (now: number) => {
      const elapsed = now - start;
      setPhase(elapsed / msPerShape);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [reducedMotion]);

  const pathData = useMemo(() => {
    if (reducedMotion) {
      // Static 7-Sided Cookie fallback under reduced motion
      return buildSmoothClosedPath(SAMPLED_SHAPES[1], 0);
    }
    const total = SAMPLED_SHAPES.length;
    const idxA = Math.floor(phase) % total;
    const idxB = (idxA + 1) % total;
    const frac = phase - Math.floor(phase);
    const radii = interpolateRadii(SAMPLED_SHAPES[idxA], SAMPLED_SHAPES[idxB], frac);
    const rotation = phase * 0.45;
    return buildSmoothClosedPath(radii, rotation);
  }, [phase, reducedMotion]);

  const outerPx = size === "lg" ? 48 : size === "md" ? 38 : 22;
  const svgPx = size === "lg" ? 38 : size === "md" ? 30 : 18;

  return (
    <div
      className={`m3-loading m3-loading--${layout} m3-loading--${size}${className ? ` ${className}` : ""}`}
      role="status"
      aria-live="polite"
      aria-label={label ?? "Loading"}
    >
      <div
        className={`m3-loading__badge${contained ? " is-contained" : " is-uncontained"}`}
        style={{ width: `${outerPx}px`, height: `${outerPx}px` }}
        aria-hidden="true"
      >
        <svg
          width={svgPx}
          height={svgPx}
          viewBox="0 0 48 48"
          className="m3-loading__svg"
        >
          <path d={pathData} fill="currentColor" />
        </svg>
      </div>
      {label && <span className="m3-loading__label">{label}</span>}
    </div>
  );
}
