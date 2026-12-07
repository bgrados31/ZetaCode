import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";

const MICRO_GLYPHS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0], // space
  [0, 0, 0, 0, 0, 12, 12], // .
  [0, 0, 0, 31, 0, 0, 0], // -
  [0, 4, 4, 31, 4, 4, 0], // +
  [0, 0, 17, 10, 4, 10, 17], // x
  [17, 17, 10, 4, 10, 17, 17], // X
  [15, 16, 16, 14, 1, 1, 30], // S
  [14, 17, 17, 14, 17, 17, 14], // 8
  [10, 10, 31, 10, 31, 10, 10], // #
];

const fract = (v: number) => v - Math.floor(v);
const hash = (x: number, y: number) =>
  fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}

export type SignalTone = "accent" | "success" | "warning";

interface AsciiSignalBarProps {
  width?: number;
  height?: number;
  tone?: SignalTone;
  className?: string;
}

/**
 * Silky 60fps physical-pixel Matrix/ASCII signal strip for working states & headers.
 */
export function AsciiSignalBar({
  width = 36,
  height = 10,
  tone = "accent",
  className,
}: AsciiSignalBarProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();

    const varName =
      tone === "success"
        ? "--zc-success"
        : tone === "warning"
          ? "--zc-warning"
          : "--zc-accent";

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);

      const dpr = window.devicePixelRatio || 1;
      const bw = Math.round(width * dpr);
      const bh = Math.round(height * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }

      const ink =
        getComputedStyle(document.documentElement).getPropertyValue(varName).trim() ||
        "#2dd4bf";

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, bw, bh);
      ctx.fillStyle = ink;

      const px = dpr >= 1.75 ? Math.round(dpr * 0.75) : 1;
      const cellW = 6 * px;
      const cellH = 8 * px;
      const cols = Math.max(1, Math.floor(bw / cellW));
      const topPad = Math.max(0, Math.floor((bh - cellH) / 2));
      const t = (now - startTime) * 0.001;

      for (let cx = 0; cx < cols; cx++) {
        const wave = (Math.sin(cx * 0.65 - t * 2.4) + 1) * 0.5;
        const n = smoothNoise(cx * 0.45 - t * 1.4, 2.5);
        const d = Math.min(1, Math.max(0, wave * 0.55 + n * 0.45));
        const glyph = MICRO_GLYPHS[Math.floor(d * (MICRO_GLYPHS.length - 0.01))];
        if (!glyph) continue;

        ctx.globalAlpha = 0.25 + 0.75 * d;
        const bx = cx * cellW;
        for (let py = 0; py < 7; py++) {
          const mask = glyph[py];
          if (!mask) continue;
          for (let gx = 0; gx < 5; gx++) {
            if ((mask >> (4 - gx)) & 1) {
              ctx.fillRect(bx + gx * px, topPad + py * px, px, px);
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [width, height, tone]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px` }}
      className={cn("block shrink-0", className)}
      aria-hidden="true"
    />
  );
}

const DECODE_CHARS = ".:-+xXS8#@";

interface DecodeTextProps {
  text: string;
  className?: string;
  durationMs?: number;
}

/**
 * Crisp 60fps ASCII decode reveal for headings and telemetry labels.
 */
export function DecodeText({ text, className, durationMs = 360 }: DecodeTextProps) {
  const [rendered, setRendered] = useState(text);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      if (progress >= 1) {
        setRendered(text);
        return;
      }

      const settledCount = Math.floor(progress * text.length);
      let out = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === " " || i < settledCount) {
          out += ch;
        } else {
          const idx = Math.floor(hash(i + Math.floor(now / 36), settledCount) * DECODE_CHARS.length);
          out += DECODE_CHARS[idx];
        }
      }
      setRendered(out);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [text, durationMs]);

  return <span className={className}>{rendered}</span>;
}

interface AsciiMatrixSurfaceProps {
  /**
   * - "continuous": calm 60fps flowing Matrix texture (e.g. card header strip)
   * - "reveal": sweeps across a card on mount and dissolves cleanly
   * - "radial-reveal": silky 60fps radial shockwave + phosphor aura expanding outward on New Chat
   */
  mode?: "continuous" | "reveal" | "radial-reveal";
  revealDurationMs?: number;
  opacity?: number;
  className?: string;
}

/**
 * Full-bleed 60fps physical-pixel Matrix/ASCII background surface driven by the active accent.
 */
export function AsciiMatrixSurface({
  mode = "continuous",
  revealDurationMs = 1350,
  opacity = 0.24,
  className,
}: AsciiMatrixSurfaceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (done) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();
    const isOneShot = mode === "reveal" || mode === "radial-reveal";

    const frame = (now: number) => {
      const elapsed = now - startTime;
      if (isOneShot && elapsed >= revealDurationMs) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setDone(true);
        return;
      }

      rafId = window.requestAnimationFrame(frame);

      const cssW = Math.max(1, canvas.clientWidth);
      const cssH = Math.max(1, canvas.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      const bw = Math.round(cssW * dpr);
      const bh = Math.round(cssH * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }

      const ink =
        getComputedStyle(document.documentElement)
          .getPropertyValue("--zc-accent")
          .trim() || "#2dd4bf";

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, bw, bh);

      const px = dpr >= 1.75 ? Math.round(dpr * 0.75) : 1;
      const cellW = 7 * px;
      const cellH = 9 * px;
      const cols = Math.ceil(bw / cellW);
      const rows = Math.ceil(bh / cellH);
      const t = elapsed * 0.001;

      const progress = isOneShot ? Math.min(1, elapsed / revealDurationMs) : 0.5;
      const easeOut = 1 - Math.pow(1 - progress, 3);

      // Soft phosphor radial halo along the expanding shockwave crest
      if (mode === "radial-reveal") {
        const cxPx = bw * 0.5;
        const cyPx = bh * 0.34;
        const maxR = Math.hypot(bw * 0.55, bh * 0.72);
        const curR = Math.max(12, easeOut * maxR * 1.15);
        const innerR = Math.max(0, curR - maxR * 0.28);

        const grad = ctx.createRadialGradient(cxPx, cyPx, innerR, cxPx, cyPx, curR);
        grad.addColorStop(0, "transparent");
        grad.addColorStop(0.55, ink);
        grad.addColorStop(1, "transparent");

        ctx.save();
        ctx.globalAlpha = 0.085 * (1 - progress * 0.8);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, bw, bh);
        ctx.restore();
      }

      ctx.fillStyle = ink;

      const envelope =
        mode === "reveal"
          ? progress < 0.18
            ? progress / 0.18
            : Math.pow(1 - (progress - 0.18) / 0.82, 1.4)
          : 1;

      const centerCol = cols * 0.5;
      const centerRow = rows * 0.34;
      const maxDist = Math.hypot(centerCol, centerRow * 1.2) + 2;

      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          let cellAlpha = 1;
          let densityBoost = 0;

          if (mode === "radial-reveal") {
            // Subtle organic raggedness on the wave front using smoothNoise
            const jitter = (smoothNoise(cx * 0.22, cy * 0.22) - 0.5) * 0.08;
            const dist = Math.hypot(cx - centerCol, (cy - centerRow) * 1.18) / maxDist + jitter;
            const front = easeOut * 1.28;
            const band = 0.26;
            const behind = front - dist;
            if (behind < 0 || behind > band) continue;

            const norm = behind / band; // 0 at leading edge -> 1 at trailing edge
            const bell = Math.sin(norm * Math.PI);
            cellAlpha = bell * bell * (1 - progress * 0.55);
            densityBoost = bell * 0.45;
          }

          // Smooth, slow 60fps value-noise wave (zero choppy flicker)
          const n1 = smoothNoise(cx * 0.22 - t * 0.75, cy * 0.32 + t * 0.18);
          const n2 = smoothNoise(cx * 0.12 + t * 0.35, cy * 0.18 - t * 0.55);
          const d = Math.min(1, Math.max(0, n1 * 0.6 + n2 * 0.4 + densityBoost - 0.12));
          const glyph = MICRO_GLYPHS[Math.floor(d * (MICRO_GLYPHS.length - 0.01))];
          if (!glyph) continue;

          ctx.globalAlpha = opacity * envelope * cellAlpha * (0.25 + 0.75 * d);
          const bx = cx * cellW;
          const by = cy * cellH;
          for (let py = 0; py < 7; py++) {
            const mask = glyph[py];
            if (!mask) continue;
            for (let gx = 0; gx < 5; gx++) {
              if ((mask >> (4 - gx)) & 1) {
                ctx.fillRect(bx + gx * px, by + py * px, px, px);
              }
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, revealDurationMs, opacity, done]);

  if (done) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 block w-full h-full", className)}
    />
  );
}
