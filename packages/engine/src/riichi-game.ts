import { riichiFace, riichiWaits, scoreRiichi } from "./riichi.ts";
import type { RiichiContext, RiichiScore } from "./riichi.ts";
import type { GameState, Player, RoundInfo, RuleSetConfig, SeatIndex, Tile, Wall } from "./types.ts";

/**
 * Japanese Riichi's state during a hand, kept in `GameState.extensions.riichi`, and the checks
 * the reducer (moves.ts) makes with it: who has called riichi, ippatsu, furiten, the dora
 * indicators, and whether a seat may win on a tile.
 *
 * Between hands the table keeps the counters (本場, honba) and the riichi sticks no one has
 * won yet in `round.carryOver`. Scores stay zero-sum differences from the 25,000 everyone
 * starts with, less the sticks on the table.
 */

export const RIICHI_START_POINTS = 25_000;
export const RIICHI_STICK = 1000;

export const isRiichi = (rules: RuleSetConfig): boolean => rules.scoringSystem === "riichi";

/** Riichi: a hand has four kongs at most (all players together), and none once the live wall is
 *  empty, when no replacement can come. Other rules: always (their own checks still apply). */
export function mayDeclareKong(state: GameState): boolean {
  if (!isRiichi(state.rules)) return true;
  if (state.wall.liveTiles.length === 0) return false;
  return state.players.reduce((n, p) => n + p.melds.filter((m) => m.type === "kong").length, 0) < 4;
}

type Four<T> = readonly [T, T, T, T];

export interface RiichiState {
  /** Five dora indicators and the five ura dora under them, fixed at the deal. */
  readonly doraIndicators: readonly Tile[];
  readonly uraIndicators: readonly Tile[];
  /** How many indicators are face up: 1, plus one per kong. */
  readonly revealed: number;
  readonly riichi: Four<boolean>;
  readonly doubleRiichi: Four<boolean>;
  /** Riichi called and no call or own discard since: a win now is ippatsu. */
  readonly ippatsu: Four<boolean>;
  /** Passed a win since their last discard (or, in riichi, ever): no win on a discard. */
  readonly furiten: Four<boolean>;
  /** The discard (by order) that declared each seat's riichi. */
  readonly declaredAt: Four<number | null>;
  /** No one has called a tile or declared a kong yet this hand. */
  readonly noCalls: boolean;
}

const FOUR_FALSE: Four<boolean> = [false, false, false, false];

export function newRiichiState(deadWall: readonly Tile[]): RiichiState {
  return {
    doraIndicators: deadWall.slice(0, 5),
    uraIndicators: deadWall.slice(5, 10),
    revealed: 1,
    riichi: FOUR_FALSE,
    doubleRiichi: FOUR_FALSE,
    ippatsu: FOUR_FALSE,
    furiten: FOUR_FALSE,
    declaredAt: [null, null, null, null],
    noCalls: true,
  };
}

export function riichiStateOf(state: GameState): RiichiState {
  const ext = state.extensions.riichi as RiichiState | undefined;
  return ext ?? newRiichiState(state.wall.deadWall);
}

export function withRiichiState(state: GameState, patch: Partial<RiichiState>): GameState {
  return { ...state, extensions: { ...state.extensions, riichi: { ...riichiStateOf(state), ...patch } } };
}

export const setSeat = <T>(four: Four<T>, seat: SeatIndex, value: T): Four<T> => four.map((v, i) => (i === seat ? value : v)) as unknown as Four<T>;

/** The face-up dora indicators. */
export const doraIndicatorsOf = (state: GameState): readonly Tile[] => {
  const r = riichiStateOf(state);
  return r.doraIndicators.slice(0, r.revealed);
};

/** Counters (本場) and riichi sticks on the table. */
export function tableCounters(round: RoundInfo): { honba: number; sticks: number } {
  return { honba: round.carryOver?.honba ?? 0, sticks: round.carryOver?.sticks ?? 0 };
}

/** A seat's points as the table shows them (25,000 at the start). */
export const riichiPoints = (score: number): number => RIICHI_START_POINTS + score;

/** How a win came about, for the context. */
export interface RiichiWinHow {
  readonly tsumo: boolean;
  readonly rinshan?: boolean;
  readonly chankan?: boolean;
}

