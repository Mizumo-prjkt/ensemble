import { useEffect, useMemo, useState } from "react";

export interface M3ProgressBarProps {
  variant?: "linear" | "circular";
  styleMode?: "flat" | "wavy";
  value?: number;
  label?: string;
  showPercentage?: boolean;
  size?: number;
  className?: string;
}

const LINEAR_WIDTH = 280;
const LINEAR_HEIGHT = 16;
const LINEAR_MID_Y = 8;
const WAVE_AMPLITUDE = 3;
const WAVE_WAVELENGTH = 24;

function buildWavyLinePath(xStart: number, xEnd: number, phaseShift: number): string {
  if (xEnd <= xStart + 1) return "";
  const step = 2;
  const pts: string[] = [];
  for (let x = xStart; x <= xEnd; x += step) {
    const y = LINEAR_MID_Y + WAVE_AMPLITUDE * Math.sin(((x - xStart) / WAVE_WAVELENGTH) * Math.PI * 2 - phaseShift);
    pts.push(`${x === xStart ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(2)}`);
  }
  const endY = LINEAR_MID_Y + WAVE_AMPLITUDE * Math.sin(((xEnd - xStart) / WAVE_WAVELENGTH) * Math.PI * 2 - phaseShift);
  pts.push(`L ${xEnd.toFixed(1)} ${endY.toFixed(2)}`);
  return pts.join(" ");
}

function buildCircularWavyPath(cx: number, cy: number, r: number, startAngle: number, sweepAngle: number, phase: number): string {
  const steps = Math.max(12, Math.round((Math.abs(sweepAngle) / (Math.PI * 2)) * 72));
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = startAngle + (sweepAngle * i) / steps;
    const radius = r + 1.8 * Math.sin(10 * theta - phase);
    const x = cx + radius * Math.cos(theta);
    const y = cy + radius * Math.sin(theta);
    pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join(" ");
}

