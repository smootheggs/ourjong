import type { Card, Rng, SuitCard } from "@ourjong/cards";

/**
 * A table with hidden hands over a network. Unlike the board duels, nobody can replay these
 * games (the deck is secret), so the room host keeps the one true game and sends each seat its
 * own view: turned so that seat sits at seat 0 (where each table draws "you"), with the other
 * hands face down. Players send actions as text; empty seats are played by the host's bots.
 *
 * A view has the same shape as the game itself, so a table draws an online game exactly as it
 * draws its own local one.
 */
export type SeatKind =
  | "big2"
  | "spades"
  | "doudizhu"
  | "euchre"
  | "bridge"
  | "skat"
  | "doppelkopf"
  | "gin"
  | "poker"
  | "baccarat"
  | "tiengow"
  | "yacht"
  | "rummy"
  | "train"
  | "fives"
  | "offiziers"
  | "blackjack"
  | "chinese";

export interface SeatAdapter<S = unknown> {
  readonly kind: SeatKind;
  /** How many seats the table has (fixed for most games). */
  readonly seats: { readonly min: number; readonly max: number };
  /** Only these player counts, when not every count from min to max works (Chinese Checkers: 2, 3, 4 or 6). */
  readonly allowedPlayers?: readonly number[];
  /** The host's choices, cleaned: anything unknown takes its default. */
  options(raw: unknown): Readonly<Record<string, number>>;
  /** A new game for `players` seats, dealt with the host's randomness. */
  newGame(options: Readonly<Record<string, number>>, players: number, rng: Rng): S;
  /** The seats whose action the game waits for now (empty when the game is over). */
  toAct(game: S): number[];
  /** One action by `seat`, or null when it isn't allowed. `rng` deals the next hand. */
  act(game: S, seat: number, action: string, rng: Rng): S | null;
  /** What a bot in `seat` does now (null: nothing, it waits). */
  bot(game: S, seat: number, level: 1 | 2 | 3, rng: Rng): string | null;
  /** The game as `seat` may see it: turned so it sits at 0, other hands face down. */
  view(game: S, seat: number): S;
  /** The whole game (every deal) is over. */
  over(game: S): boolean;
  /** How long the bots wait after this state (a trick left on the table to be seen), in ms. */
  pause?(game: S): number | undefined;
}

/* ---------- Helpers for views ---------- */

/** A seat number as seen from `viewer` (who becomes 0). */
export const turnSeat = (seat: number, viewer: number, n: number): number => (seat < 0 ? seat : (((seat - viewer) % n) + n) % n);

/** A per-seat array as seen from `viewer` (their entry first). */
export function turnSeats<T>(items: readonly T[], viewer: number): T[] {
  const n = items.length;
  return items.map((_, i) => items[(i + viewer) % n]!);
}

/** Face-down stand-ins for hidden cards: as many as there are, with negative ids. */
export function hide(cards: readonly Card[], seat: number): SuitCard[] {
  return cards.map((_, i) => ({ id: -1 - seat * 100 - i, suit: "spades", rank: 1 }));
}

/** Cards named by id in an action ("play 12 40"), found in `hand`. Null if any is missing or repeated. */
export function cardsById<C extends { readonly id: number }>(hand: readonly C[], ids: readonly string[]): C[] | null {
  const out: C[] = [];
  for (const raw of ids) {
    if (!/^\d{1,3}$/.test(raw)) return null;
    const card = hand.find((c) => c.id === Number(raw));
    if (!card || out.includes(card)) return null;
    out.push(card);
  }
  return out;
}

/** A trick (a leader and the cards played, by seat) as seen from `viewer`. */
export function turnTrick<T extends { readonly leader: number; readonly plays: readonly { readonly seat: number }[] }>(trick: T, viewer: number, n: number): T {
  return { ...trick, leader: turnSeat(trick.leader, viewer, n), plays: trick.plays.map((p) => ({ ...p, seat: turnSeat(p.seat, viewer, n) })) };
}

/** Per-team values (two teams, seats 0/2 and 1/3) as seen from `viewer`: their team first. */
export const turnTeams = <T>(items: readonly T[], viewer: number): T[] => (viewer % 2 === 0 ? [...items] : [items[1]!, items[0]!]);

/** Hands: the viewer's own, and the others face down. */
export const ownHand = (hands: readonly (readonly SuitCard[])[], viewer: number): SuitCard[][] => hands.map((h, i) => (i === viewer ? [...h] : hide(h, i)));

/** A trick just ended (it is still shown): the bots wait a little longer. */
export const TRICK_PAUSE_MS = 1400;
