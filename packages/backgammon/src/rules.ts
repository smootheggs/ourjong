/**
 * Backgammon rules: the position, legal plays for a roll, hitting, the bar, bearing off, and how
 * a game is won (single, gammon, backgammon). Positions are plain data and never change in place.
 *
 * The 24 points are indexed 0–23 as white numbers them (index 0 is white's 1-point). White's
 * checkers count positive and move down the board (23 → 0, then off); black's count negative and
 * move up (0 → 23, then off). Each side calls its own points 1–24 from its own home board.
 */

export type Side = "w" | "b";

export interface Position {
  /** Checkers on each point: + white, − black. */
  readonly points: readonly number[];
  readonly bar: { readonly w: number; readonly b: number };
  readonly off: { readonly w: number; readonly b: number };
  readonly turn: Side;
}

/** One checker moved by one die. `from` −1 is the bar; `to` 24 means borne off. */
export interface Step {
  readonly from: number;
  readonly to: number;
  readonly die: number;
  readonly hit: boolean;
}

export const BAR = -1;
export const OFF = 24;
export const CHECKERS = 15;
export const other = (s: Side): Side => (s === "w" ? "b" : "w");
const sign = (s: Side) => (s === "w" ? 1 : -1);
/** The point's number as `side` counts it (1–24, its own 1-point deepest in its home board). */
export const pointNumber = (index: number, side: Side) => (side === "w" ? index + 1 : 24 - index);
/** The index of `side`'s point number `n`. */
export const indexOf = (n: number, side: Side) => (side === "w" ? n - 1 : 24 - n);

export function startPosition(turn: Side = "w"): Position {
  const points = new Array<number>(24).fill(0);
  // Each side: two on its 24-point, five on its 13, three on its 8, five on its 6.
  for (const [n, count] of [
    [24, 2],
    [13, 5],
    [8, 3],
    [6, 5],
  ] as const) {
    points[indexOf(n, "w")] = count;
    points[indexOf(n, "b")] = -count;
  }
  return { points, bar: { w: 0, b: 0 }, off: { w: 0, b: 0 }, turn };
}

/** How many of `side`'s checkers stand on a point. */
const mine = (pos: Position, index: number, side: Side) => Math.max(0, pos.points[index]! * sign(side));
const theirs = (pos: Position, index: number, side: Side) => Math.max(0, -pos.points[index]! * sign(side));

/** All of `side`'s checkers are in its home board (its points 1–6), none on the bar. */
export function allHome(pos: Position, side: Side): boolean {
  if (pos.bar[side] > 0) return false;
  for (let i = 0; i < 24; i++) if (mine(pos, i, side) > 0 && pointNumber(i, side) > 6) return false;
  return true;
}

/** The pips `side` still has to travel to bear everything off. */
export function pipCount(pos: Position, side: Side): number {
  let pips = pos.bar[side] * 25;
  for (let i = 0; i < 24; i++) pips += mine(pos, i, side) * pointNumber(i, side);
  return pips;
}

/** Every single step the side to move could make with one die (ignoring the use-all-dice rule). */
export function stepsFor(pos: Position, die: number): Step[] {
  const side = pos.turn;
  const out: Step[] = [];
  const land = (from: number, to: number) => {
    const blockers = theirs(pos, to, side);
    if (blockers >= 2) return;
    out.push({ from, to, die, hit: blockers === 1 });
  };
  if (pos.bar[side] > 0) {
    land(BAR, indexOf(25 - die, side));
    return out;
  }
  const home = allHome(pos, side);
  for (let i = 0; i < 24; i++) {
    if (mine(pos, i, side) === 0) continue;
    const n = pointNumber(i, side);
    const target = n - die;
    if (target >= 1) land(i, indexOf(target, side));
    else if (home) {
      // Bearing off: exactly, or with a bigger die from the highest point still occupied.
      let higher = false;
      for (let m = n + 1; m <= 6; m++) if (mine(pos, indexOf(m, side), side) > 0) higher = true;
      if (target === 0 || !higher) out.push({ from: i, to: OFF, die, hit: false });
    }
  }
  return out;
}

export function applyStep(pos: Position, step: Step): Position {
  const side = pos.turn;
  const s = sign(side);
  const points = pos.points.slice();
  const bar = { ...pos.bar };
  const off = { ...pos.off };
  if (step.from === BAR) bar[side]--;
  else points[step.from] = points[step.from]! - s;
  if (step.to === OFF) off[side]++;
  else {
    if (step.hit) {
      points[step.to] = 0;
      bar[other(side)]++;
    }
    points[step.to] = points[step.to]! + s;
  }
  return { points, bar, off, turn: side };
}

/** The position with the turn passed to the other side. */
export const endTurn = (pos: Position): Position => ({ ...pos, turn: other(pos.turn) });

export const positionKey = (pos: Position) => `${pos.points.join(",")}|${pos.bar.w},${pos.bar.b}|${pos.off.w},${pos.off.b}|${pos.turn}`;

export interface Play {
  readonly steps: readonly Step[];
  /** The position after the play, still with the mover to move (call `endTurn`). */
  readonly result: Position;
}

