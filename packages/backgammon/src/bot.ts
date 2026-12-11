import { BAR, OFF, allHome, contact, endTurn, indexOf, legalPlays, other, pipCount, pointNumber } from "./rules.ts";
import type { Play, Position, Side } from "./rules.ts";
import type { Rng } from "./random.ts";

/**
 * SlothLynx's backgammon bot. It scores positions by hand-written judgement — the race, blots and
 * the chance they are hit, points made (home board, the golden points, primes and anchors),
 * checkers on the bar — and turns that into a chance of winning for the doubling cube.
 *
 *  - Novice (1) judges loosely (with noise) and doubles late.
 *  - Intermediate (2) plays the best play by its judgement.
 *  - Expert (3) also looks at every roll the opponent could answer with, for its best plays.
 */
export type BackgammonLevel = 1 | 2 | 3;

/** The chance of hitting a blot `d` pips away with one roll, in 36ths (direct and combined shots). */
const SHOTS = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 1];

const mine = (pos: Position, i: number, side: Side) => Math.max(0, pos.points[i]! * (side === "w" ? 1 : -1));

/** Chance that the blot on index `i` (belonging to `side`) is hit next roll, roughly. */
function hitChance(pos: Position, i: number, side: Side): number {
  const opp = other(side);
  let miss = 1;
  // An opposing checker n pips behind the blot (in the opponent's direction of travel) can hit it.
  const blotFromOpp = pointNumber(i, opp);
  const shooters: number[] = [];
  if (pos.bar[opp] > 0) shooters.push(25);
  for (let j = 0; j < 24; j++) if (mine(pos, j, opp) > 0) shooters.push(pointNumber(j, opp));
  for (const from of shooters) {
    const d = from - blotFromOpp;
    if (d >= 1 && d < SHOTS.length) miss *= 1 - SHOTS[d]! / 36;
  }
  return 1 - miss;
}

/** The position from `side`'s point of view, in pips: above 0 favours `side`. */
export function evaluate(pos: Position, side: Side): number {
  const opp = other(side);
  const race = pipCount(pos, opp) - pipCount(pos, side);
  if (!contact(pos)) {
    // A pure race: pips, a little for checkers already off, and the side to roll is worth ~4 pips.
    const tempo = pos.turn === side ? 4 : -4;
    return race + tempo + (pos.off[side] - pos.off[opp]) * 1.5;
  }
  let score = race;
  for (const [who, s] of [
    [side, 1],
    [opp, -1],
  ] as const) {
    let homePoints = 0;
    let run = 0;
    let bestRun = 0;
    let anchors = 0;
    let part = 0;
    for (let n = 1; n <= 24; n++) {
      const i = indexOf(n, who);
      const count = mine(pos, i, who);
      if (count >= 2) {
        run++;
        bestRun = Math.max(bestRun, run);
        if (n <= 6) homePoints++;
        if (n >= 4 && n <= 7) part += 4;
        if (n >= 19) anchors++;
        if (count > 3) part -= (count - 3) * 1.5;
      } else run = 0;
      // A blot costs its pips back to the start times the chance it is hit, plus tempo.
      if (count === 1) part -= hitChance(pos, i, who) * (25 - n + 12);
    }
    part += homePoints * 6 + bestRun * bestRun * 2.5 + Math.min(anchors, 1) * 10;
    // The other side on the bar, facing this side's home board.
    part += pos.bar[other(who)] * (8 + homePoints * 4);
    score += s * part;
  }
  return score;
}

/** The chance `side` wins from here, from the score (a logistic fit by eye). */
export function winChance(pos: Position, side: Side): number {
  const scale = contact(pos) ? 34 : Math.max(6, Math.sqrt(pipCount(pos, side) + pipCount(pos, other(side))) * 1.25);
  return 1 / (1 + Math.exp(-evaluate(pos, side) / scale));
}

/** Every roll (the 21 distinct ones) with its weight in 36ths. */
const ROLLS: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) out.push([a, b, a === b ? 1 : 2]);
  return out;
})();

/** How good a play is for the mover: its position judged, or (deep) the opponent's best answer averaged over their rolls. */
function scorePlay(play: Play, side: Side, deep: boolean): number {
  if (!deep) return evaluate(endTurn(play.result), side);
  const after = endTurn(play.result);
  let total = 0;
  for (const [a, b, w] of ROLLS) {
    const replies = legalPlays(after, [a, b]);
    let worst = Infinity;
    if (replies.length === 0) worst = evaluate(endTurn(after), side);
    for (const r of replies) worst = Math.min(worst, evaluate(endTurn(r.result), side));
    total += worst * w;
  }
  return total / 36;
}

/** The bot's play for a roll (null when there is no legal move). */
export function botPlay(pos: Position, dice: readonly [number, number], level: BackgammonLevel, rng: Rng): Play | null {
  const plays = legalPlays(pos, dice);
  if (plays.length === 0 || plays[0]!.steps.length === 0) return null;
  const side = pos.turn;
  const noise = level === 1 ? 18 : level === 2 ? 2 : 0;
  const gauss = () => (rng() + rng() + rng() - 1.5) * 2 * noise;
  let ranked = plays.map((play) => ({ play, score: scorePlay(play, side, false) + gauss() })).sort((a, b) => b.score - a.score);
  if (level === 3 && ranked.length > 1) {
    ranked = ranked
      .slice(0, 5)
      .map((r) => ({ play: r.play, score: scorePlay(r.play, side, true) }))
      .sort((a, b) => b.score - a.score);
  }
  return ranked[0]!.play;
}

/** Would the bot (to roll, owning or sharing the cube) double now? */
export function botDoubles(pos: Position, level: BackgammonLevel): boolean {
  const p = winChance(pos, pos.turn);
  return level === 1 ? p > 0.8 : p > 0.7 && p < 0.92;
}

/** Would the bot (the side not to move) take a double? */
export function botTakes(pos: Position, level: BackgammonLevel): boolean {
  const p = winChance(pos, other(pos.turn));
  return level === 1 ? p > 0.18 : p > 0.24;
}

/** The coach: the best play for the roll and a plain reason. */
export function coach(pos: Position, dice: readonly [number, number]): { play: Play; reason: string } | null {
  const play = botPlay(pos, dice, 3, () => 0.5);
  if (!play) return null;
  return { play, reason: explain(pos, play) };
}

export function explain(pos: Position, play: Play): string {
  const side = pos.turn;
  const steps = play.steps;
  if (steps.some((s) => s.hit)) return "hit: their checker goes to the bar and starts again";
  if (steps.some((s) => s.to === OFF)) return "bear off as many as you can";
  if (steps.some((s) => s.from === BAR)) return "come in from the bar";
  // A new point made: two checkers now where there were fewer.
  for (const s of steps) {
    if (s.to === OFF) continue;
    const before = mine(pos, s.to, side);
    const after = mine(play.result, s.to, side);
    if (before < 2 && after >= 2) {
      const n = pointNumber(s.to, side);
      return n <= 7 ? `make your ${n}-point: a wall they must jump` : `make the ${n}-point, a safe landing spot`;
    }
  }
  if (steps.some((s) => s.from !== BAR && pointNumber(s.from, side) >= 19 && pointNumber(s.to === OFF ? 0 : s.to, side) < 19)) return "run a back checker out towards home";
  let blots = 0;
  for (let i = 0; i < 24; i++) if (mine(play.result, i, side) === 1) blots++;
  if (blots === 0) return "safe: it leaves no blots to hit";
  if (allHome(play.result, side)) return "every checker home: ready to bear off";
  return "the steadiest play for this roll";
}
