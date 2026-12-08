import { useEffect, useRef, useState, type PointerEvent } from "react";
import { cn } from "../../lib/cn";
import { isUiInteracting } from "../../lib/perfMode";
import { tx } from "../../lib/i18n";

const LEVEL_LABELS: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Extra high",
};

interface Look {
  token: string;
  to: number;
  wander: number;
  drift: number;
  inkDark: string;
  inkLight: string;
}

const LOOKS: Record<string, Look> = {
  none: { token: "none", to: 0.24, wander: 0.18, drift: 0.1, inkDark: "#8b8b93", inkLight: "#66666f" },
  minimal: { token: "minimal", to: 0.34, wander: 0.22, drift: 0.14, inkDark: "#64748b", inkLight: "#475569" },
  low: { token: "low", to: 0.44, wander: 0.26, drift: 0.2, inkDark: "#38bdf8", inkLight: "#0284c7" },
  medium: { token: "medium", to: 0.58, wander: 0.3, drift: 0.28, inkDark: "#2dd4bf", inkLight: "#0d9488" },
  high: { token: "high", to: 0.72, wander: 0.35, drift: 0.38, inkDark: "#34d399", inkLight: "#059669" },
  xhigh: { token: "xhigh", to: 0.86, wander: 0.4, drift: 0.48, inkDark: "#f59e0b", inkLight: "#b45309" },
  max: { token: "max", to: 0.96, wander: 0.45, drift: 0.56, inkDark: "#f59e0b", inkLight: "#b45309" },
};

const LADDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

function lookOf(id: string, i: number, n: number): Look {
  const known = LOOKS[id];
  if (known) return known;
  const at = n > 1 ? i / (n - 1) : 0;
  const idx = Math.min(LADDER.length - 1, Math.max(0, Math.round(at * (LADDER.length - 1))));
  return LOOKS[LADDER[idx]];
}

// Exact 5x7 micro-font bitmasks from Zeron's decode.luau (` .-+xXS80#@`)
const GLYPHS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0], // 0: space
  [0, 0, 0, 0, 0, 12, 12], // 1: .
  [0, 0, 0, 31, 0, 0, 0], // 2: -
  [0, 4, 4, 31, 4, 4, 0], // 3: +
  [0, 0, 17, 10, 4, 10, 17], // 4: x
  [17, 17, 10, 4, 10, 17, 17], // 5: X
  [15, 16, 16, 14, 1, 1, 30], // 6: S
  [14, 17, 17, 14, 17, 17, 14], // 7: 8
  [14, 17, 19, 21, 25, 17, 14], // 8: 0
  [10, 10, 31, 10, 31, 10, 10], // 9: #
  [14, 17, 23, 21, 23, 16, 15], // 10: @
];

const H = 24;
const KNOB = 18;
const FPS = 12;

const fract = (v: number) => v - Math.floor(v);
const hash = (x: number, y: number) =>
  fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);

