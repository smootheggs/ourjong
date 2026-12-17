import type { Rng } from "./random.ts";

/**
 * Yacht, the dice game Yahtzee grew from: five dice, up to three rolls a turn (keep any dice
 * between rolls), then score in one of twelve boxes, each used once. Twelve turns.
 *
 * Ones to Sixes score that face's total; Full House, a set of three and a pair, scores the dice;
 * Four of a Kind scores the four; Little Straight (1-2-3-4-5) and Big Straight (2-3-4-5-6) score
 * 30; Choice scores the dice; a Yacht (five alike) scores 50. There is no upper-section bonus in
 * Yacht.
 */
export type Category = "ones" | "twos" | "threes" | "fours" | "fives" | "sixes" | "fullHouse" | "fourKind" | "littleStraight" | "bigStraight" | "choice" | "yacht";

export const CATEGORIES: readonly { id: Category; label: string; hint: string }[] = [
  { id: "ones", label: "Ones", hint: "1s" },
  { id: "twos", label: "Twos", hint: "2s" },
  { id: "threes", label: "Threes", hint: "3s" },
  { id: "fours", label: "Fours", hint: "4s" },
  { id: "fives", label: "Fives", hint: "5s" },
  { id: "sixes", label: "Sixes", hint: "6s" },
  { id: "fullHouse", label: "Full House", hint: "3 + 2, all dice" },
  { id: "fourKind", label: "Four of a Kind", hint: "the four dice" },
  { id: "littleStraight", label: "Little Straight", hint: "1–5: 30" },
  { id: "bigStraight", label: "Big Straight", hint: "2–6: 30" },
  { id: "choice", label: "Choice", hint: "all dice" },
  { id: "yacht", label: "Yacht", hint: "five alike: 50" },
];

export function score(dice: readonly number[], cat: Category): number {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) counts[d]!++;
  const sum = dice.reduce((a, b) => a + b, 0);
  const face = ["ones", "twos", "threes", "fours", "fives", "sixes"].indexOf(cat) + 1;
  if (face > 0) return counts[face]! * face;
  const sorted = dice
    .slice()
    .sort((a, b) => a - b)
    .join("");
  switch (cat) {
    case "fullHouse": {
      const c = counts.filter((n) => n > 0).sort();
      return c.length === 2 && c[0] === 2 && c[1] === 3 ? sum : 0;
    }
    case "fourKind": {
      const f = counts.findIndex((n) => n >= 4);
      return f > 0 ? f * 4 : 0;
    }
    case "littleStraight":
      return sorted === "12345" ? 30 : 0;
    case "bigStraight":
      return sorted === "23456" ? 30 : 0;
    case "choice":
      return sum;
    case "yacht":
      return counts.some((n) => n === 5) ? 50 : 0;
    default:
      return 0;
  }
}

export interface YachtPlayer {
  readonly name: string;
  readonly bot: boolean;
  readonly card: Partial<Record<Category, number>>;
}

export interface YachtGame {
  readonly players: readonly YachtPlayer[];
  readonly turn: number;
  readonly dice: readonly number[];
  readonly held: readonly boolean[];
  /** Rolls used this turn (0 before the first). */
  readonly rolls: number;
  readonly over: boolean;
}

export const total = (p: YachtPlayer) => Object.values(p.card).reduce((a, b) => a + (b ?? 0), 0);
const die = (rng: Rng) => 1 + Math.floor(rng() * 6);

export function newYacht(players: readonly { name: string; bot: boolean }[]): YachtGame {
  return { players: players.map((p) => ({ ...p, card: {} })), turn: 0, dice: [1, 1, 1, 1, 1], held: [false, false, false, false, false], rolls: 0, over: false };
}

/** Rolls every die not held (all of them on the first roll). */
export function roll(g: YachtGame, rng: Rng): YachtGame {
  if (g.over || g.rolls >= 3) return g;
  const dice = g.dice.map((d, i) => (g.rolls > 0 && g.held[i] ? d : die(rng)));
  return { ...g, dice, rolls: g.rolls + 1 };
}

export function toggleHold(g: YachtGame, i: number): YachtGame {
  if (g.rolls === 0 || g.rolls >= 3) return g;
  return { ...g, held: g.held.map((h, k) => (k === i ? !h : h)) };
}

export function scoreIn(g: YachtGame, cat: Category): YachtGame {
  const p = g.players[g.turn]!;
  if (g.rolls === 0 || p.card[cat] !== undefined) throw new Error("Can't score there");
  const players = g.players.map((x, i) => (i === g.turn ? { ...x, card: { ...x.card, [cat]: score(g.dice, cat) } } : x));
  const over = players.every((x) => Object.keys(x.card).length === CATEGORIES.length);
  return { ...g, players, turn: (g.turn + 1) % players.length, dice: g.dice, held: [false, false, false, false, false], rolls: 0, over };
}

export const openCategories = (p: YachtPlayer) => CATEGORIES.map((c) => c.id).filter((c) => p.card[c] === undefined);

/* ---------- The bot ---------- */

/** What a box is usually worth, so the bot doesn't spend a good box on a poor score. */
const PAR: Record<Category, number> = { ones: 2, twos: 5, threes: 8, fours: 11, fives: 14, sixes: 17, fullHouse: 18, fourKind: 14, littleStraight: 14, bigStraight: 14, choice: 22, yacht: 12 };

/** The best box for these dice: score minus what the box is usually worth. */
export function bestBox(dice: readonly number[], open: readonly Category[]): { cat: Category; value: number } {
  let best = { cat: open[0]!, value: -Infinity };
  for (const c of open) {
    const v = score(dice, c) - PAR[c] * 0.6;
    if (v > best.value) best = { cat: c, value: v };
  }
  return best;
}

/** Which dice to keep: tries every choice by simulation and keeps the one with the best outcome. */
export function chooseHolds(dice: readonly number[], rollsLeft: number, open: readonly Category[], rng: Rng, trials = 60): boolean[] {
  let best: { held: boolean[]; value: number } = { held: [false, false, false, false, false], value: -Infinity };
  for (let mask = 0; mask < 32; mask++) {
    const held = [0, 1, 2, 3, 4].map((i) => ((mask >> i) & 1) === 1);
    let sum = 0;
    for (let t = 0; t < trials; t++) {
      let d = dice.map((v, i) => (held[i] ? v : die(rng)));
      // A second roll left: keep the most common face and roll the rest once more.
      if (rollsLeft > 1) {
        const counts = [0, 0, 0, 0, 0, 0, 0];
        for (const v of d) counts[v]!++;
        const face = counts.indexOf(Math.max(...counts));
        d = d.map((v) => (v === face ? v : die(rng)));
      }
      sum += bestBox(d, open).value;
    }
    const value = sum / trials;
    if (value > best.value) best = { held, value };
  }
  return best.held;
}

/** One whole bot turn: roll, hold, roll, hold, roll (stopping early if it's already happy), and score. */
export function botTurn(g: YachtGame, rng: Rng): { steps: YachtGame[]; final: YachtGame } {
  const steps: YachtGame[] = [];
  let x = roll(g, rng);
  steps.push(x);
  const open = openCategories(x.players[x.turn]!);
  while (x.rolls < 3) {
    const now = bestBox(x.dice, open);
    if (now.value >= 20 || score(x.dice, "yacht") === 50) break;
    const held = chooseHolds(x.dice, 3 - x.rolls, open, rng);
    if (held.every(Boolean)) break;
    x = roll({ ...x, held }, rng);
    steps.push(x);
  }
  const final = scoreIn(x, bestBox(x.dice, open).cat);
  return { steps, final };
}
