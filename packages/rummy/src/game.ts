import { seededRng, shuffled } from "./random.ts";
import { arrangeSet, readSet, setPoints } from "./sets.ts";
import { TILE_COUNT, buildTileSet, penaltyOf } from "./tiles.ts";
import type { Tile } from "./tiles.ts";

/**
 * A game of Rummy Tiles, as plain data. Every function here is pure: it returns a new state and
 * never changes the one it was given.
 *
 * A turn is played on a Draft: a working copy of the table and the player's rack that the player
 * (or a bot) rearranges freely. Nothing is final until `commitTurn` accepts the draft, so undo is
 * just throwing the draft away.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const HAND_SIZE = 14;
/** The first meld must be worth this much, from the player's own rack. */
export const INITIAL_MELD = 30;

export type BotLevel = 1 | 2 | 3;

export interface SeatConfig {
  readonly name: string;
  /** Absent for a person. */
  readonly bot?: BotLevel;
}

export interface Seat extends SeatConfig {
  readonly rack: readonly Tile[];
  /** Has made the first meld of 30. */
  readonly melded: boolean;
}

export interface TableSet {
  readonly id: string;
  readonly tiles: readonly Tile[];
}

export type RoundEnd = { readonly reason: "out"; readonly winner: number } | { readonly reason: "blocked"; readonly winner: number };

export interface RummyState {
  readonly seed: string;
  readonly round: number;
  readonly seats: readonly Seat[];
  readonly table: readonly TableSet[];
  /** Face down, drawn from the front. */
  readonly pool: readonly Tile[];
  readonly turn: number;
  /** Turns taken this round, for the screens. */
  readonly turnCount: number;
  /** Turns in a row that ended with nothing played and nothing drawn (the pool is empty). */
  readonly passes: number;
  readonly nextSetId: number;
  /** Scores carried from round to round, by seat. */
  readonly scores: readonly number[];
  /** This round's result, once it is over. */
  readonly end: RoundEnd | null;
  /** What each seat scored in the round just ended. */
  readonly roundScores: readonly number[] | null;
}

export class RummyError extends Error {}

