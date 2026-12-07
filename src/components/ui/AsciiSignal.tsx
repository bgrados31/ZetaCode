import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { isUiInteracting } from "../../lib/perfMode";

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

function readCssVar(name: string, fallback: string): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
    fallback
  );
}

/**
 * Builds a tiny offscreen sprite atlas for all 9 micro-glyphs so each cell is a single
 * GPU-accelerated `drawImage` instead of ~15 `fillRect` calls.
 */
function buildGlyphAtlas(ink: string, px: number): HTMLCanvasElement {
  const glyphW = 5 * px;
  const glyphH = 7 * px;
  const atlas = document.createElement("canvas");
  atlas.width = glyphW * MICRO_GLYPHS.length;
  atlas.height = glyphH;
  const actx = atlas.getContext("2d");
  if (!actx) return atlas;
  actx.fillStyle = ink;

  for (let i = 0; i < MICRO_GLYPHS.length; i++) {
    const glyph = MICRO_GLYPHS[i];
    if (!glyph) continue;
    const ox = i * glyphW;
    for (let py = 0; py < 7; py++) {
      const mask = glyph[py];
      if (!mask) continue;
      for (let gx = 0; gx < 5; gx++) {
        if ((mask >> (4 - gx)) & 1) {
          actx.fillRect(ox + gx * px, py * px, px, px);
        }
      }
    }
  }
  return atlas;
}

export type SignalTone = "accent" | "success" | "warning";

interface AsciiSignalBarProps {
  width?: number;
  height?: number;
  tone?: SignalTone;
  className?: string;
}

/**
 * Lightweight physical-pixel Matrix/ASCII signal strip for working states & headers.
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

    const varName =
      tone === "success"
        ? "--zc-success"
        : tone === "warning"
          ? "--zc-warning"
          : "--zc-accent";

    const dpr = window.devicePixelRatio || 1;
    const bw = Math.max(1, Math.round(width * dpr));
    const bh = Math.max(1, Math.round(height * dpr));
    canvas.width = bw;
    canvas.height = bh;

    const px = Math.max(1, Math.round(dpr));
    const cellW = 7 * px;
    const cellH = 9 * px;
    const cols = Math.max(1, Math.floor(bw / cellW));
    const rows = Math.max(1, Math.floor(bh / cellH));
    const ox = Math.floor((bw - cols * cellW) / 2);
    const oy = Math.floor((bh - rows * cellH) / 2);

    let ink = readCssVar(varName, "#2dd4bf");
    let atlas = buildGlyphAtlas(ink, px);

    const mo = new MutationObserver(() => {
      const next = readCssVar(varName, "#2dd4bf");
      if (next !== ink) {
        ink = next;
        atlas = buildGlyphAtlas(ink, px);
      }
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-theme", "data-accent", "class"],
    });

    const glyphW = 5 * px;
    const glyphH = 7 * px;
    let rafId = 0;
    let lastDraw = 0;
    const startTime = performance.now();

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      if (document.hidden || isUiInteracting() || now - lastDraw < 33) return; // ~30fps
      lastDraw = now;

      const t = (now - startTime) * 0.001;
      ctx.clearRect(0, 0, bw, bh);

      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          const n = smoothNoise(cx * 0.45 - t * 2.2, cy * 0.5 + t * 0.4);
          const idx = Math.floor(n * (MICRO_GLYPHS.length - 0.01));
          if (idx <= 0) continue;
          ctx.globalAlpha = 0.25 + 0.75 * n;
          ctx.drawImage(
            atlas,
            idx * glyphW,
            0,
            glyphW,
            glyphH,
            ox + cx * cellW,
            oy + cy * cellH,
            glyphW,
            glyphH,
          );
        }
      }
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      mo.disconnect();
    };
  }, [width, height, tone]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      aria-hidden="true"
      className={cn("inline-block shrink-0", className)}
    />
  );
}

interface DecodeTextProps {
  text: string;
  durationMs?: number;
  className?: string;
}

const DECODE_CHARS = ".:-+xX#";

/**
 * Brief Matrix character decode reveal for headings and status banners.
 */