/**
 * Every legal play for a roll, one per distinct resulting position. The rules: use both dice (all
 * four for doubles) if any play can; if only one die can be used, use the larger if possible.
 */
export function legalPlays(pos: Position, dice: readonly [number, number]): Play[] {
  const [a, b] = dice;
  const orders: number[][] =
    a === b
      ? [[a, a, a, a]]
      : [
          [a, b],
          [b, a],
        ];
  const found = new Map<string, Play>();
  let most = 0;
  const walk = (p: Position, left: readonly number[], steps: Step[]) => {
    const next = left.length > 0 ? stepsFor(p, left[0]!) : [];
    if (next.length === 0) {
      if (steps.length < most) return;
      if (steps.length > most) {
        most = steps.length;
        found.clear();
      }
      const key = positionKey(p);
      if (!found.has(key)) found.set(key, { steps: steps.slice(), result: p });
      return;
    }
    for (const step of next) walk(applyStep(p, step), left.slice(1), [...steps, step]);
  };
  for (const order of orders) walk(pos, order, []);
  let plays = [...found.values()];
  // Only one die playable: the larger one if it can be.
  if (most === 1 && a !== b) {
    const high = Math.max(a, b);
    if (plays.some((p) => p.steps[0]!.die === high)) plays = plays.filter((p) => p.steps[0]!.die === high);
  }
  return plays;
}

export type WinKind = "single" | "gammon" | "backgammon";

/** Who has won and how, or null while the game goes on. */
export function winner(pos: Position): { side: Side; kind: WinKind; multiplier: 1 | 2 | 3 } | null {
  for (const side of ["w", "b"] as const) {
    if (pos.off[side] < CHECKERS) continue;
    const loser = other(side);
    if (pos.off[loser] > 0) return { side, kind: "single", multiplier: 1 };
    // A backgammon: the loser still has a checker on the bar or in the winner's home board.
    let deep = pos.bar[loser] > 0;
    for (let i = 0; i < 24; i++) if (Math.max(0, pos.points[i]! * sign(loser)) > 0 && pointNumber(i, side) <= 6) deep = true;
    return deep ? { side, kind: "backgammon", multiplier: 3 } : { side, kind: "gammon", multiplier: 2 };
  }
  return null;
}

/** Contact: can any checker still meet an opposing one? (If not, it is a pure race.) */
export function contact(pos: Position): boolean {
  if (pos.bar.w || pos.bar.b) return true;
  // White's rearmost checker against black's rearmost, in white's index terms.
  let whiteBack = -1;
  let blackBack = 24;
  for (let i = 0; i < 24; i++) {
    if (pos.points[i]! > 0) whiteBack = Math.max(whiteBack, i);
    if (pos.points[i]! < 0) blackBack = Math.min(blackBack, i);
  }
  return whiteBack > blackBack;
}

/** "24/18 13/11*", "bar/22", "6/off": points numbered from the mover's side; "*" marks a hit. */
export function playText(steps: readonly Step[], side: Side): string {
  if (steps.length === 0) return "no move";
  const name = (i: number) => (i === BAR ? "bar" : i === OFF ? "off" : String(pointNumber(i, side)));
  return steps.map((s) => `${name(s.from)}/${name(s.to)}${s.hit ? "*" : ""}`).join(" ");
}

/** Two dice from a random source. */
export const roll = (rng: () => number): [number, number] => [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];

/** The most dice that can still be played from here with these dice (any order). */
export function maxSteps(pos: Position, dice: readonly number[]): number {
  if (dice.length === 0) return 0;
  let best = 0;
  for (const d of new Set(dice)) {
    const rest = dice.slice();
    rest.splice(rest.indexOf(d), 1);
    for (const s of stepsFor(pos, d)) {
      best = Math.max(best, 1 + maxSteps(applyStep(pos, s), rest));
      if (best === dice.length) return best;
    }
  }
  return best;
}

/** The dice of a roll as moves to play: two, or four of a double. */
export const diceList = (dice: readonly [number, number]): number[] => (dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [dice[0], dice[1]]);

/**
 * The steps a player may take next, having already taken `used` this turn: each one must still
 * allow a legal play in full (as many dice as can be used, the larger die if only one can).
 */
export function nextSteps(start: Position, dice: readonly [number, number], used: readonly Step[]): Step[] {
  const all = diceList(dice);
  const total = maxSteps(start, all);
  if (used.length >= total) return [];
  let pos = start;
  const left = all.slice();
  for (const s of used) {
    pos = applyStep(pos, s);
    left.splice(left.indexOf(s.die), 1);
  }
  const out: Step[] = [];
  for (const d of new Set(left)) {
    const rest = left.slice();
    rest.splice(rest.indexOf(d), 1);
    for (const s of stepsFor(pos, d)) if (used.length + 1 + maxSteps(applyStep(pos, s), rest) === total) out.push(s);
  }
  // Only one die can be played: it must be the larger, if the larger can be.
  if (total === 1 && dice[0] !== dice[1]) {
    const high = Math.max(dice[0], dice[1]);
    if (out.some((s) => s.die === high)) return out.filter((s) => s.die === high);
  }
  return out;
}
