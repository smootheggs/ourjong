import { useEffect, useRef, useState } from "react";
import { TILT_START, readTilt, screenAxisG } from "@ourjong/night";
import type { TiltState } from "@ourjong/night";

type MotionPermission = { requestPermission?: () => Promise<"granted" | "denied"> };

/**
 * Asks for motion access where the browser wants a tap first (iOS Safari). Android's WebView
 * and Chrome need nothing, so this resolves at once there. Call it from a button's click.
 */
export async function requestMotionAccess(): Promise<boolean> {
  try {
    const ctor = (window as unknown as { DeviceMotionEvent?: MotionPermission }).DeviceMotionEvent;
    if (ctor?.requestPermission) return (await ctor.requestPermission()) === "granted";
    return typeof window.DeviceMotionEvent !== "undefined";
  } catch {
    return false;
  }
}

/**
 * Tilt answers while `enabled`: down for "got", up for "pass" (see readTilt). Reports whether the
 * device has sent any motion at all, so the screen can fall back to tapping.
 */
export function useTilt(enabled: boolean, onTilt: (event: "got" | "pass") => void): { sensing: boolean | null } {
  const [sensing, setSensing] = useState<boolean | null>(null);
  const handler = useRef(onTilt);
  handler.current = onTilt;

  useEffect(() => {
    if (!enabled) return undefined;
    let state: TiltState = TILT_START;
    let seen = false;
    const onMotion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      if (!g) return;
      const z = screenAxisG(g.x, g.y, g.z);
      if (!Number.isFinite(z)) return;
      if (!seen) {
        seen = true;
        setSensing(true);
      }
      const read = readTilt(state, z);
      state = read.state;
      if (read.event) handler.current(read.event);
    };
    window.addEventListener("devicemotion", onMotion);
    const timeout = window.setTimeout(() => {
      if (!seen) setSensing(false);
    }, 1500);
    return () => {
      window.removeEventListener("devicemotion", onMotion);
      window.clearTimeout(timeout);
    };
  }, [enabled]);

  return { sensing: enabled ? sensing : null };
}
