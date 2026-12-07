import { useEffect, useRef } from "react";
import { cn } from "../../lib/cn";
import { isUiInteracting } from "../../lib/perfMode";

export type BackdropVariant = "world" | "neural" | "globe" | "topo";

export const BACKDROP_VARIANTS: { id: BackdropVariant; label: string }[] = [
  { id: "world", label: "World" },
  { id: "neural", label: "Neural" },
  { id: "globe", label: "Earth 3D" },
  { id: "topo", label: "Topology" },
];

// High-detail 72x30 equirectangular world landmass bitmap (used for both World Map and 3D Earth Globe!)
const WORLD_MAP: readonly string[] = [
  "000000000000000000000000111110000000000000000000000000000000000000000000",
  "000000011111110000000011111111000000000000000000000000000000000000000000",
  "000011111111111111000111111111000000000111100000011111111111110000000000",
  "001111111111111111100011111110000000111111111111111111111111111111000000",
  "001111111111111111110001111100000011111111111111111111111111111111110000",
  "000001111111111111110000011000001111111111111111111111111111111111100000",
  "000000111111111111111000000000011011111111111111111111111111111111000000",
  "000000011111111111110000000000011111111111111111111111111111111100000000",
  "000000001111111111100000000000001111111111111111111111111111111000000000",
  "000000000111111111000000000000011111111111111111111111111111110000000000",
  "000000000011111110000000000000011111001111111111111111111111001000000000",
  "000000000001111100000000000000000000000011111111111111111110001000000000",
  "000000000000111000000000000000001111111111111111111111111100000000000000",
  "000000000000011100000000000000111111111111111111111111110000000000000000",
  "000000000000001110000000000001111111111111101111111111100000000000000000",
  "000000000000000111100000000011111111111111000111101111000000000000000000",
  "000000000000000011111100000011111111111110000011000110010000000000000000",
  "000000000000000011111111000000001111111110000000000010110000000000000000",
  "000000000000000001111111110000000111111110000000000001101100000000000000",
  "000000000000000000111111111000000011111110000000000000000011000000000000",
  "000000000000000000011111111000000011111100000000000000000111111000000000",
  "000000000000000000011111110000000001111100100000000000001111111100000000",
  "000000000000000000001111100000000001111100100000000000011111111110000000",
  "000000000000000000001111000000000000111000000000000000011111111110000000",
  "000000000000000000001110000000000000110000000000000000001111111100000000",
  "000000000000000000001100000000000000000000000000000000000000001100000100",
  "000000000000000000001000000000000000000000000000000000000000000000001100",
  "000000000000000000001000000000000000000000000000000000000000000000000000",
  "000000000000000000000000000000000000000000000000000000000000000000000000",
  "000000000000000000000000000000000000000000000000000000000000000000000000",
];

function isWorldLand(u: number, v: number): boolean {
  const rows = WORLD_MAP.length;
  const cols = WORLD_MAP[0].length;
  const r = Math.min(rows - 1, Math.max(0, Math.floor(v * rows)));
  const c = ((Math.floor(u * cols) % cols) + cols) % cols;
  return WORLD_MAP[r]?.[c] === "1";
}

// Highlighted global hubs on the world map (normalized u, v)
const WORLD_HUBS: readonly [number, number][] = [
  [0.14, 0.30], // San Francisco
  [0.24, 0.28], // New York
  [0.29, 0.65], // Sao Paulo
  [0.47, 0.24], // London / Europe
  [0.52, 0.56], // Lagos / Africa
  [0.68, 0.42], // Bengaluru / India
  [0.83, 0.33], // Tokyo
  [0.85, 0.77], // Sydney
];

interface NeuralNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
}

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
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

interface AmbientMatrixBackdropProps {
  variant: BackdropVariant;
  pointerRef?: React.RefObject<{ x: number; y: number; active: boolean }>;
  className?: string;
}

/**
 * 60fps architectural dot-matrix ambient backdrop for New Chat.
 * Features live digitizing particle displacement (pieces snap/assemble into place),
 * high-detail World Map, real 3D Earth Globe with rotating continents, Neural Graph,
 * and Topology contours — all driven by semantic CSS tokens and responsive to cursor hover.
 */