/** Deals a round. Seats are kept in the order given; seat 0 starts round 1, and the start moves on each round. */
export function newGame(seats: readonly SeatConfig[], seed: string, previous?: RummyState): RummyState {
  if (seats.length < MIN_PLAYERS || seats.length > MAX_PLAYERS) {
    throw new RummyError(`Rummy Tiles is for ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  }
  const round = (previous?.round ?? 0) + 1;
  const tiles = shuffled(seededRng(`${seed}|deal|${round}`), buildTileSet());
  const dealt: Seat[] = seats.map((config, i) => ({
    name: config.name,
    ...(config.bot ? { bot: config.bot } : {}),
    rack: tiles.slice(i * HAND_SIZE, (i + 1) * HAND_SIZE),
    melded: false,
  }));
  return {
    seed,
    round,
    seats: dealt,
    table: [],
    pool: tiles.slice(seats.length * HAND_SIZE),
    turn: (round - 1) % seats.length,
    turnCount: 0,
    passes: 0,
    nextSetId: 1,
    scores: previous?.scores.length === seats.length ? previous.scores : seats.map(() => 0),
    end: null,
    roundScores: null,
  };
}

/** The next round with the same players, keeping the scores. */
export const nextRound = (state: RummyState, seed: string): RummyState => newGame(state.seats, seed, state);

/* ---------- Drafts ---------- */

export interface Draft {
  readonly table: readonly TableSet[];
  readonly rack: readonly Tile[];
  readonly nextSetId: number;
}

export type Destination = { readonly kind: "set"; readonly setId: string } | { readonly kind: "new" } | { readonly kind: "rack" };

/** A fresh draft of the current turn: the table and rack as they stand. */
export function startDraft(state: RummyState): Draft {
  return { table: state.table, rack: state.seats[state.turn]!.rack, nextSetId: state.nextSetId };
}

/** Where a tile is in a draft, or null. */
export function locate(draft: Draft, tileId: number): { readonly in: "rack" } | { readonly in: "set"; readonly setId: string } | null {
  if (draft.rack.some((t) => t.id === tileId)) return { in: "rack" };
  const set = draft.table.find((s) => s.tiles.some((t) => t.id === tileId));
  return set ? { in: "set", setId: set.id } : null;
}

/** True when the tile was in the player's rack at the start of the turn (only those may go back). */
export const isOwnTile = (state: RummyState, tileId: number): boolean => state.seats[state.turn]!.rack.some((t) => t.id === tileId);

/**
 * Moves one tile in the draft. Tiles from the table may move between sets but never into a rack.
 * A set left empty disappears. Returns the same draft when the move isn't allowed or changes nothing.
 */
export function moveTile(state: RummyState, draft: Draft, tileId: number, to: Destination): Draft {
  const from = locate(draft, tileId);
  if (from === null) return draft;
  if (to.kind === "rack" && !isOwnTile(state, tileId)) return draft;
  if (to.kind === "rack" && from.in === "rack") return draft;
  if (to.kind === "set" && from.in === "set" && from.setId === to.setId) return draft;
  if (to.kind === "set" && !draft.table.some((s) => s.id === to.setId)) return draft;

  const tile = from.in === "rack" ? draft.rack.find((t) => t.id === tileId)! : draft.table.flatMap((s) => s.tiles).find((t) => t.id === tileId)!;
  let rack = draft.rack.filter((t) => t.id !== tileId);
  // Both the set it leaves and the set it joins tidy themselves (arrangeSet), so a run in the
  // making always reads low to high and a group by colour.
  let table = draft.table.map((s) => (s.tiles.some((t) => t.id === tileId) ? { ...s, tiles: arrangeSet(s.tiles.filter((t) => t.id !== tileId)) } : s));
  let nextSetId = draft.nextSetId;
  if (to.kind === "rack") rack = [...rack, tile];
  else if (to.kind === "set") table = table.map((s) => (s.id === to.setId ? { ...s, tiles: arrangeSet([...s.tiles, tile]) } : s));
  else table = [...table, { id: `s${nextSetId++}`, tiles: [tile] }];
  table = table.filter((s) => s.tiles.length > 0);
  return { table, rack, nextSetId };
}

/**
 * Moves several tiles to one place in a single step: a new destination of "new" makes them one
 * new set together. Tiles that may not go there are skipped, the same as with `moveTile`.
 */
export function moveTiles(state: RummyState, draft: Draft, tileIds: readonly number[], to: Destination): Draft {
  if (tileIds.length === 0) return draft;
  let d = draft;
  let target = to;
  for (const id of tileIds) {
    const before = d;
    d = moveTile(state, d, id, target);
    // The first tile to land founds the new set; the rest join it.
    if (target.kind === "new" && d !== before) target = { kind: "set", setId: `s${before.nextSetId}` };
  }
  return d;
}

/* ---------- Checking a turn ---------- */

export interface TurnCheck {
  /** The draft can be committed as it stands. */
  readonly ok: boolean;
  /** Tiles the player has put down from the rack. */
  readonly played: readonly Tile[];
  /** Sets that aren't valid yet, by id, with why. */
  readonly problems: ReadonlyMap<string, string>;
  /** The first meld's worth so far (only while the player hasn't melded). */
  readonly meldPoints: number;
  /** One line for the player: what's needed, or that they're ready. */
  readonly message: string;
}

const idsOf = (tiles: readonly Tile[]) => new Set(tiles.map((t) => t.id));
const sameIds = (a: readonly Tile[], b: readonly Tile[]) => a.length === b.length && a.every((t) => b.some((u) => u.id === t.id));

export function checkTurn(state: RummyState, draft: Draft): TurnCheck {
  const seat = state.seats[state.turn]!;
  const startRack = idsOf(seat.rack);
  const draftRack = idsOf(draft.rack);
  const played = seat.rack.filter((t) => !draftRack.has(t.id));

  const problems = new Map<string, string>();
  for (const set of draft.table) {
    const reading = readSet(set.tiles);
    if (!reading.ok) problems.set(set.id, (reading as { reason: string }).reason);
  }

  // Conservation: every tile is where it can be. (moveTile already keeps this; a hand-made draft may not.)
  const startTable = state.table.flatMap((s) => s.tiles);
  const draftTable = draft.table.flatMap((s) => s.tiles);
  const all = [...draft.rack, ...draftTable];
  const intact =
    all.length === seat.rack.length + startTable.length &&
    new Set(all.map((t) => t.id)).size === all.length &&
    startTable.every((t) => draftTable.some((u) => u.id === t.id)) &&
    draft.rack.every((t) => startRack.has(t.id));
  if (!intact) return { ok: false, played, problems, meldPoints: 0, message: "Tiles from the table must stay on the table" };

  let meldPoints = 0;
  if (!seat.melded) {
    // Before the first meld the table is not yours to touch: the old sets stay exactly as they were,
    // and the new sets are made from your own tiles only.
    const untouched = state.table.every((old) => draft.table.some((s) => sameIds(s.tiles, old.tiles)));
    const fresh = draft.table.filter((s) => !state.table.some((old) => sameIds(s.tiles, old.tiles)));
    if (!untouched || fresh.some((s) => s.tiles.some((t) => !startRack.has(t.id)))) {
      return { ok: false, played, problems, meldPoints: 0, message: `Make your first meld of ${INITIAL_MELD} from your own tiles before using the table` };
    }
    meldPoints = fresh.reduce((sum, s) => sum + setPoints(s.tiles), 0);
  }

  if (played.length === 0) return { ok: false, played, problems, meldPoints, message: problems.size ? "Finish the sets on the table, or undo" : "Play a tile, or draw one" };
  if (problems.size > 0) return { ok: false, played, problems, meldPoints, message: `${problems.size === 1 ? "One set isn't" : `${problems.size} sets aren't`} complete yet` };
  if (!seat.melded && meldPoints < INITIAL_MELD) {
    return { ok: false, played, problems, meldPoints, message: `First meld: ${meldPoints} of ${INITIAL_MELD}` };
  }
  const left = draft.rack.length;
  return { ok: true, played, problems, meldPoints, message: left === 0 ? "Done, and that's your last tile!" : "Ready: tap Done" };
}

/* ---------- Ending a turn ---------- */

function advance(state: RummyState, patch: Partial<RummyState>): RummyState {
  return { ...state, ...patch, turn: (state.turn + 1) % state.seats.length, turnCount: state.turnCount + 1 };
}

/** Accepts the draft as the player's move. Throws when `checkTurn` says it isn't ready. */
export function commitTurn(state: RummyState, draft: Draft): RummyState {
  if (state.end) throw new RummyError("The round is over");
  const check = checkTurn(state, draft);
  if (!check.ok) throw new RummyError(check.message);
  const table = draft.table.map((s) => ({ id: s.id, tiles: arrangeSet(s.tiles) }));
  const seats = state.seats.map((s, i) => (i === state.turn ? { ...s, rack: draft.rack, melded: true } : s));
  const next: RummyState = { ...state, table, seats, nextSetId: draft.nextSetId, passes: 0 };
  if (draft.rack.length === 0) return finishRound(next, { reason: "out", winner: state.turn });
  return advance(next, {});
}

/**
 * Draws a tile and ends the turn. With the pool empty it is a pass, and when every player has
 * passed in a row the round is blocked: the lowest rack wins.
 */
export function drawTile(state: RummyState): RummyState {
  if (state.end) throw new RummyError("The round is over");
  const [tile, ...pool] = state.pool;
  if (tile === undefined) {
    const passes = state.passes + 1;
    if (passes >= state.seats.length) return finishRound({ ...state, passes }, { reason: "blocked", winner: lowestRack(state) });
    return advance(state, { passes });
  }
  const seats = state.seats.map((s, i) => (i === state.turn ? { ...s, rack: [...s.rack, tile] } : s));
  return advance(state, { seats, pool, passes: 0 });
}

/** What's left on a rack, as the end-of-round penalty. */
export const rackPenalty = (rack: readonly Tile[]): number => rack.reduce((sum, t) => sum + penaltyOf(t), 0);

/** The seat with the least left: fewest points, then fewest tiles, then the earliest seat. */
function lowestRack(state: RummyState): number {
  let best = 0;
  state.seats.forEach((s, i) => {
    const b = state.seats[best]!;
    const key = [rackPenalty(s.rack), s.rack.length];
    const bestKey = [rackPenalty(b.rack), b.rack.length];
    if (key[0]! < bestKey[0]! || (key[0] === bestKey[0] && key[1]! < bestKey[1]!)) best = i;
  });
  return best;
}

/**
 * Scores the round. Each loser gives the winner what is left on their rack (less the winner's own,
 * when the round was blocked); jokers cost 30. The round always sums to zero.
 */
function finishRound(state: RummyState, end: RoundEnd): RummyState {
  const winnerLeft = rackPenalty(state.seats[end.winner]!.rack);
  const roundScores = state.seats.map((s, i) => (i === end.winner ? 0 : -(rackPenalty(s.rack) - winnerLeft)));
  roundScores[end.winner] = -roundScores.reduce((a, b) => a + b, 0);
  const scores = state.scores.map((total, i) => total + roundScores[i]!);
  return { ...state, end, roundScores, scores };
}

/** Every tile in the game, wherever it is: 106 while nothing is lost. */
export function allTiles(state: RummyState): Tile[] {
  return [...state.pool, ...state.table.flatMap((s) => s.tiles), ...state.seats.flatMap((s) => s.rack)];
}

export { TILE_COUNT };