function buildCircularArcPath(cx: number, cy: number, r: number, startAngle: number, sweepAngle: number): string {
  const clamped = Math.min(sweepAngle, Math.PI * 1.999);
  const x1 = cx + r * Math.cos(startAngle);
  const y1 = cy + r * Math.sin(startAngle);
  const x2 = cx + r * Math.cos(startAngle + clamped);
  const y2 = cy + r * Math.sin(startAngle + clamped);
  const largeArc = clamped > Math.PI ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function M3ProgressBar({
  variant = "linear",
  styleMode = "wavy",
  value,
  label,
  showPercentage = false,
  size = 48,
  className = "",
}: M3ProgressBarProps) {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const isIndeterminate = value === undefined;
  const clampedValue = value === undefined ? 0 : Math.max(0, Math.min(100, value));
  const useWavy = styleMode === "wavy" && !reducedMotion;

  useEffect(() => {
    if (reducedMotion || (!useWavy && !isIndeterminate)) return;
    let rafId = 0;
    const start = performance.now();
    const loop = (now: number) => {
      setTick((now - start) / 1000);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [reducedMotion, useWavy, isIndeterminate]);

  const linearGeometry = useMemo(() => {
    const pad = 4;
    const usable = LINEAR_WIDTH - pad * 2;
    const gap = 6;
    const stopX = LINEAR_WIDTH - 4;
    const phase = tick * 4.5;

    if (isIndeterminate) {
      const segWidth = usable * 0.42;
      const offset = reducedMotion ? usable * 0.25 : ((tick * 0.55) % 1.4 - 0.2) * usable;
      const startX = Math.max(pad, pad + offset);
      const endX = Math.min(LINEAR_WIDTH - pad, pad + offset + segWidth);
      const activePath =
        endX > startX + 2
          ? useWavy
            ? buildWavyLinePath(startX, endX, phase)
            : `M ${startX.toFixed(1)} ${LINEAR_MID_Y} L ${endX.toFixed(1)} ${LINEAR_MID_Y}`
          : "";
      return {
        activePath,
        trackBeforeEnd: Math.max(pad, startX - gap),
        trackAfterStart: Math.min(LINEAR_WIDTH - pad, endX + gap),
        stopX,
        showStop: false,
      };
    }

    const activeEnd = pad + (usable * clampedValue) / 100;
    const activePath =
      clampedValue > 0
        ? useWavy
          ? buildWavyLinePath(pad, Math.max(pad + 2, activeEnd), phase)
          : `M ${pad} ${LINEAR_MID_Y} L ${Math.max(pad + 2, activeEnd).toFixed(1)} ${LINEAR_MID_Y}`
        : "";
    const trackAfterStart = clampedValue === 0 ? pad : activeEnd + gap;
    return {
      activePath,
      trackBeforeEnd: pad,
      trackAfterStart,
      stopX,
      showStop: clampedValue < 100,
    };
  }, [clampedValue, isIndeterminate, reducedMotion, tick, useWavy]);

  if (variant === "circular") {
    const cx = 24;
    const cy = 24;
    const r = 18;
    const startAngle = -Math.PI / 2 + (isIndeterminate && !reducedMotion ? tick * 3.2 : 0);
    const sweep = isIndeterminate ? Math.PI * 1.15 : (clampedValue / 100) * Math.PI * 2;
    const activePath =
      sweep > 0.02
        ? useWavy
          ? buildCircularWavyPath(cx, cy, r, startAngle, sweep, tick * 4)
          : buildCircularArcPath(cx, cy, r, startAngle, sweep)
        : "";

    const trackGap = 0.28;
    const trackStart = startAngle + sweep + trackGap;
    const trackSweep = Math.max(0, Math.PI * 2 - sweep - trackGap * 2);
    const trackPath =
      !isIndeterminate && trackSweep > 0.08
        ? buildCircularArcPath(cx, cy, r, trackStart, trackSweep)
        : isIndeterminate
          ? ""
          : "";

    return (
      <div
        className={`m3-progress-circular${className ? ` ${className}` : ""}`}
        role="progressbar"
        aria-label={label ?? "Progress"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isIndeterminate ? undefined : Math.round(clampedValue)}
      >
        <svg width={size} height={size} viewBox="0 0 48 48" className="m3-progress-circular__svg">
          {isIndeterminate && (
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--color-border-subtle)"
              strokeWidth="4"
            />
          )}
          {trackPath && (
            <path
              d={trackPath}
              fill="none"
              stroke="var(--color-border-subtle)"
              strokeWidth="4"
              strokeLinecap="round"
            />
          )}
          {activePath && (
            <path
              d={activePath}
              fill="none"
              stroke="var(--color-accent-text)"
              strokeWidth="4"
              strokeLinecap="round"
            />
          )}
        </svg>
        {showPercentage && !isIndeterminate && (
          <span className="m3-progress-circular__pct">{Math.round(clampedValue)}%</span>
        )}
        {label && <span className="m3-progress__label">{label}</span>}
      </div>
    );
  }

  return (
    <div
      className={`m3-progress-linear${className ? ` ${className}` : ""}`}
      role="progressbar"
      aria-label={label ?? "Progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={isIndeterminate ? undefined : Math.round(clampedValue)}
    >
      {(label || (showPercentage && !isIndeterminate)) && (
        <div className="m3-progress-linear__header">
          {label && <span className="m3-progress__label">{label}</span>}
          {showPercentage && !isIndeterminate && (
            <span className="m3-progress__pct">{Math.round(clampedValue)}%</span>
          )}
        </div>
      )}
      <svg
        viewBox={`0 0 ${LINEAR_WIDTH} ${LINEAR_HEIGHT}`}
        preserveAspectRatio="none"
        className="m3-progress-linear__svg"
        aria-hidden="true"
      >
        {isIndeterminate && linearGeometry.trackBeforeEnd > 6 && (
          <line
            x1={4}
            y1={LINEAR_MID_Y}
            x2={linearGeometry.trackBeforeEnd}
            y2={LINEAR_MID_Y}
            stroke="var(--color-border-subtle)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        )}
        {linearGeometry.trackAfterStart < LINEAR_WIDTH - 6 && (
          <line
            x1={linearGeometry.trackAfterStart}
            y1={LINEAR_MID_Y}
            x2={LINEAR_WIDTH - 4}
            y2={LINEAR_MID_Y}
            stroke="var(--color-border-subtle)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        )}
        {linearGeometry.activePath && (
          <path
            d={linearGeometry.activePath}
            fill="none"
            stroke="var(--color-accent-text)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {linearGeometry.showStop && (
          <circle
            cx={linearGeometry.stopX}
            cy={LINEAR_MID_Y}
            r="2"
            fill="var(--color-accent-text)"
          />
        )}
      </svg>
    </div>
  );
}