export function riichiContext(state: GameState, seat: SeatIndex, how: RiichiWinHow): RiichiContext {
  const r = riichiStateOf(state);
  const player = state.players[seat] as Player;
  const lastTile = state.wall.liveTiles.length === 0;
  const nobodyDiscarded = state.players.every((p) => p.discards.length === 0);
  return {
    seatWind: player.seatWind,
    roundWind: state.round.prevailingWind,
    tsumo: how.tsumo,
    riichi: r.riichi[seat] && !r.doubleRiichi[seat],
    doubleRiichi: r.doubleRiichi[seat],
    ippatsu: r.ippatsu[seat],
    haitei: how.tsumo && lastTile && !how.rinshan,
    houtei: !how.tsumo && lastTile && !how.chankan,
    rinshan: how.tsumo && how.rinshan === true,
    chankan: !how.tsumo && how.chankan === true,
    tenhou: how.tsumo && r.noCalls && nobodyDiscarded && seat === state.round.dealerSeat,
    chiihou: how.tsumo && r.noCalls && player.discards.length === 0 && seat !== state.round.dealerSeat,
    doraIndicators: doraIndicatorsOf(state),
    uraIndicators: r.uraIndicators.slice(0, r.revealed),
  };
}

/** What `seat` scores winning on `tile` (not yet in its concealed hand); null: not complete. */
export function scoreRiichiWin(state: GameState, seat: SeatIndex, tile: Tile, how: RiichiWinHow): RiichiScore | null {
  const player = state.players[seat] as Player;
  return scoreRiichi(player.hand, player.melds, tile, riichiContext(state, seat, how));
}

/** Waits for a 13-tile (less melds) hand. */
export const waitsOf = (player: Player): number[] => riichiWaits(player.hand, player.melds.length);

/**
 * Furiten (振聴): a seat may not win on a discard when any of its waits is in its own river, or
 * it let a winning tile go by since its last discard (for a riichi hand, at any time since).
 */
export function isFuriten(state: GameState, seat: SeatIndex): boolean {
  if (riichiStateOf(state).furiten[seat]) return true;
  const player = state.players[seat] as Player;
  const waits = new Set(waitsOf(player));
  return player.discards.some((d) => waits.has(riichiFace(d.tile)));
}

/** May `seat` win on another player's `tile` (ron, or robbing a kong)? Needs a yaku and no furiten. */
export function riichiCanRon(state: GameState, seat: SeatIndex, tile: Tile, chankan = false): boolean {
  const player = state.players[seat] as Player;
  if (!waitsOf(player).includes(riichiFace(tile))) return false;
  if (isFuriten(state, seat)) return false;
  return scoreRiichiWin(state, seat, tile, { tsumo: false, chankan })?.hasYaku === true;
}

/** May `seat` win on the tile it just drew? */
export function riichiCanTsumo(state: GameState, seat: SeatIndex, afterKong = false): boolean {
  const player = state.players[seat] as Player;
  if (player.drawnTile === null) return false;
  return scoreRiichiWin(state, seat, player.drawnTile, { tsumo: true, rinshan: afterKong })?.hasYaku === true;
}

/** The 14 tiles held on a turn: the hand plus the drawn tile. */
const heldOf = (player: Player): Tile[] => (player.drawnTile ? [...player.hand, player.drawnTile] : [...player.hand]);

/**
 * The tiles `seat` could discard to declare riichi now, each leaving a ready hand. Empty when
 * riichi is not possible: not your turn, an open meld, already in riichi, under 1,000 points,
 * or fewer than four tiles left to draw.
 */
export function riichiDiscards(state: GameState, seat: SeatIndex): Tile[] {
  const phase = state.phase;
  if (phase.type !== "action" || phase.seat !== seat) return [];
  const player = state.players[seat] as Player;
  const r = riichiStateOf(state);
  if (r.riichi[seat]) return [];
  if (player.melds.some((m) => m.isOpen)) return [];
  if (riichiPoints(state.round.scores[seat] ?? 0) < RIICHI_STICK) return [];
  if (state.wall.liveTiles.length < 4) return [];
  const held = heldOf(player);
  const ready = new Map<number, boolean>();
  return held.filter((tile) => {
    const face = riichiFace(tile);
    if (!ready.has(face)) ready.set(face, riichiWaits(held.filter((t) => t.id !== tile.id), player.melds.length).length > 0);
    return ready.get(face)!;
  });
}

/** Ready (tenpai) seats, by shape, at the end of a drawn hand. */
export function tenpaiSeats(state: GameState): SeatIndex[] {
  return state.players.filter((p) => waitsOf(p).length > 0).map((p) => p.seat);
}

/** The wall's tiles still to be drawn before the hand is a draw. */
export const tilesLeft = (wall: Wall): number => wall.liveTiles.length;
