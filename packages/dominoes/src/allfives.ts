import { dominoSet, fits, isDouble, otherEnd, pips } from "./dominoes.ts";
import type { Domino } from "./dominoes.ts";
import { shuffled } from "./random.ts";
import type { Rng } from "./random.ts";

/**
 * All Fives (Muggins), double-six: two to four players, seven tiles each (five with four
 * players). A double set down first is the spinner: once both its sides have a tile, its other two
 * sides open too, giving up to four ends. After every play, if the open ends add up to a multiple
 * of five, the player scores that total. A double at an end counts both halves.
 *
 * With no tile to play you draw until you can (passing only when the boneyard is empty). A hand
 * ends when someone plays their last tile — they score the others' pips, rounded to the nearest
 * five — or when no one can play, when the lowest hand scores the rest's pips less its own. First to
 * the target wins.
 */
export type Arm = "left" | "right" | "up" | "down";
export const ARMS: readonly Arm[] = ["left", "right", "up", "down"];

export interface Placed {
  readonly tile: Domino;
  /** The number facing outwards, along the arm. */
  readonly open: number;
}

export interface Line {
  readonly center: Domino | null;
  readonly spinner: boolean;
  readonly arms: Readonly<Record<Arm, readonly Placed[]>>;
}

export interface FivesHand {
  readonly hands: readonly (readonly Domino[])[];
  readonly boneyard: readonly Domino[];
  readonly line: Line;
  readonly turn: number;
  readonly passes: number;
  readonly scores: readonly number[];
  readonly over: null | { readonly winner: number; readonly points: number; readonly blocked: boolean };
  readonly last: { readonly seat: number; readonly tile: Domino; readonly arm: Arm | null; readonly scored: number } | null;
}

const emptyLine: Line = { center: null, spinner: false, arms: { left: [], right: [], up: [], down: [] } };

export function dealFives(players: number, scores: readonly number[], leader: number | null, rng: Rng): FivesHand {
  const set = shuffled(rng, dominoSet(6));
  const n = players === 4 ? 5 : 7;
  const hands = Array.from({ length: players }, (_, p) => set.slice(p * n, p * n + n));
  // The first hand is led by whoever holds the highest double (or the heaviest tile).
  let turn = leader ?? 0;
  if (leader === null) {
    let best = -1;
    hands.forEach((h, p) =>
      h.forEach((t) => {
        const w = isDouble(t) ? 100 + t.a : pips(t);
        if (w > best) {
          best = w;
          turn = p;
        }
      }),
    );
  }
  return { hands, boneyard: set.slice(players * n), line: emptyLine, turn, passes: 0, scores, over: null, last: null };
}

/** The open number on an arm, or null if that arm can't take a tile (yet). */
export function armEnd(line: Line, arm: Arm): number | null {
  const c = line.center;
  if (!c) return null;
  const placed = line.arms[arm];
  if (placed.length) return placed[placed.length - 1]!.open;
  if (arm === "left") return c.a;
  if (arm === "right") return c.b;
  // Up and down open only on a spinner whose left and right have been played.
  if (line.spinner && line.arms.left.length && line.arms.right.length) return c.a;
  return null;
}

/** The count of the open ends. */
export function endCount(line: Line): number {
  const c = line.center;
  if (!c) return 0;
  // A lone tile: both its ends.
  if (!line.arms.left.length && !line.arms.right.length) return pips(c);
  let total = 0;
  for (const arm of ARMS) {
    const placed = line.arms[arm];
    if (placed.length) {
      const t = placed[placed.length - 1]!.tile;
      total += isDouble(t) ? pips(t) : placed[placed.length - 1]!.open;
    } else if (arm === "left" || arm === "right") {
      // The centre still showing on one side: a double counts both halves there.
      total += line.spinner || isDouble(c) ? pips(c) : arm === "left" ? c.a : c.b;
    }
  }
  return total;
}

export interface FivesMove {
  readonly tile: Domino;
  /** Null for the first tile of the hand. */
  readonly arm: Arm | null;
}

export function fivesMoves(h: FivesHand, seat = h.turn): FivesMove[] {
  const hand = h.hands[seat]!;
  if (!h.line.center) return hand.map((tile) => ({ tile, arm: null }));
  const out: FivesMove[] = [];
  for (const tile of hand)
    for (const arm of ARMS) {
      const end = armEnd(h.line, arm);
      // A plain (non-spinner) centre only has two sides.
      if (end !== null && fits(tile, end)) out.push({ tile, arm });
    }
  // The same tile on left and right of a lone double is one choice.
  return out.filter(
    (m, i) =>
      !(
        h.line.center &&
        !h.line.arms.left.length &&
        !h.line.arms.right.length &&
        isDouble(h.line.center) &&
        m.arm === "right" &&
        out.some((o, j) => j < i && o.tile.id === m.tile.id && o.arm === "left")
      ),
  );
}

