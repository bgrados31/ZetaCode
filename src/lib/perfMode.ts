/**
 * Zero-overhead module-level interaction flag (no React state, zero re-renders).
 * Used to pause decorative canvas animations, ResizeObserver bitmap reallocations,
 * and smooth-scroll cascades during panel drag-resize or transitions so WebView2
 * hits locked 60–120fps.
 */
let activeCount = 0;
let cooldownTimer: number | null = null;

export function isUiInteracting(): boolean {
  return activeCount > 0;
}

export function beginUiInteraction(): void {
  if (cooldownTimer !== null) {
    window.clearTimeout(cooldownTimer);
    cooldownTimer = null;
  }
  activeCount += 1;
}

export function endUiInteraction(cooldownMs = 80): void {
  if (cooldownMs <= 0) {
    activeCount = Math.max(0, activeCount - 1);
    return;
  }
  if (cooldownTimer !== null) {
    window.clearTimeout(cooldownTimer);
  }
  cooldownTimer = window.setTimeout(() => {
    cooldownTimer = null;
    activeCount = Math.max(0, activeCount - 1);
  }, cooldownMs);
}

/**
 * Briefly pauses decorative canvases during a panel open/close/expand transition.
 */
export function pulseUiInteraction(durationMs = 260): void {
  beginUiInteraction();
  window.setTimeout(() => {
    activeCount = Math.max(0, activeCount - 1);
  }, durationMs);
}
