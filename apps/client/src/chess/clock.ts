/**
 * A chess clock: each side's time, with an increment added after every move (Fischer). Times
 * are kept as "ms left at `since`" for the side that's running, so the clock is exact however
 * often the screen redraws.
 */
export type ClockSide = "w" | "b";

export interface ChessClock {
  readonly incrementMs: number;
  readonly left: Readonly<Record<ClockSide, number>>;
  readonly running: ClockSide | null;
  readonly since: number;
}

export function newClock(minutes: number, incrementSeconds: number): ChessClock {
  const ms = Math.round(minutes * 60_000);
  return { incrementMs: incrementSeconds * 1000, left: { w: ms, b: ms }, running: null, since: 0 };
}

export function remaining(clock: ChessClock, side: ClockSide, now: number): number {
  const left = clock.left[side];
  return clock.running === side ? Math.max(0, left - (now - clock.since)) : left;
}

/** `side` finished a move: their time stops (plus the increment) and the other side's starts. */
export function press(clock: ChessClock, side: ClockSide, now: number): ChessClock {
  const other: ClockSide = side === "w" ? "b" : "w";
  const used = clock.running === side ? Math.max(0, clock.left[side] - (now - clock.since)) + clock.incrementMs : clock.left[side];
  return { ...clock, left: { ...clock.left, [side]: used }, running: other, since: now };
}

/** Stops both clocks (game over, a menu open, the app in the background). */
export function stop(clock: ChessClock, now: number): ChessClock {
  if (clock.running === null) return clock;
  return { ...clock, left: { ...clock.left, [clock.running]: remaining(clock, clock.running, now) }, running: null };
}

/** Starts `side`'s clock again after a stop. */
export function resume(clock: ChessClock, side: ClockSide, now: number): ChessClock {
  return { ...clock, running: side, since: now };
}

/** "9:48", or "0:07.3" in the last ten seconds. */
export function formatClock(ms: number): string {
  if (ms < 10_000) return `0:${String(Math.floor(ms / 1000)).padStart(2, "0")}.${Math.floor((ms % 1000) / 100)}`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const CLOCK_CHOICES = [
  { id: "none", label: "No clock", minutes: 0, increment: 0 },
  { id: "5+0", label: "5 min", minutes: 5, increment: 0 },
  { id: "10+5", label: "10 + 5", minutes: 10, increment: 5 },
  { id: "15+10", label: "15 + 10", minutes: 15, increment: 10 },
] as const;
export type ClockChoice = (typeof CLOCK_CHOICES)[number]["id"];
