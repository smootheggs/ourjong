import { makeDeck, shuffle } from "@ourjong/cards";
import type { Card, Rng, SuitCard } from "@ourjong/cards";

/**
 * Baccarat, punto banco: an eight-deck shoe, and two hands, Player and Banker, dealt by fixed
 * rules — nobody decides anything but the bet. Cards count face value, tens and pictures 0, aces
 * 1; a hand's total is the last digit of the sum.
 *
 * Two cards each. An 8 or 9 on either side is a natural and stands. Otherwise Player draws on 0–5
 * and stands on 6–7. If Player stood, Banker draws on 0–5. If Player drew a third card, Banker
 * draws on 0–2; on 3 unless Player's third was an 8; on 4 if it was 2–7; on 5 if 4–7; on 6 if 6–7;
 * and stands on 7.
 *
 * Bets: Player pays 1:1; Banker pays 1:1 less 5% commission (rounded down to a chip); Tie pays 8:1 (Player and Banker bets
 * are returned on a tie). The shoe is reshuffled when fewer than a sixth of it is left.
 */
export const DECKS = 8;

export function newShoe(rng: Rng): SuitCard[] {
  const cards: SuitCard[] = [];
  for (let d = 0; d < DECKS; d++) for (const c of makeDeck() as SuitCard[]) cards.push({ ...c, id: d * 52 + c.id });
  return shuffle(cards, rng) as SuitCard[];
}

export const cardValue = (c: Card) => ("rank" in c ? (c.rank >= 10 ? 0 : c.rank) : 0);
export const total = (cards: readonly Card[]) => cards.reduce((n, c) => n + cardValue(c), 0) % 10;

/** Does Banker draw, given its total and Player's third card (null if Player stood)? */
export function bankerDraws(banker: number, playerThird: Card | null): boolean {
  if (playerThird === null) return banker <= 5;
  const t = cardValue(playerThird);
  if (banker <= 2) return true;
  if (banker === 3) return t !== 8;
  if (banker === 4) return t >= 2 && t <= 7;
  if (banker === 5) return t >= 4 && t <= 7;
  if (banker === 6) return t === 6 || t === 7;
  return false;
}

export type Side = "player" | "banker" | "tie";

export interface Coup {
  readonly player: readonly SuitCard[];
  readonly banker: readonly SuitCard[];
  readonly winner: Side;
  readonly natural: boolean;
}

/** Deals one coup from the top of the shoe; returns it and what's left. */
export function dealCoup(shoe: readonly SuitCard[]): { coup: Coup; shoe: SuitCard[] } {
  const s = shoe.slice();
  const draw = () => s.pop()!;
  const player = [draw()];
  const banker = [draw()];
  player.push(draw());
  banker.push(draw());
  const natural = total(player) >= 8 || total(banker) >= 8;
  if (!natural) {
    let third: SuitCard | null = null;
    if (total(player) <= 5) {
      third = draw();
      player.push(third);
    }
    if (bankerDraws(total(banker), third)) banker.push(draw());
  }
  const p = total(player);
  const b = total(banker);
  return { coup: { player, banker, winner: p > b ? "player" : b > p ? "banker" : "tie", natural }, shoe: s };
}

export const needsShuffle = (shoe: readonly SuitCard[]) => shoe.length < (DECKS * 52) / 6;

export type Bets = Readonly<Record<Side, number>>;

/** What the bets bring back (stake included); the gain is this less the stakes. */
export function payout(bets: Bets, winner: Side): number {
  let back = 0;
  if (winner === "tie") back += bets.tie * 9 + bets.player + bets.banker;
  else if (winner === "player") back += bets.player * 2;
  // Banker wins pay 95%, rounded down to a whole chip.
  else back += bets.banker + Math.floor(bets.banker * 0.95);
  return back;
}
