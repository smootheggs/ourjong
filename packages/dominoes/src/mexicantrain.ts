import { dominoSet, fits, isDouble, label, otherEnd, pips } from "./dominoes.ts";
import type { Domino } from "./dominoes.ts";
import { shuffled } from "./random.ts";
import type { Rng } from "./random.ts";

/**
 * Mexican Train, double-twelve. Each round sets a double in the hub, the engine: 12-12 in the
 * first round, then down one a round. Every player has a train of their own leading from the hub,
 * and there's one public Mexican train.
 *
 * On your turn you put one tile on your own train, on the Mexican train, or on any train that's
 * open (its owner's marker is up). With no play you draw one; if it fits you may play it, otherwise
 * you pass and your marker goes up — anyone can then play on your train until you play on it again.
 *
 * A double has to be covered: whoever plays one plays again, and until someone covers it no other
 * play is allowed. A round ends when someone goes out, or when the boneyard is empty and nobody can
 * play. Everyone scores the pips left in hand (the double blank counts 50); low total wins.
 */
export interface Train {
  /** The seat that owns the train, or -1 for the Mexican train. */
  readonly owner: number;
  readonly tiles: readonly { readonly tile: Domino; readonly open: number }[];
  /** Marker up: anyone may play here. Always true for the Mexican train. */
  readonly marker: boolean;
}

export interface TrainRound {
  readonly engine: Domino;
  readonly hands: readonly (readonly Domino[])[];
  readonly boneyard: readonly Domino[];
  /** One train per seat, then the Mexican train last. */
  readonly trains: readonly Train[];
  readonly turn: number;
  /** The train whose double still has to be covered. */
  readonly open: number | null;
  /** The player to move has drawn this turn. */
  readonly drawn: boolean;
  /** The player to move put down a double and goes again. */
  readonly again: boolean;
  /** Turns passed in a row with an empty boneyard. */
  readonly stuck: number;
  readonly over: null | { readonly out: number | null };
  readonly last: { readonly seat: number; readonly kind: "play" | "draw" | "pass"; readonly tile?: Domino; readonly train?: number } | null;
}

export const ENGINE_TOP = 12;

export function handSize(players: number): number {
  return players <= 4 ? 15 : players <= 6 ? 12 : 11;
}

/** Deals a round whose hub is the double `engine` (12 down to 0). */
export function dealTrain(players: number, engine: number, starter: number, rng: Rng): TrainRound {
  const all = dominoSet(ENGINE_TOP);
  const hub = all.find((d) => d.a === engine && d.b === engine)!;
  const set = shuffled(
    rng,
    all.filter((d) => d.id !== hub.id),
  );
  const n = handSize(players);
  const hands = Array.from({ length: players }, (_, p) => set.slice(p * n, p * n + n));
  const trains: Train[] = [...Array.from({ length: players }, (_, owner) => ({ owner, tiles: [], marker: false })), { owner: -1, tiles: [], marker: true }];
  return { engine: hub, hands, boneyard: set.slice(players * n), trains, turn: starter % players, open: null, drawn: false, again: false, stuck: 0, over: null, last: null };
}

export const mexican = (r: TrainRound) => r.trains.length - 1;

export function trainEnd(r: TrainRound, t: number): number {
  const tr = r.trains[t]!;
  return tr.tiles.length ? tr.tiles[tr.tiles.length - 1]!.open : r.engine.a;
}

/** Trains the player to move may play on. */
export function playableTrains(r: TrainRound, seat = r.turn): number[] {
  if (r.open !== null) return [r.open];
  return r.trains
    .map((tr, i) => ({ tr, i }))
    .filter(({ tr, i }) => i === seat || tr.marker || i === mexican(r))
    .map(({ i }) => i);
}

export interface TrainMove {
  readonly tile: Domino;
  readonly train: number;
}

export function trainMoves(r: TrainRound, seat = r.turn): TrainMove[] {
  if (r.over) return [];
  const out: TrainMove[] = [];
  for (const train of playableTrains(r, seat)) {
    const end = trainEnd(r, train);
    for (const tile of r.hands[seat]!) if (fits(tile, end)) out.push({ tile, train });
  }
  return out;
}

const next = (r: TrainRound) => (r.turn + 1) % r.hands.length;

export function playTrain(r: TrainRound, m: TrainMove): TrainRound {
  if (!trainMoves(r).some((x) => x.tile.id === m.tile.id && x.train === m.train)) throw new Error(`Can't play ${label(m.tile)} there`);
  const seat = r.turn;
  const hands = r.hands.map((h, i) => (i === seat ? h.filter((t) => t.id !== m.tile.id) : h));
  const end = trainEnd(r, m.train);
  const trains = r.trains.map((tr, i) =>
    i === m.train ? { ...tr, tiles: [...tr.tiles, { tile: m.tile, open: otherEnd(m.tile, end) }], marker: tr.owner === -1 ? true : tr.owner === seat ? false : tr.marker } : tr,
  );
  const last = { seat, kind: "play" as const, tile: m.tile, train: m.train };
  if (!hands[seat]!.length) return { ...r, hands, trains, open: null, over: { out: seat }, last };
  const double = isDouble(m.tile);
  if (double)
    // Play again; the double must be covered first.
    return { ...r, hands, trains, open: m.train, drawn: false, again: true, stuck: 0, last };
  return { ...r, hands, trains, open: null, drawn: false, again: false, stuck: 0, turn: next(r), last };
}