function esNoise(x: number, y: number): number {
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

function easeOutCubic(t: number): number {
  const inv = 1 - Math.min(1, Math.max(0, t));
  return 1 - inv * inv * inv;
}

interface AsciiEffortSliderProps {
  levels: string[];
  value: string;
  onChange: (level: string) => void;
}

/**
 * 1:1 port of Zeron's ds/effort_slider.luau:
 * - 60fps pixel-by-pixel drag tracking + 140ms ease-out(3) snap tween
 * - 12fps quantized continuous ASCII value-noise field drawn at crisp physical pixels
 * - Hover ghost preview bar (10% tint) + 160ms knob hover/press grow
 * - Subtle roll transition on label change
 */
export function AsciiEffortSlider({
  levels,
  value,
  onChange,
}: AsciiEffortSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const fillRingRef = useRef<HTMLDivElement>(null);

  const safeLevels = levels.length > 0 ? levels : ["low", "medium", "high", "max"];
  const n = safeLevels.length;

  const [pressed, setPressed] = useState(false);
  const [liveIdx, setLiveIdx] = useState<number | null>(null);
  const [hoverFrac, setHoverFrac] = useState<number>(-1);
  const [trackWidth, setTrackWidth] = useState(250);

  const committedIdx = Math.max(0, safeLevels.indexOf(value));
  const activeIdx = liveIdx ?? committedIdx;
  const activeValue = safeLevels[activeIdx] ?? value;
  const activeLook = lookOf(activeValue, activeIdx, n);

  const isLight =
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-theme") === "light";
  const activeInk = isLight ? activeLook.inkLight : activeLook.inkDark;

  const inner = Math.max(trackWidth - 4, KNOB);
  const frac = (i: number) => (n > 1 ? i / (n - 1) : 0);
  const spot = (f: number) => 2 + KNOB / 2 + Math.floor(f * (inner - KNOB) + 0.5);
  const nearest = (f: number) =>
    Math.min(n - 1, Math.max(0, Math.round(f * (n - 1))));

  // Measure track width reactively
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      if (w > 0) setTrackWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Animation state refs (60fps pos tween + 12fps ASCII shader time)
  const posRef = useRef(spot(frac(activeIdx)));
  const tweenRef = useRef<{
    from: number;
    to: number;
    start: number;
    duration: number;
  } | null>(null);
  const placedRef = useRef(false);
  const pressedRef = useRef(false);
  const lookRef = useRef(activeLook);
  const inkRef = useRef(activeInk);
  const isLightRef = useRef(isLight);

  pressedRef.current = pressed;
  lookRef.current = activeLook;
  inkRef.current = activeInk;
  isLightRef.current = isLight;

  // Put pos smoothly (140ms out(3)) when value settles or track resizes
  useEffect(() => {
    if (pressedRef.current) return;
    const target = spot(frac(activeIdx));
    if (!placedRef.current || Math.abs(posRef.current - target) < 0.5) {
      tweenRef.current = null;
      posRef.current = target;
      placedRef.current = true;
      return;
    }
    tweenRef.current = {
      from: posRef.current,
      to: target,
      start: performance.now(),
      duration: 140,
    };
  }, [activeIdx, trackWidth]);

  // Unified 60fps loop: drives smooth knob/fill position at 60fps & ASCII noise at exact 12fps
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();
    let cssW = Math.max(1, canvas.clientWidth);
    let cssH = Math.max(1, canvas.clientHeight);
    let dpr = window.devicePixelRatio || 1;
    let backingW = Math.round(cssW * dpr);
    let backingH = Math.round(cssH * dpr);
    canvas.width = backingW;
    canvas.height = backingH;

    const ro = new ResizeObserver((entries) => {
      if (isUiInteracting()) return;
      const entry = entries[0];
      if (!entry) return;
      dpr = window.devicePixelRatio || 1;
      cssW = Math.max(1, entry.contentRect.width);
      cssH = Math.max(1, entry.contentRect.height);
      const nextW = Math.round(cssW * dpr);
      const nextH = Math.round(cssH * dpr);
      if (nextW !== backingW || nextH !== backingH) {
        backingW = nextW;
        backingH = nextH;
        canvas.width = backingW;
        canvas.height = backingH;
      }
    });
    ro.observe(canvas);

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      if (document.hidden || isUiInteracting()) return;

      // Advance 140ms ease-out(3) position tween if active
      if (tweenRef.current) {
        const tw = tweenRef.current;
        const p = (now - tw.start) / tw.duration;
        if (p >= 1) {
          posRef.current = tw.to;
          tweenRef.current = null;
        } else {
          posRef.current = tw.from + (tw.to - tw.from) * easeOutCubic(p);
        }
      }

      const pos = posRef.current;
      const fillW = Math.max(0, pos - 2);

      // Sync knob & fill ring directly at 60fps without React re-renders
      if (knobRef.current) {
        knobRef.current.style.transform = `translate3d(${pos - KNOB / 2}px, 0, 0)`;
      }
      if (fillRingRef.current) {
        fillRingRef.current.style.width = `${fillW}px`;
      }

      // Draw in exact physical pixel space for razor-sharp Zeron 5x7 bitmasks!
      // Zeron formula: px = max(1, round(1 * dpr)) / dpr -> on 1.25x/1.5x Windows, 1 physical px gives crisp 3-row density
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, backingW, backingH);

      if (fillW < 1) return;

      const physPx = dpr >= 1.75 ? Math.round(dpr * 0.75) : 1;
      const cellW = 6 * physPx;
      const cellH = 8 * physPx;

      const clipX = Math.round(2 * dpr);
      const clipY = Math.round(2 * dpr);
      const clipW = Math.max(1, Math.round(fillW * dpr));
      const clipH = Math.max(1, Math.round((cssH - 4) * dpr));

      const curInk = inkRef.current;
      const curLook = lookRef.current;
      const light = isLightRef.current;

      ctx.save();
      ctx.beginPath();
      ctx.rect(clipX, clipY, clipW, clipH);
      ctx.clip();

      // 1. Flat tint wash (0.14 dark / 0.28 light)
      ctx.fillStyle = curInk;
      ctx.globalAlpha = light ? 0.28 : 0.14;
      ctx.fillRect(clipX, clipY, clipW, clipH);

      // 2. Exact 12fps quantized time (continuous 600s loop, never stops)
      const elapsedSec = ((now - startTime) * 0.001) % 600;
      const quantizedTime = Math.floor(elapsedSec * FPS) / FPS;

      const rows = Math.max(1, Math.floor(clipH / cellH));
      const topPad = Math.floor((clipH - rows * cellH) * 0.5);
      const cols = Math.ceil(clipW / cellW);

      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          const u = Math.min(1, Math.max(0, ((cx + 0.5) * cellW) / Math.max(clipW, 1)));
          let d = 0.04 + (curLook.to - 0.04) * Math.pow(u, 1.4);
          // Blend horizontal drift with subtle vertical Matrix rain streaks on higher levels
          const rain =
            curLook.to >= 0.7
              ? (esNoise(cx * 0.75 + 11, cy * 0.42 - quantizedTime * curLook.drift * 2.2) - 0.5) *
                0.28
              : 0;
          d +=
            (esNoise(cx * 0.31 - quantizedTime * curLook.drift, cy * 0.57 + 3) - 0.5) *
              curLook.wander +
            rain;
          d = Math.min(1, Math.max(0, d));

          const glyph = GLYPHS[Math.floor(d * 10.999)];
          if (!glyph) continue;

          ctx.globalAlpha = 0.45 + 0.55 * d;
          const baseX = clipX + cx * cellW;
          const baseY = clipY + topPad + cy * cellH;
          for (let py = 0; py < 7; py++) {
            const mask = glyph[py];
            if (!mask) continue;
            for (let px = 0; px < 5; px++) {
              if ((mask >> (4 - px)) & 1) {
                ctx.fillRect(baseX + px * physPx, baseY + py * physPx, physPx, physPx);
              }
            }
          }
        }
      }

      ctx.restore();
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const localXFromEvent = (e: PointerEvent<HTMLDivElement>): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    return rect ? e.clientX - rect.left : 0;
  };

  const follow = (localX: number) => {
    const clampedX = Math.min(spot(1), Math.max(spot(0), localX));
    tweenRef.current = null;
    posRef.current = clampedX;

    const span = inner - KNOB;
    const f = span > 0 ? (clampedX - spot(0)) / span : 0;
    const idx = nearest(f);
    setLiveIdx(idx);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setPressed(true);
    follow(localXFromEvent(e));
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const lx = localXFromEvent(e);
    const span = inner - KNOB;
    const rawF = span > 0 ? Math.min(1, Math.max(0, (lx - 2 - KNOB / 2) / span)) : 0;
    setHoverFrac(frac(nearest(rawF)));

    if (pressed) {
      follow(lx);
    }
  };

  const handlePointerUp = () => {
    if (!pressed) return;
    const finalIdx = liveIdx ?? committedIdx;
    pressedRef.current = false;
    setPressed(false);
    setLiveIdx(null);

    const nextVal = safeLevels[finalIdx];
    if (nextVal && nextVal !== value) {
      onChange(nextVal);
    }

    // Always snap smoothly (140ms ease-out cubic) to the nearest notch center
    tweenRef.current = {
      from: posRef.current,
      to: spot(frac(finalIdx)),
      start: performance.now(),
      duration: 140,
    };
  };

  const grown = hoverFrac >= 0 || pressed;
  const hoverIdx = hoverFrac >= 0 ? nearest(hoverFrac) : activeIdx;
  const hoverLook = lookOf(safeLevels[hoverIdx] ?? "", hoverIdx, n);
  const hoverInk = isLight ? hoverLook.inkLight : hoverLook.inkDark;
  const hoverEdgeW = hoverFrac >= 0 ? Math.max(0, spot(hoverFrac) - 2) : 0;

  return (
    <div className="space-y-2 select-none">
      <div className="px-0.5 space-y-0.5">
        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
          {tx("REASONING")}
        </div>
        <div
          key={activeValue}
          className="text-[13px] font-semibold text-ink animate-[fadeRoll_180ms_ease-out]"
        >
          {LEVEL_LABELS[activeValue] ?? activeValue}
        </div>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={tx("Reasoning effort")}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={activeIdx}
        aria-valuetext={LEVEL_LABELS[activeValue] ?? activeValue}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          if (!pressed) setHoverFrac(-1);
        }}
        onKeyDown={(e) => {
          if ((e.key === "ArrowRight" || e.key === "ArrowUp") && committedIdx < n - 1) {
            onChange(safeLevels[committedIdx + 1]);
          } else if ((e.key === "ArrowLeft" || e.key === "ArrowDown") && committedIdx > 0) {
            onChange(safeLevels[committedIdx - 1]);
          } else if (e.key === "Home") {
            onChange(safeLevels[0]);
          } else if (e.key === "End") {
            onChange(safeLevels[n - 1]);
          }
        }}
        style={{ height: `${H}px` }}
        className="relative w-full rounded-[6px] border border-edge bg-terminal overflow-visible cursor-pointer outline-none"
      >
        {/* Hover ghost preview bar (10% tint, glides 140ms to hovered notch) */}
        <div
          style={{
            width: `${hoverEdgeW}px`,
            opacity: hoverFrac >= 0 ? 1 : 0,
          }}
          className="pointer-events-none absolute left-[2px] top-[2px] bottom-[2px] transition-[width,opacity] duration-150 ease-out"
        >
          <div
            style={{ backgroundColor: hoverInk }}
            className="w-full h-full rounded-[4px] opacity-12"
          />
        </div>

        {/* Full-width 1:1 physical pixel Canvas (zero CSS stretching) */}
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 block w-full h-full rounded-[6px]"
        />

        {/* Crisp 1px ink ring around the active fill region */}
        <div
          ref={fillRingRef}
          style={{
            borderColor: activeInk,
            opacity: isLight ? 0.45 : 0.32,
          }}
          className="pointer-events-none absolute left-[2px] top-[2px] bottom-[2px] rounded-[4px] border transition-colors duration-200"
        />

        {/* Intermediate notches (exact Zeron 2x6px pills) */}
        {safeLevels.slice(1, -1).map((lvl, idx) => {
          const k = idx + 1;
          return (
            <span
              key={lvl}
              style={{ left: `${spot(frac(k)) - 1}px` }}
              className="pointer-events-none absolute top-[9px] w-[2px] h-[6px] rounded-full bg-edge-strong"
            />
          );
        })}

        {/* Exact Zeron 3-layer tactile knob (grows 18x22 -> 20x24 on hover/press) */}
        <div
          ref={knobRef}
          style={{ backgroundColor: activeInk }}
          className={cn(
            "pointer-events-none absolute left-0 rounded-[6px] shadow-sm transition-[width,height,top,margin-left,background-color] duration-150",
            grown
              ? "-ml-[1px] top-0 w-[20px] h-[24px]"
              : "ml-0 top-[1px] w-[18px] h-[22px]",
          )}
        >
          <div className="absolute inset-[2px] rounded-[4px] bg-ink flex items-center justify-center">
            <span className="w-[2px] h-[8px] rounded-full bg-bg" />
          </div>
        </div>
      </div>
    </div>
  );
}
