import { useSettingsStore } from "../core/store/useSettingsStore";

export type SoundCue = "completed" | "ask" | "handoff";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Ultra-subtle synthesized Web Audio harmonic micro-cues (zero external assets).
 * Respects the user's `soundEffects` setting.
 */
export function playSignalCue(cue: SoundCue): void {
  if (!useSettingsStore.getState().soundEffects) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playTone = (freq: number, startOffset: number, dur: number, gainPeak: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + dur + 0.02);
  };

  if (cue === "completed") {
    playTone(587.33, 0, 0.11, 0.035); // D5
    playTone(880.0, 0.065, 0.14, 0.03); // A5
  } else if (cue === "ask") {
    playTone(523.25, 0, 0.1, 0.035); // C5
    playTone(659.25, 0.08, 0.13, 0.035); // E5
  } else if (cue === "handoff") {
    playTone(440.0, 0, 0.08, 0.028); // A4
    playTone(659.25, 0.05, 0.11, 0.028); // E5
  }
}
