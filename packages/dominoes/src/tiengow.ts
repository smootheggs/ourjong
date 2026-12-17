import { label } from "./dominoes.ts";
import type { Domino } from "./dominoes.ts";
import { shuffled } from "./random.ts";
import type { Rng } from "./random.ts";

/**
 * Tien Gow (天九), the Chinese dominoes trick game: four players, 32 tiles, eight each.
 *
 * The tiles split into two suits. Civil, high to low, each tile twice: 6-6 Heaven, 1-1 Earth,
 * 4-4 Man, 1-3 Goose, 5-5 Plum, 3-3 Long, 2-2 Bench, 5-6 Axe, 4-6 Red ten, 1-6 Long leg, 1-5
 * Red mallet. Military, once each: the nines 6-3 and 5-4, the eights 6-2 and 5-3, the sevens 5-2
 * and 4-3, the six 4-2, the fives 4-1 and 3-2, and the three 2-1. Tiles of the same military rank
 * are equal; the one played first wins.
 *
 * The leader plays a single, a pair, a triplet or a quartet; the others play the same number of
 * tiles in turn, either beating the best so far with a higher play of the same kind, face up, or
 * discarding the same number face down. The trick's winner leads next and keeps it, counted as the
 * number of tiles each played. The winner of the last trick deals next as banker.
 *
 * Pairs: two identical civil tiles; two military tiles of one rank (nines, eights, sevens, fives);
 * the mixed pairs Heaven with a nine, Earth with an eight, Man with a seven, Goose with a five; and
 * the Supreme pair, 4-2 with 2-1, which no one can beat. A triplet is a civil pair of Heaven, Earth,
 * Man or Goose with a matching military tile; a quartet adds the second military tile.
 *
 * Scoring: four tricks break even. A player scores one point for each trick above four and loses
 * one for each below, or loses five with no trick at all; the banker's result counts double.
 */
export type Suit = "civil" | "military";

export interface Tile extends Domino {
  readonly suit: Suit;
  /** Higher beats lower. Civil 11..1, military 6..1 (nines 6, eights 5, sevens 4, six 3, fives 2, three 1). */
  readonly rank: number;
  readonly name: string;
}

const CIVIL: readonly [number, number, string][] = [
  [6, 6, "Heaven"],
  [1, 1, "Earth"],
  [4, 4, "Man"],
  [1, 3, "Goose"],
  [5, 5, "Plum"],
  [3, 3, "Long"],
  [2, 2, "Bench"],
  [5, 6, "Axe"],
  [4, 6, "Red ten"],
  [1, 6, "Long leg"],
  [1, 5, "Red mallet"],
];
const MILITARY: readonly [number, number, number, string][] = [
  [6, 3, 6, "Nine"],
  [5, 4, 6, "Nine"],
  [6, 2, 5, "Eight"],
  [5, 3, 5, "Eight"],
  [5, 2, 4, "Seven"],
  [4, 3, 4, "Seven"],
  [4, 2, 3, "Six"],
  [4, 1, 2, "Five"],
  [3, 2, 2, "Five"],
  [2, 1, 1, "Three"],
];

export function tienGowSet(): Tile[] {
  const out: Tile[] = [];
  let id = 0;
  CIVIL.forEach(([a, b, name], i) => {
    for (let k = 0; k < 2; k++) out.push({ id: id++, a: Math.min(a, b), b: Math.max(a, b), suit: "civil", rank: CIVIL.length - i, name });
  });
  for (const [a, b, rank, name] of MILITARY) out.push({ id: id++, a: Math.min(a, b), b: Math.max(a, b), suit: "military", rank, name });
  return out;
}

/** What a play is, and how strong: plays only compare when their kinds match. */
export interface Combo {
  readonly kind: "single-civil" | "single-military" | "pair-civil" | "pair-military" | "pair-mixed" | "supreme" | "triplet" | "quartet";
  readonly strength: number;
  readonly name: string;
}

const civilRank = (name: string) => CIVIL.length - CIVIL.findIndex((c) => c[2] === name);
/** The four civil tiles that pair with a military rank: Heaven–nine, Earth–eight, Man–seven, Goose–five. */
const MIXED: readonly [string, number, string][] = [
  ["Heaven", 6, "Heaven nine"],
  ["Earth", 5, "Earth eight"],
  ["Man", 4, "Man seven"],
  ["Goose", 2, "Goose five"],
];

