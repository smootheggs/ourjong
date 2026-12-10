/**
 * A countdown that survives re-renders and a sleeping screen: it stores when it started and how
 * much had already run, never a ticking counter, so "remaining" is always worked out from a clock.
 */
export interface Countdown {
  readonly durationMs: number;
  /** When it last started running, or null while paused or stopped. */
  readonly startedAt: number | null;
  /** Time already used up before `startedAt`. */
  readonly usedMs: number;
}

export function newCountdown(durationMs: number): Countdown {
  return { durationMs: Math.max(1000, Math.round(durationMs)), startedAt: null, usedMs: 0 };
}

export function remainingMs(c: Countdown, now: number): number {
  const used = c.usedMs + (c.startedAt === null ? 0 : Math.max(0, now - c.startedAt));
  return Math.max(0, c.durationMs - used);
}

export const isRunning = (c: Countdown): boolean => c.startedAt !== null;
export const isFinished = (c: Countdown, now: number): boolean => remainingMs(c, now) === 0;

export function start(c: Countdown, now: number): Countdown {
  if (c.startedAt !== null || isFinished(c, now)) return c;
  return { ...c, startedAt: now };
}

export function pause(c: Countdown, now: number): Countdown {
  if (c.startedAt === null) return c;
  return { ...c, startedAt: null, usedMs: Math.min(c.durationMs, c.usedMs + Math.max(0, now - c.startedAt)) };
}

/** Back to full, running again if `run`. */
export function restart(c: Countdown, now: number, run = true): Countdown {
  return { durationMs: c.durationMs, usedMs: 0, startedAt: run ? now : null };
}

/** "1:05", rounding up so a timer never shows 0:00 while time is left. */
export function formatClock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