export function DecodeText({
  text,
  durationMs = 340,
  className,
}: DecodeTextProps) {
  const [rendered, setRendered] = useState(text);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      if (p >= 1) {
        setRendered(text);
        return;
      }
      const locked = Math.floor(p * text.length);
      let out = text.slice(0, locked);
      for (let i = locked; i < text.length; i++) {
        const ch = text[i];
        if (ch === " " || ch === "/" || ch === "-") {
          out += ch;
        } else {
          const idx = Math.floor(hash(i + now * 0.02, p * 17) * DECODE_CHARS.length);
          out += DECODE_CHARS[idx] ?? ".";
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
   * - "continuous": calm low-CPU flowing Matrix texture (24fps sprite atlas)
   * - "reveal": sweeps across a surface on mount and dissolves cleanly
   * - "radial-reveal": 60fps radial shockwave + phosphor aura expanding outward
   */
  mode?: "continuous" | "reveal" | "radial-reveal";
  revealDurationMs?: number;
  opacity?: number;
  className?: string;
}

/**
 * High-performance sprite-atlas Matrix/ASCII background surface driven by the active accent.
 * Uses ResizeObserver + MutationObserver + offscreen glyph atlas for zero per-frame reflows.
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

    const isOneShot = mode === "reveal" || mode === "radial-reveal";
    const minFrameMs = isOneShot ? 16 : 42; // 60fps for one-shot reveal, calm 24fps for ambient

    let dpr = window.devicePixelRatio || 1;
    let px = dpr >= 1.75 ? Math.round(dpr * 0.75) : 1;
    let bw = Math.max(1, Math.round(canvas.clientWidth * dpr));
    let bh = Math.max(1, Math.round(canvas.clientHeight * dpr));
    canvas.width = bw;
    canvas.height = bh;

    let ink = readCssVar("--zc-accent", "#2dd4bf");
    let atlas = buildGlyphAtlas(ink, px);

    const ro = new ResizeObserver((entries) => {
      if (isUiInteracting()) return;
      const entry = entries[0];
      if (!entry) return;
      dpr = window.devicePixelRatio || 1;
      const nextPx = dpr >= 1.75 ? Math.round(dpr * 0.75) : 1;
      const nextW = Math.max(1, Math.round(entry.contentRect.width * dpr));
      const nextH = Math.max(1, Math.round(entry.contentRect.height * dpr));
      if (nextPx !== px) {
        px = nextPx;
        atlas = buildGlyphAtlas(ink, px);
      }
      if (nextW !== bw || nextH !== bh) {
        bw = nextW;
        bh = nextH;
        canvas.width = bw;
        canvas.height = bh;
      }
    });
    ro.observe(canvas);

    const mo = new MutationObserver(() => {
      const nextInk = readCssVar("--zc-accent", "#2dd4bf");
      if (nextInk !== ink) {
        ink = nextInk;
        atlas = buildGlyphAtlas(ink, px);
      }
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-theme", "data-accent", "class"],
    });

    let rafId = 0;
    let lastDraw = 0;
    const startTime = performance.now();

    const frame = (now: number) => {
      const elapsed = now - startTime;
      if (isOneShot && elapsed >= revealDurationMs) {
        ctx.clearRect(0, 0, bw, bh);
        setDone(true);
        return;
      }

      rafId = window.requestAnimationFrame(frame);
      if (document.hidden || (!isOneShot && isUiInteracting()) || now - lastDraw < minFrameMs) {
        return;
      }
      lastDraw = now;

      ctx.clearRect(0, 0, bw, bh);

      const glyphW = 5 * px;
      const glyphH = 7 * px;
      const cellW = 8 * px;
      const cellH = 10 * px;
      const cols = Math.ceil(bw / cellW);
      const rows = Math.ceil(bh / cellH);
      const t = elapsed * 0.001;

      const progress = isOneShot ? Math.min(1, elapsed / revealDurationMs) : 0.5;
      const easeOut = 1 - Math.pow(1 - progress, 3);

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
            const jitter = (smoothNoise(cx * 0.22, cy * 0.22) - 0.5) * 0.08;
            const dist =
              Math.hypot(cx - centerCol, (cy - centerRow) * 1.18) / maxDist + jitter;
            const front = easeOut * 1.28;
            const band = 0.26;
            const behind = front - dist;
            if (behind < 0 || behind > band) continue;

            const norm = behind / band;
            const bell = Math.sin(norm * Math.PI);
            cellAlpha = bell * bell * (1 - progress * 0.55);
            densityBoost = bell * 0.45;
          }

          const n1 = smoothNoise(cx * 0.22 - t * 0.75, cy * 0.32 + t * 0.18);
          const n2 = smoothNoise(cx * 0.12 + t * 0.35, cy * 0.18 - t * 0.55);
          const d = Math.min(1, Math.max(0, n1 * 0.6 + n2 * 0.4 + densityBoost - 0.12));
          const idx = Math.floor(d * (MICRO_GLYPHS.length - 0.01));
          if (idx <= 0) continue;

          ctx.globalAlpha = opacity * envelope * cellAlpha * (0.25 + 0.75 * d);
          ctx.drawImage(
            atlas,
            idx * glyphW,
            0,
            glyphW,
            glyphH,
            cx * cellW,
            cy * cellH,
            glyphW,
            glyphH,
          );
        }
      }
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
    };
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
