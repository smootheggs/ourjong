import type { Rng } from "./random.ts";
import { randomInt } from "./random.ts";

/** The dice in the tray, by number of sides (6 for an ordinary die). */
export type DiceSet = readonly number[];

export const DIE_SIDES = [4, 6, 8, 10, 12, 20] as const;
export const MAX_DICE = 6;

export interface DiceRoll {
  readonly faces: readonly number[];
  readonly total: number;
  /** Two or more dice and every face the same. */
  readonly doubles: boolean;
}

export function rollDice(dice: DiceSet, rng: Rng): DiceRoll {
  const faces = dice.map((sides) => 1 + randomInt(rng, sides));
  return {
    faces,
    total: faces.reduce((a, b) => a + b, 0),
    doubles: faces.length > 1 && faces.every((f) => f === faces[0]),
  };
}

export function addDie(dice: DiceSet, sides: number): DiceSet {
  if (dice.length >= MAX_DICE || !(DIE_SIDES as readonly number[]).includes(sides)) return dice;
  return [...dice, sides];
}

export function removeDie(dice: DiceSet, index: number): DiceSet {
  if (dice.length <= 1) return dice;
  return dice.filter((_, i) => i !== index);
}

/** Changes one die to another kind (a d6 to a d20, say). */
export function setDie(dice: DiceSet, index: number, sides: number): DiceSet {
  if (index < 0 || index >= dice.length || !(DIE_SIDES as readonly number[]).includes(sides)) return dice;
  return dice.map((s, i) => (i === index ? sides : s));
}

/** The next kind of die after this one, round the list: d4 → d6 → … → d20 → d4. */
export function nextSides(sides: number): number {
  const i = (DIE_SIDES as readonly number[]).indexOf(sides);
  return DIE_SIDES[(i + 1) % DIE_SIDES.length]!;
}

/** A dice set read back from storage: known kinds only, one to six of them, else the fallback. */
export function parseDice(raw: unknown, fallback: DiceSet): DiceSet {
  if (!Array.isArray(raw)) return fallback;
  const dice = raw.filter((s): s is number => (DIE_SIDES as readonly number[]).includes(s as number)).slice(0, MAX_DICE);
  return dice.length > 0 ? dice : fallback;
}

/** "2 × d6 + d20" */
export function describeDice(dice: DiceSet): string {
  const counts = new Map<number, number>();
  for (const s of dice) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts.entries()].map(([s, n]) => (n > 1 ? `${n} × d${s}` : `d${s}`)).join(" + ");
}