export function combo(tiles: readonly Tile[]): Combo | null {
  const n = tiles.length;
  if (n === 1) {
    const t = tiles[0]!;
    return { kind: t.suit === "civil" ? "single-civil" : "single-military", strength: t.rank, name: t.name };
  }
  const civil = tiles.filter((t) => t.suit === "civil");
  const mil = tiles.filter((t) => t.suit === "military");
  if (n === 2) {
    if (civil.length === 2 && civil[0]!.name === civil[1]!.name) return { kind: "pair-civil", strength: civil[0]!.rank, name: `Pair of ${civil[0]!.name}` };
    if (mil.length === 2) {
      const [x, y] = mil.map((t) => t.rank).sort((p, q) => q - p) as [number, number];
      if (x === 3 && y === 1) return { kind: "supreme", strength: 99, name: "Supreme pair" };
      if (x === y && x !== 3 && x !== 1) return { kind: "pair-military", strength: x, name: `Pair of ${mil[0]!.name.toLowerCase()}s` };
    }
    if (civil.length === 1 && mil.length === 1) {
      const m = MIXED.findIndex(([c, r]) => c === civil[0]!.name && r === mil[0]!.rank);
      if (m >= 0) return { kind: "pair-mixed", strength: MIXED.length - m, name: MIXED[m]![2] };
    }
    return null;
  }
  if (n === 3 || n === 4) {
    if (civil.length !== 2 || civil[0]!.name !== civil[1]!.name || mil.length !== n - 2) return null;
    const m = MIXED.findIndex(([c]) => c === civil[0]!.name);
    if (m < 0 || mil.some((t) => t.rank !== MIXED[m]![1])) return null;
    return { kind: n === 3 ? "triplet" : "quartet", strength: civilRank(civil[0]!.name), name: `${civil[0]!.name} ${n === 3 ? "triplet" : "quartet"}` };
  }
  return null;
}

/** Does `play` beat `best`? Equal strength never beats: the first one played wins. */
export function beats(play: Combo | null, best: Combo): boolean {
  if (!play || best.kind === "supreme") return false;
  return play.kind === best.kind && play.strength > best.strength;
}

export interface TrickPlay {
  readonly seat: number;
  readonly tiles: readonly Tile[];
  /** Face down: a discard. */
  readonly down: boolean;
}

export interface TienGowHand {
  readonly hands: readonly (readonly Tile[])[];
  readonly banker: number;
  readonly turn: number;
  readonly trick: readonly TrickPlay[];
  /** Tricks taken this hand, counted by tiles per player. */
  readonly taken: readonly number[];
  readonly scores: readonly number[];
  readonly lastTrick: { readonly plays: readonly TrickPlay[]; readonly winner: number } | null;
  readonly over: null | { readonly winner: number; readonly delta: readonly number[] };
}

export function dealTienGow(banker: number, scores: readonly number[], rng: Rng): TienGowHand {
  const set = shuffled(rng, tienGowSet());
  const hands = [0, 1, 2, 3].map((p) => sortTiles(set.slice(p * 8, p * 8 + 8)));
  return { hands, banker, turn: banker, trick: [], taken: [0, 0, 0, 0], scores, lastTrick: null, over: null };
}

/** Civil before military, high to low. */
export function sortTiles(tiles: readonly Tile[]): Tile[] {
  return tiles.slice().sort((x, y) => (x.suit === y.suit ? y.rank - x.rank || x.id - y.id : x.suit === "civil" ? -1 : 1));
}

/** The best play in the trick so far: the lead, or the last face-up play that beat it. */
export function trickBest(trick: readonly TrickPlay[]): TrickPlay | null {
  let best: TrickPlay | null = null;
  for (const p of trick) if (!p.down && (!best || beats(combo(p.tiles), combo(best.tiles)!))) best = p;
  return best;
}

function subsets<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  const out: T[][] = [];
  items.forEach((t, i) => subsets(items.slice(i + 1), k - 1).forEach((rest) => out.push([t, ...rest])));
  return out;
}

