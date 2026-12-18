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
export type SeatKind = "big2";

export interface SeatAdapter<S = unknown> {
  readonly kind: SeatKind;
  /** How many seats the table has (fixed for most games). */
  readonly seats: { readonly min: number; readonly max: number };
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
