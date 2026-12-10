import { COLOURS, MAX_VALUE, isJoker } from "./tiles.ts";
import type { Colour, NumberTile, Tile } from "./tiles.ts";

/**
 * Reading one set on the table.
 *
 * A set is a run (three or more of one colour in a row, 1 to 13, no wrapping) or a group (three or
 * four of one number, each a different colour). Jokers stand in for any tile. A set is read as a
 * collection, not a sequence: the player chooses which set a tile goes in, and the game lays the
 * set out in order (`ordered`), jokers in the gaps they fill.
 */

export const MIN_SET = 3;
export const MAX_GROUP = 4;

export type SetReading =
  | {
      readonly ok: true;
      readonly kind: "run";
      readonly colour: Colour;
      /** The value of the first tile, a joker there included. */
      readonly start: number;
      readonly points: number;
      readonly ordered: readonly Tile[];
    }
  | {
      readonly ok: true;
      readonly kind: "group";
      readonly value: number;
      readonly points: number;
      readonly ordered: readonly Tile[];
    }
  | { readonly ok: false; readonly reason: string };

type Valid = Extract<SetReading, { ok: true }>;

function readRun(numbers: readonly NumberTile[], jokers: readonly Tile[]): Valid | string {
  const colour = numbers[0]!.colour;
  if (numbers.some((t) => t.colour !== colour)) return "A run is all one colour";
  const values = numbers.map((t) => t.value).sort((a, b) => a - b);
  if (new Set(values).size !== values.length) return "A run can't repeat a number";
  const min = values[0]!;
  const max = values[values.length - 1]!;
  const gaps = max - min + 1 - values.length;
  if (gaps > jokers.length) return "There's a gap in this run";
  const length = values.length + jokers.length;
  if (length > MAX_VALUE) return `A run can't go past ${MAX_VALUE}`;
  // Spare jokers extend the run: upward first (they're worth more), then downward.
  const extra = jokers.length - gaps;
  const up = Math.min(extra, MAX_VALUE - max);
  const start = min - (extra - up);
  const ordered: Tile[] = [];
  const spare = jokers.slice();
  for (let value = start; value < start + length; value++) {
    const tile = numbers.find((t) => t.value === value);
    ordered.push(tile ?? spare.shift()!);
  }
  const points = (length * (2 * start + length - 1)) / 2;
  return { ok: true, kind: "run", colour, start, points, ordered };
}

function readGroup(numbers: readonly NumberTile[], jokers: readonly Tile[]): Valid | string {
  const value = numbers[0]!.value;
  if (numbers.some((t) => t.value !== value)) return "A group is all one number";
  if (new Set(numbers.map((t) => t.colour)).size !== numbers.length) return "A group needs a different colour each";
  const size = numbers.length + jokers.length;
  if (size > MAX_GROUP) return `A group has at most ${MAX_GROUP} tiles`;
  const ordered = [...numbers.slice().sort((a, b) => COLOURS.indexOf(a.colour) - COLOURS.indexOf(b.colour)), ...jokers];
  return { ok: true, kind: "group", value, points: value * size, ordered };
}

/** Is this a run or a group, and what is it worth? */
export function readSet(tiles: readonly Tile[]): SetReading {
  if (tiles.length < MIN_SET) {
    return { ok: false, reason: tiles.length === MIN_SET - 1 ? "Not a set yet: add a third tile" : "Not a set yet: three tiles at least" };
  }
  const numbers = tiles.filter((t): t is NumberTile => !isJoker(t));
  const jokers = tiles.filter(isJoker);
  if (numbers.length === 0) return { ok: false, reason: "A set needs at least one numbered tile" };
  const run = readRun(numbers, jokers);
  const group = readGroup(numbers, jokers);
  if (typeof run !== "string" && typeof group !== "string") return run.points >= group.points ? run : group;
  if (typeof run !== "string") return run;
  if (typeof group !== "string") return group;
  // Neither: say what the tiles look like they were meant to be.
  const sameColour = numbers.every((t) => t.colour === numbers[0]!.colour);
  const sameValue = numbers.every((t) => t.value === numbers[0]!.value);
  if (sameColour && !sameValue) return { ok: false, reason: run };
  if (sameValue && !sameColour) return { ok: false, reason: group };
  if (sameColour && sameValue) return { ok: false, reason: run };
  return { ok: false, reason: "Mixed colours and numbers: not a run or a group" };
}

/** True when the tiles make a valid set. */
export const isValidSet = (tiles: readonly Tile[]): boolean => readSet(tiles).ok;

/** The set's tiles in display order: a run low to high, a group by colour. Invalid sets keep their order. */
export function orderSet(tiles: readonly Tile[]): Tile[] {
  const reading = readSet(tiles);
  return reading.ok ? reading.ordered.slice() : tiles.slice();
}

/** What a set counts toward the first meld (0 when it isn't valid). */
export const setPoints = (tiles: readonly Tile[]): number => {
  const reading = readSet(tiles);
  return reading.ok ? reading.points : 0;
};