export function AmbientMatrixBackdrop({
  variant,
  pointerRef,
  className,
}: AmbientMatrixBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();

    const neuralNodes: NeuralNode[] = Array.from({ length: 36 }, (_, i) => ({
      x: 0.06 + hash(i * 3.1, 1.7) * 0.88,
      y: 0.08 + hash(i * 7.3, 4.2) * 0.84,
      vx: (hash(i, 9.1) - 0.5) * 0.011,
      vy: (hash(i, 2.3) - 0.5) * 0.011,
      phase: hash(i, 5.5) * Math.PI * 2,
    }));

    // High-density Fibonacci sphere for 3D Earth Globe (lat/lon mapped to WORLD_MAP!)
    const globePoints: {
      x: number;
      y: number;
      z: number;
      land: boolean;
      seed: number;
    }[] = [];
    const numGlobePts = 1450;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < numGlobePts; i++) {
      const y = 1 - (i / (numGlobePts - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      // Convert sphere coords to equirectangular (u, v)
      const lon = Math.atan2(z, x); // -PI..PI
      const lat = Math.asin(Math.max(-1, Math.min(1, y))); // -PI/2..PI/2
      const u = (lon + Math.PI) / (Math.PI * 2);
      const v = 0.5 - lat / Math.PI;
      globePoints.push({
        x,
        y,
        z,
        land: isWorldLand(u, v),
        seed: hash(i * 1.7, 3.3),
      });
    }

    const drawPlusStar = (
      x: number,
      y: number,
      size: number,
      alpha: number,
      color: string,
    ) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(x - size * 0.5, y - size * 2.2, size, size * 4.4);
      ctx.fillRect(x - size * 2.2, y - size * 0.5, size * 4.4, size);
      ctx.restore();
    };

    let dpr = Math.min(1.25, window.devicePixelRatio || 1);
    let bw = Math.max(1, Math.round(canvas.clientWidth * dpr));
    let bh = Math.max(1, Math.round(canvas.clientHeight * dpr));
    canvas.width = bw;
    canvas.height = bh;

    const readThemeColors = () => {
      const styles = getComputedStyle(document.documentElement);
      return {
        ink: styles.getPropertyValue("--zc-ink").trim() || "#ededef",
        accent: styles.getPropertyValue("--zc-accent").trim() || "#2dd4bf",
      };
    };
    let { ink, accent } = readThemeColors();

    const ro = new ResizeObserver((entries) => {
      if (isUiInteracting()) return;
      const entry = entries[0];
      if (!entry) return;
      dpr = Math.min(1.25, window.devicePixelRatio || 1);
      const nextW = Math.max(1, Math.round(entry.contentRect.width * dpr));
      const nextH = Math.max(1, Math.round(entry.contentRect.height * dpr));
      if (nextW !== bw || nextH !== bh) {
        bw = nextW;
        bh = nextH;
        canvas.width = bw;
        canvas.height = bh;
      }
    });
    ro.observe(canvas);

    const mo = new MutationObserver(() => {
      const next = readThemeColors();
      ink = next.ink;
      accent = next.accent;
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-theme", "data-accent", "class"],
    });

    let lastDraw = 0;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      if (document.hidden || isUiInteracting() || now - lastDraw < 42) return;
      lastDraw = now;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, bw, bh);

      const t = (now - startTime) * 0.001;
      // Digitizing assembly progress on mount (0 -> 1 over 1.3s)
      const mountProgress = Math.min(1, t / 1.3);
      const mountEase = 1 - Math.pow(1 - mountProgress, 3);
      const dot = Math.max(1.3, 1.55 * dpr);

      const ptr = pointerRef?.current;
      const ptrX = ptr?.active ? ptr.x * dpr : -9999;
      const ptrY = ptr?.active ? ptr.y * dpr : -9999;
      const cursorR = 120 * dpr;

      if (variant === "world") {
        const WORLD_CODE_GLYPHS = "01:.-+xX/#<>[]{}*=~";
        const step = Math.max(8, Math.round(9.5 * dpr));
        const cols = Math.ceil(bw / step);
        const rows = Math.ceil(bh / step);

        const padX = bw * 0.04;
        const padY = bh * 0.08;
        const drawW = bw - padX * 2;
        const drawH = bh - padY * 2;
        const scanU = ((t * 0.13) % 1.4) - 0.2;

        const fontSize = Math.max(7, Math.round(8.2 * dpr));
        ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        // Precompute per-column vertical Matrix code cascade positions
        const colRainPos = new Float32Array(cols);
        for (let c = 0; c < cols; c++) {
          const speed = 2.2 + hash(c * 1.7, 4.1) * 3.4;
          colRainPos[c] = ((t * speed + hash(c * 2.3, 9.7) * (rows + 18)) % (rows + 18)) - 8;
        }

        for (let r = 0; r < rows; r++) {
          const baseY = r * step + step * 0.5;
          const v = (baseY - padY) / drawH;
          if (v < 0 || v >= 1) continue;

          for (let c = 0; c < cols; c++) {
            const baseX = c * step + step * 0.5;
            const u = (baseX - padX) / drawW;
            if (u < 0 || u >= 1) continue;

            const land = isWorldLand(u, v);
            const cellSeed = hash(c * 1.31, r * 2.17);

            if (land) {
              // Digitizing entrance: glyphs snap into continent coordinates
              const assemble = Math.min(
                1,
                Math.max(0, mountEase * 1.35 - cellSeed * 0.35),
              );
              const scatter = (1 - assemble) * 18 * dpr;

              // Living horizontal scanline + vertical per-column Matrix code rain
              const scanDist = Math.abs(u - scanU);
              const scanEnergy = Math.max(0, 1 - scanDist / 0.11);
              const rainDist = colRainPos[c] - r;
              const rainEnergy =
                rainDist >= 0 && rainDist < 5.5 ? 1 - rainDist / 5.5 : 0;
              const digitizeOffset =
                scanEnergy > 0.05
                  ? Math.sin(t * 14 + cellSeed * 25) * scanEnergy * 2.4 * dpr
                  : 0;

              // Cursor magnetic code excitement
              const cdx = baseX - ptrX;
              const cdy = baseY - ptrY;
              const cDist = Math.hypot(cdx, cdy);
              const cGlow = cDist < cursorR ? 1 - cDist / cursorR : 0;
              const push = cGlow * 3.0 * dpr;
              const ang = cDist > 0.01 ? Math.atan2(cdy, cdx) : 0;

              const px =
                baseX +
                (cellSeed - 0.5) * scatter +
                digitizeOffset +
                Math.cos(ang) * push;
              const py =
                baseY +
                (hash(r, c) - 0.5) * scatter +
                Math.sin(ang) * push;

              // Each cell cycles its own code character independently
              const cadence =
                1.2 + cellSeed * 2.4 + rainEnergy * 7.5 + scanEnergy * 8.0 + cGlow * 10.0;
              const charTick = Math.floor(t * cadence + cellSeed * 41);
              const glyphIdx = Math.floor(
                hash(c * 1.13 + charTick * 0.71, r * 1.79 + charTick * 0.37) *
                  WORLD_CODE_GLYPHS.length,
              );
              const glyph = WORLD_CODE_GLYPHS[glyphIdx] ?? "0";

              const shimmer = smoothNoise(c * 0.16 - t * 0.32, r * 0.16);
              const isAccent = rainEnergy > 0.55 || scanEnergy > 0.45 || cGlow > 0.3;

              ctx.fillStyle = isAccent ? accent : ink;
              ctx.globalAlpha = Math.min(
                0.82,
                (0.14 +
                  shimmer * 0.16 +
                  rainEnergy * 0.36 +
                  scanEnergy * 0.28 +
                  cGlow * 0.42) *
                  assemble,
              );
              ctx.fillText(glyph, px, py);
            } else if (cellSeed > 0.993) {
              const twinkle = 0.5 + 0.5 * Math.sin(t * 1.8 + c + r);
              const bit = Math.floor(t * 1.5 + cellSeed * 19) % 2 === 0 ? "0" : "1";
              ctx.fillStyle = ink;
              ctx.globalAlpha = (0.06 + twinkle * 0.11) * mountEase;
              ctx.fillText(bit, baseX, baseY);
            }
          }
        }

        // Animated data arcs between major global hubs
        ctx.lineWidth = Math.max(1, dpr * 0.7);
        for (let i = 0; i < WORLD_HUBS.length - 1; i += 2) {
          const [u1, v1] = WORLD_HUBS[i];
          const [u2, v2] = WORLD_HUBS[i + 1];
          const x1 = padX + u1 * drawW;
          const y1 = padY + v1 * drawH;
          const x2 = padX + u2 * drawW;
          const y2 = padY + v2 * drawH;
          const mx = (x1 + x2) * 0.5;
          const my = Math.min(y1, y2) - Math.abs(x2 - x1) * 0.16;

          ctx.strokeStyle = accent;
          ctx.globalAlpha = 0.12 * mountEase;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.quadraticCurveTo(mx, my, x2, y2);
          ctx.stroke();

          // Moving signal packet along the arc
          const p = (t * 0.32 + i * 0.23) % 1;
          const inv = 1 - p;
          const sx = inv * inv * x1 + 2 * inv * p * mx + p * p * x2;
          const sy = inv * inv * y1 + 2 * inv * p * my + p * p * y2;
          ctx.fillStyle = accent;
          ctx.globalAlpha = Math.sin(p * Math.PI) * 0.8 * mountEase;
          ctx.fillRect(sx - dot, sy - dot, dot * 2, dot * 2);
        }

        for (let i = 0; i < WORLD_HUBS.length; i++) {
          const [hx, hy] = WORLD_HUBS[i];
          const px = padX + hx * drawW;
          const py = padY + hy * drawH;
          const pulse = 0.45 + 0.55 * Math.sin(t * 2.0 + i * 1.3);
          drawPlusStar(
            px,
            py,
            dot * 0.85,
            (0.32 + pulse * 0.48) * mountEase,
            i % 2 === 0 ? accent : ink,
          );
        }
      } else if (variant === "globe") {
        // Real 3D Rotating Earth Globe with landmass continents + digitizing assembly!
        const cx = bw * 0.5;
        const cy = bh * 0.48;
        const radius = Math.min(bw, bh) * 0.43;
        const rotY = t * 0.22;
        const rotX = 0.24;
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);

        // Subtle outer atmospheric & orbital rings
        ctx.save();
        ctx.strokeStyle = ink;
        ctx.globalAlpha = 0.08 * mountEase;
        ctx.lineWidth = Math.max(1, dpr * 0.8);
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.02, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.14 * mountEase;
        ctx.beginPath();
        ctx.ellipse(cx, cy, radius * 1.24, radius * 0.34, -0.22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Vertical digitizing latitude sweep across the globe
        const sweepY = Math.sin(t * 0.7) * 0.95;

        for (let i = 0; i < globePoints.length; i++) {
          const pt = globePoints[i];
          const x1 = pt.x * cosY - pt.z * sinY;
          const z1 = pt.x * sinY + pt.z * cosY;
          const y2 = pt.y * cosX - z1 * sinX;
          const z2 = pt.y * sinX + z1 * cosX;

          const depth = (z2 + 1) * 0.5; // 0 back -> 1 front
          if (!pt.land && depth < 0.48) continue; // Keep back-side clean so front continents pop

          // Digitizing radial expansion on mount + subtle scanline micro-shift
          const assemble = Math.min(
            1,
            Math.max(0, mountEase * 1.3 - pt.seed * 0.3),
          );
          const sweepDist = Math.abs(pt.y - sweepY);
          const scan = pt.land ? Math.max(0, 1 - sweepDist / 0.18) : 0;
          const rScale = 1 + (1 - assemble) * 0.24 + scan * 0.025;

          const basePx = cx + x1 * radius * rScale;
          const basePy = cy - y2 * radius * rScale;

          const cdx = basePx - ptrX;
          const cdy = basePy - ptrY;
          const cDist = Math.hypot(cdx, cdy);
          const cGlow = cDist < cursorR ? 1 - cDist / cursorR : 0;

          if (pt.land) {
            const isAccent = scan > 0.45 || cGlow > 0.3 || (i % 37 === 0 && depth > 0.65);
            const sz = dot * (0.85 + depth * 0.9 + scan * 0.5 + cGlow * 0.6);
            ctx.fillStyle = isAccent ? accent : ink;
            ctx.globalAlpha =
              (0.08 + depth * 0.42 + scan * 0.32 + cGlow * 0.38) * assemble;
            ctx.fillRect(basePx - sz * 0.5, basePy - sz * 0.5, sz, sz);
          } else {
            // Ultra-faint ocean wireframe points for spherical depth
            ctx.fillStyle = ink;
            ctx.globalAlpha = (depth - 0.45) * 0.14 * assemble;
            ctx.fillRect(basePx, basePy, dot * 0.75, dot * 0.75);
          }
        }
      } else if (variant === "neural") {
        const gridStep = Math.round(28 * dpr);
        ctx.fillStyle = ink;
        ctx.globalAlpha = 0.06 * mountEase;
        for (let y = gridStep * 0.5; y < bh; y += gridStep) {
          for (let x = gridStep * 0.5; x < bw; x += gridStep) {
            ctx.fillRect(x, y, dot * 0.8, dot * 0.8);
          }
        }

        const pts = neuralNodes.map((n) => {
          const x =
            (((n.x + Math.sin(t * 0.35 + n.phase) * 0.035 + n.vx * t) % 1) + 1) %
            1;
          const y =
            (((n.y + Math.cos(t * 0.28 + n.phase) * 0.035 + n.vy * t) % 1) + 1) %
            1;
          let px = x * bw;
          let py = y * bh;
          const cdx = px - ptrX;
          const cdy = py - ptrY;
          const cDist = Math.hypot(cdx, cdy);
          const cGlow = cDist < cursorR * 1.25 ? 1 - cDist / (cursorR * 1.25) : 0;
          if (cGlow > 0 && cDist > 0.01) {
            px += (cdx / cDist) * cGlow * 8 * dpr;
            py += (cdy / cDist) * cGlow * 8 * dpr;
          }
          return { x: px, y: py, phase: n.phase, cGlow };
        });

        const maxLinkDist = Math.min(bw, bh) * 0.26;
        ctx.lineWidth = Math.max(1, dpr * 0.75);

        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            const dx = pts[j].x - pts[i].x;
            const dy = pts[j].y - pts[i].y;
            const dist = Math.hypot(dx, dy);
            if (dist > maxLinkDist) continue;
            const strength = 1 - dist / maxLinkDist;
            const linkGlow = Math.max(pts[i].cGlow, pts[j].cGlow);

            ctx.strokeStyle = linkGlow > 0.25 ? accent : ink;
            ctx.globalAlpha = (strength * 0.14 + linkGlow * 0.28) * mountEase;
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();

            if ((i + j) % 5 === 0) {
              const p = (t * 0.42 + (i * 0.19 + j * 0.11)) % 1;
              const sx = pts[i].x + dx * p;
              const sy = pts[i].y + dy * p;
              ctx.fillStyle = accent;
              ctx.globalAlpha = Math.sin(p * Math.PI) * strength * 0.78 * mountEase;
              ctx.fillRect(sx - dot, sy - dot, dot * 2, dot * 2);
            }
          }
        }

        for (let i = 0; i < pts.length; i++) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 2.1 + pts[i].phase);
          if (i % 4 === 0 || pts[i].cGlow > 0.25) {
            drawPlusStar(
              pts[i].x,
              pts[i].y,
              dot * (0.85 + pts[i].cGlow * 0.45),
              (0.28 + pulse * 0.42 + pts[i].cGlow * 0.3) * mountEase,
              accent,
            );
          } else {
            ctx.fillStyle = ink;
            ctx.globalAlpha = (0.18 + pulse * 0.25) * mountEase;
            ctx.fillRect(pts[i].x - dot, pts[i].y - dot, dot * 2, dot * 2);
          }
        }
      } else {
        // "topo" — digitizing elevation contour matrix with cursor ripple
        const step = Math.max(7, Math.round(9.5 * dpr));
        const cols = Math.ceil(bw / step);
        const rows = Math.ceil(bh / step);

        for (let r = 0; r < rows; r++) {
          const baseY = r * step;
          for (let c = 0; c < cols; c++) {
            const baseX = c * step;
            const n =
              smoothNoise(c * 0.085 + t * 0.14, r * 0.085 - t * 0.09) * 0.65 +
              smoothNoise(c * 0.17 - t * 0.08, r * 0.17 + t * 0.12) * 0.35;
            const band = Math.abs(((n * 6) % 1) - 0.5);
            if (band > 0.14) continue;

            const cdx = baseX - ptrX;
            const cdy = baseY - ptrY;
            const cDist = Math.hypot(cdx, cdy);
            const cGlow = cDist < cursorR ? 1 - cDist / cursorR : 0;

            const intensity = 1 - band / 0.14;
            const isPeak = n > 0.65 || cGlow > 0.3;
            const lift = cGlow * 4 * dpr;
            ctx.fillStyle = isPeak ? accent : ink;
            ctx.globalAlpha =
              (0.07 + intensity * (isPeak ? 0.35 : 0.2) + cGlow * 0.35) *
              mountEase;
            ctx.fillRect(baseX, baseY - lift, dot * (1 + cGlow * 0.5), dot * (1 + cGlow * 0.5));
          }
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
  }, [variant, pointerRef]);

  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 52% 48% at 50% 42%, var(--zc-bg) 0%, transparent 100%)",
          opacity: 0.55,
        }}
      />
    </div>
  );
}
