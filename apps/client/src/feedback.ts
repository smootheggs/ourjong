import { getSettings } from "./settings";

/**
 * A short vibration, when the device has a motor and Haptics is on in Settings. Browsers and
 * WebViews without vibration support (or without the permission) quietly do nothing.
 */
export function haptic(pattern: number | readonly number[]): void {
  if (!getSettings().haptics) return;
  try {
    navigator.vibrate?.(pattern as number | number[]);
  } catch {
    // Unsupported or blocked.
  }
}

/** Whether game sounds (files and the synthesized ticks) should play. */
export function soundOn(): boolean {
  return getSettings().sound;
}

let chimeContext: AudioContext | null = null;

/** A soft two-note chime (timer done, round over), synthesized so there's no file to ship. */
export function chime(): void {
  if (!getSettings().sound) return;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    chimeContext ??= new Ctor();
    const ctx = chimeContext;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    const now = ctx.currentTime;
    [880, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = now + i * 0.16;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.65);
    });
  } catch {
    // No audio: the screen still shows the time is up.
  }
}