const handPips = (hand: readonly Domino[]) => hand.reduce((n, t) => n + pips(t), 0);
const round5 = (n: number) => Math.round(n / 5) * 5;

export function playFives(h: FivesHand, m: FivesMove): FivesHand {
  if (!fivesMoves(h).some((x) => x.tile.id === m.tile.id && x.arm === m.arm)) throw new Error("Can't play that");
  const hands = h.hands.map((hd, i) => (i === h.turn ? hd.filter((t) => t.id !== m.tile.id) : hd));
  let line: Line;
  if (!m.arm) line = { center: m.tile, spinner: isDouble(m.tile), arms: emptyLine.arms };
  else {
    const end = armEnd(h.line, m.arm)!;
    line = { ...h.line, arms: { ...h.line.arms, [m.arm]: [...h.line.arms[m.arm], { tile: m.tile, open: otherEnd(m.tile, end) }] } };
  }
  const count = endCount(line);
  const scored = count > 0 && count % 5 === 0 ? count : 0;
  const scores = h.scores.map((s, i) => (i === h.turn ? s + scored : s));
  let next: FivesHand = { ...h, hands, line, scores, passes: 0, last: { seat: h.turn, tile: m.tile, arm: m.arm, scored }, turn: (h.turn + 1) % h.hands.length };
  if (hands[h.turn]!.length === 0) {
    const others = hands.reduce((n, hd, i) => (i === h.turn ? n : n + handPips(hd)), 0);
    const points = round5(others);
    next = { ...next, turn: h.turn, scores: scores.map((s, i) => (i === h.turn ? s + points : s)), over: { winner: h.turn, points, blocked: false } };
  }
  return next;
}

/** Draws one tile for the player to move (they must draw until they can play). */
/** Drawing is only for a player with no tile that fits, while the boneyard lasts. */
export const canDrawFives = (h: FivesHand): boolean => h.boneyard.length > 0 && fivesMoves(h).length === 0;

export function drawFives(h: FivesHand): FivesHand {
  if (!h.boneyard.length) throw new Error("The boneyard is empty");
  if (fivesMoves(h).length) throw new Error("A tile can be played: play it instead of drawing");
  const tile = h.boneyard[0]!;
  return { ...h, boneyard: h.boneyard.slice(1), hands: h.hands.map((hd, i) => (i === h.turn ? [...hd, tile] : hd)) };
}

/** No play and nothing to draw: pass. When everyone has passed in a row, the hand is blocked. */
export function passFives(h: FivesHand): FivesHand {
  const passes = h.passes + 1;
  if (passes < h.hands.length) return { ...h, passes, turn: (h.turn + 1) % h.hands.length };
  const totals = h.hands.map(handPips);
  const low = Math.min(...totals);
  const winner = totals.indexOf(low);
  // A tie for the lowest hand scores nothing; otherwise the low hand scores the rest less its own.
  const tied = totals.filter((t) => t === low).length > 1;
  const points = tied ? 0 : Math.max(0, round5(totals.reduce((a, b) => a + b, 0) - low * 2));
  return { ...h, passes, scores: h.scores.map((s, i) => (i === winner ? s + points : s)), over: { winner, points, blocked: true } };
}

export type FivesLevel = 1 | 2 | 3;

/** The bot: the play that scores most, then the one that leaves the fewest easy fives, shedding heavy tiles. */
export function fivesBot(h: FivesHand, level: FivesLevel, rng: Rng): FivesMove | null {
  const moves = fivesMoves(h);
  if (!moves.length) return null;
  if (level === 1 && rng() < 0.4) return moves[Math.floor(rng() * moves.length)]!;
  let best = moves[0]!;
  let bestValue = -Infinity;
  for (const m of moves) {
    const after = playFives({ ...h, over: null }, m);
    let v = (after.last?.scored ?? 0) * 10 + pips(m.tile) * 0.5;
    if (level === 3) {
      // How much the next player could score straight back.
      let threat = 0;
      for (let a = 0; a <= 6; a++)
        for (const arm of ARMS) {
          const end = armEnd(after.line, arm);
          if (end === null) continue;
          const line = { ...after.line, arms: { ...after.line.arms, [arm]: [...after.line.arms[arm], { tile: { id: -1, a: end, b: a }, open: a }] } };
          const c = endCount(line);
          if (c % 5 === 0) threat = Math.max(threat, c);
        }
      v -= threat * 3;
    }
    if (v > bestValue) {
      bestValue = v;
      best = m;
    }
  }
  return best;
}