/** Every legal lead for a hand: singles, and the pairs, triplets and quartets it holds. */
export function leads(hand: readonly Tile[]): Tile[][] {
  const out: Tile[][] = hand.map((t) => [t]);
  for (const k of [2, 3, 4]) for (const s of subsets(hand, k)) if (combo(s)) out.push(s);
  // One of each identical choice is enough.
  const seen = new Set<string>();
  return out.filter((s) => {
    const key = s
      .map((t) => `${t.suit}${t.name}${t.rank}${t.a}${t.b}`)
      .sort()
      .join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Plays that beat the trick so far for the player to move. */
export function beaters(h: TienGowHand, seat = h.turn): Tile[][] {
  const best = trickBest(h.trick);
  if (!best) return [];
  const target = combo(best.tiles)!;
  return subsets(h.hands[seat]!, best.tiles.length).filter((s) => beats(combo(s), target));
}

export type TienGowPlay = { readonly tiles: readonly Tile[]; readonly down: boolean };

/** Checks a play by the player to move: a lead must be a real combination; a follow either beats, face up, or goes down. */
export function legalPlay(h: TienGowHand, p: TienGowPlay): string | null {
  if (h.over) return "The hand is over";
  const hand = h.hands[h.turn]!;
  if (!p.tiles.every((t) => hand.some((x) => x.id === t.id)) || new Set(p.tiles.map((t) => t.id)).size !== p.tiles.length) return "Those tiles aren't in your hand";
  if (!h.trick.length) {
    if (p.down) return "You lead face up";
    return combo(p.tiles) ? null : "That isn't a play you can lead";
  }
  const lead = h.trick[0]!;
  if (p.tiles.length !== lead.tiles.length) return `Play ${lead.tiles.length} tile${lead.tiles.length > 1 ? "s" : ""}`;
  if (p.down) return null;
  return beats(combo(p.tiles), combo(trickBest(h.trick)!.tiles)!) ? null : "That doesn't beat it — play it face down";
}

export function playTienGow(h: TienGowHand, p: TienGowPlay): TienGowHand {
  const why = legalPlay(h, p);
  if (why) throw new Error(why);
  const ids = new Set(p.tiles.map((t) => t.id));
  const hands = h.hands.map((hd, i) => (i === h.turn ? hd.filter((t) => !ids.has(t.id)) : hd));
  const trick = [...h.trick, { seat: h.turn, tiles: p.tiles, down: p.down }];
  if (trick.length < 4) return { ...h, hands, trick, turn: (h.turn + 1) % 4 };
  const winner = trickBest(trick)!.seat;
  const taken = h.taken.map((n, i) => (i === winner ? n + p.tiles.length : n));
  const done = hands.every((hd) => !hd.length);
  const next: TienGowHand = { ...h, hands, trick: [], taken, turn: winner, lastTrick: { plays: trick, winner } };
  if (!done) return next;
  const delta = taken.map((n, i) => (n === 0 ? -5 : n - 4) * (i === h.banker ? 2 : 1));
  return { ...next, scores: h.scores.map((s, i) => s + delta[i]!), over: { winner, delta } };
}

export const tileText = (t: Tile) => `${t.name} ${label(t)}`;

export type TienGowLevel = 1 | 2 | 3;

/**
 * The bot. It leads its strongest combination when that's likely to hold (or near the end, when the
 * last trick decides the next banker), otherwise its weakest single; it beats cheaply when it can,
 * and throws away its weakest tiles when it can't.
 */
export function tienGowBot(h: TienGowHand, level: TienGowLevel, rng: Rng): TienGowPlay {
  const hand = h.hands[h.turn]!;
  const weakness = (t: Tile) => t.rank + (t.suit === "civil" ? 0.5 : 0);
  if (!h.trick.length) {
    const all = leads(hand);
    if (level === 1) return { tiles: all[Math.floor(rng() * all.length)]!, down: false };
    const multi = all.filter((s) => s.length > 1).sort((x, y) => y.length - x.length || combo(y)!.strength - combo(x)!.strength);
    if (multi.length && (level === 2 || combo(multi[0]!)!.strength >= 3 || hand.length <= multi[0]!.length + 1)) return { tiles: multi[0]!, down: false };
    const singles = hand.slice().sort((x, y) => weakness(y) - weakness(x));
    // Near the end, keep the best tile to win the last trick; otherwise lead a top tile that should hold.
    const top = singles[0]!;
    const holds = top.suit === "civil" ? top.rank >= 10 : top.rank >= 6;
    if (level === 3 && hand.length > 2 && holds) return { tiles: [top], down: false };
    return { tiles: [singles[singles.length - 1]!], down: false };
  }
  const need = h.trick[0]!.tiles.length;
  const options = beaters(h);
  if (options.length && (level > 1 || rng() < 0.7)) {
    // Beat as cheaply as possible, unless we're last to play — then any beater wins it.
    const cheapest = options.sort((x, y) => combo(x)!.strength - combo(y)!.strength)[0]!;
    return { tiles: cheapest, down: false };
  }
  // Throw the weakest tiles, keeping pairs together if we can.
  const kept = new Set<number>();
  if (level === 3) for (const s of leads(hand)) if (s.length > 1 && hand.length - s.length >= need) s.forEach((t) => kept.add(t.id));
  const pool = hand.filter((t) => !kept.has(t.id)).length >= need ? hand.filter((t) => !kept.has(t.id)) : hand;
  return {
    tiles: pool
      .slice()
      .sort((x, y) => weakness(x) - weakness(y))
      .slice(0, need),
    down: true,
  };
}