export function canDraw(r: TrainRound): boolean {
  return !r.over && !r.drawn && r.boneyard.length > 0 && trainMoves(r).length === 0;
}

export function drawTrain(r: TrainRound): TrainRound {
  if (!canDraw(r)) throw new Error("Can't draw now");
  const tile = r.boneyard[0]!;
  return { ...r, boneyard: r.boneyard.slice(1), hands: r.hands.map((h, i) => (i === r.turn ? [...h, tile] : h)), drawn: true, last: { seat: r.turn, kind: "draw" } };
}

export function canPass(r: TrainRound): boolean {
  return !r.over && trainMoves(r).length === 0 && (r.drawn || r.boneyard.length === 0);
}

/** No play after drawing (or nothing to draw): pass and raise your marker. */
export function passTrain(r: TrainRound): TrainRound {
  if (!canPass(r)) throw new Error("You can still play or draw");
  const seat = r.turn;
  const trains = r.trains.map((tr, i) => (i === seat ? { ...tr, marker: true } : tr));
  const stuck = r.boneyard.length === 0 ? r.stuck + 1 : 0;
  const base = { ...r, trains, drawn: false, again: false, stuck, turn: next(r), last: { seat, kind: "pass" as const } };
  // Everyone stuck with nothing to draw: the round is blocked.
  if (stuck >= r.hands.length) return { ...base, over: { out: null } };
  return base;
}

/** Pips left in a hand; the double blank counts 50. */
export function handScore(hand: readonly Domino[]): number {
  return hand.reduce((n, t) => n + (t.a === 0 && t.b === 0 ? 50 : pips(t)), 0);
}

export type TrainLevel = 1 | 2 | 3;

/** The longest run from `end` through the given tiles (by tile count, ties to more pips). */
export function longestRun(end: number, tiles: readonly Domino[], budget = { n: 4000 }): Domino[] {
  let best: Domino[] = [];
  let bestPips = 0;
  const used = new Set<number>();
  const path: Domino[] = [];
  const walk = (at: number) => {
    if (--budget.n < 0) return;
    const sum = path.reduce((n, t) => n + pips(t), 0);
    if (path.length > best.length || (path.length === best.length && sum > bestPips)) {
      best = path.slice();
      bestPips = sum;
    }
    for (const t of tiles) {
      if (used.has(t.id) || !fits(t, at)) continue;
      used.add(t.id);
      path.push(t);
      walk(otherEnd(t, at));
      path.pop();
      used.delete(t.id);
    }
  };
  walk(end);
  return best;
}

/**
 * The bot. Novice plays anything that fits. Club sheds its heaviest tile. Expert plans the longest
 * run for its own train, keeps those tiles for it, sheds the rest on public trains, and covers its
 * own doubles.
 */
export function trainBot(r: TrainRound, level: TrainLevel, rng: Rng): TrainMove | null {
  const moves = trainMoves(r);
  if (!moves.length) return null;
  const seat = r.turn;
  if (level === 1) return moves[Math.floor(rng() * moves.length)]!;
  const byWeight = (a: TrainMove, b: TrainMove) => pips(b.tile) - pips(a.tile) || Number(isDouble(b.tile)) - Number(isDouble(a.tile));
  if (level === 2) {
    // Shed heavy, but prefer your own train so the marker comes down.
    return moves.slice().sort((a, b) => Number(b.train === seat && r.trains[seat]!.marker) - Number(a.train === seat && r.trains[seat]!.marker) || byWeight(a, b))[0]!;
  }
  const hand = r.hands[seat]!;
  const plan = longestRun(trainEnd(r, seat), hand);
  const reserved = new Set(plan.map((t) => t.id));
  const score = (m: TrainMove) => {
    let v = pips(m.tile);
    const own = m.train === seat;
    if (own && plan[0]?.id === m.tile.id) v += 40;
    if (!own && reserved.has(m.tile.id)) v -= 60;
    if (own && !reserved.has(m.tile.id)) v -= 10;
    if (own && r.trains[seat]!.marker) v += 15;
    // A double is only worth playing when we can cover it ourselves.
    if (isDouble(m.tile)) {
      const cover = hand.some((t) => t.id !== m.tile.id && fits(t, m.tile.a));
      v += cover ? 25 : -30;
    }
    // Don't feed a rival's open train if they're nearly out.
    const owner = r.trains[m.train]!.owner;
    if (owner >= 0 && owner !== seat && r.hands[owner]!.length <= 3) v -= 5;
    return v;
  };
  return moves.slice().sort((a, b) => score(b) - score(a))[0]!;
}
