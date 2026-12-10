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
