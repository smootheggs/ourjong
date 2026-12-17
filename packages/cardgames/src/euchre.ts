import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, Suit, SuitCard } from "@ourjong/cards";

/**
 * Euchre: four players in two partnerships (0 and 2 against 1 and 3), 24 cards (9 to ace), five
 * each. One card is turned up. In the first round, starting left of the dealer, each player may
 * order it up — the dealer takes it and discards — making its suit trump. If all pass, the second
 * round lets each name any other suit; the dealer can't pass (stick the dealer).
 *
 * Trumps rank: the jack of trump (right bower), the other jack of the same colour (left bower,
 * which counts as trump), then A K Q 10 9. Other suits rank A K Q J 10 9. Follow suit if you can.
 *
 * The makers need three tricks: 3 or 4 score 1, all five score 2 (4 if the maker went alone, with
 * their partner sitting out). Fail, and the defenders score 2 (euchred). First side to 10 wins.
 */
export const SUITS: readonly Suit[] = ["spades", "hearts", "diamonds", "clubs"];
export const sameColour = (s: Suit): Suit => ({ spades: "clubs", clubs: "spades", hearts: "diamonds", diamonds: "hearts" })[s] as Suit;

export const isRight = (c: SuitCard, trump: Suit) => c.rank === 11 && c.suit === trump;
export const isLeft = (c: SuitCard, trump: Suit) => c.rank === 11 && c.suit === sameColour(trump);
/** The suit a card follows as: the left bower is a trump. */
export const suitOf = (c: SuitCard, trump: Suit | null): Suit => (trump && isLeft(c, trump) ? trump : c.suit);

/** Higher beats lower within a suit; trumps over everything. */
export function power(c: SuitCard, trump: Suit, led: Suit): number {
  if (isRight(c, trump)) return 200;
  if (isLeft(c, trump)) return 199;
  const r = c.rank === 1 ? 14 : c.rank;
  if (c.suit === trump) return 100 + r;
  return c.suit === led ? r : 0;
}

export interface EuchreDeal {
  readonly dealer: number;
  readonly hands: readonly (readonly SuitCard[])[];
  readonly upcard: SuitCard;
  readonly phase: "order" | "name" | "discard" | "play" | "done";
  readonly turn: number;
  /** Passes so far in this round of bidding. */
  readonly passes: number;
  readonly trump: Suit | null;
  readonly maker: number | null;
  readonly alone: boolean;
  readonly trick: readonly { readonly seat: number; readonly card: SuitCard }[];
  readonly tricks: readonly number[];
  readonly lastTrick: readonly { readonly seat: number; readonly card: SuitCard }[] | null;
}

export function euchreDeck(): SuitCard[] {
  return (makeDeck({ without: [2, 3, 4, 5, 6, 7, 8] }) as SuitCard[]).map((c, i) => ({ ...c, id: i }));
}

export function sortEuchre(cards: readonly SuitCard[], trump: Suit | null): SuitCard[] {
  const order: Suit[] = ["spades", "hearts", "clubs", "diamonds"];
  const key = (c: SuitCard) => {
    const s = suitOf(c, trump);
    const group = trump && s === trump ? -1 : order.indexOf(s);
    return group * 1000 - (trump ? power(c, trump, s) : c.rank === 1 ? 14 : c.rank);
  };
  return cards.slice().sort((a, b) => key(a) - key(b));
}

export function dealEuchre(dealer: number, rng: Rng): EuchreDeal {
  const deck = shuffle(euchreDeck(), rng) as SuitCard[];
  const hands = [0, 1, 2, 3].map((p) => sortEuchre(deck.slice(p * 5, p * 5 + 5), null));
  return { dealer, hands, upcard: deck[20]!, phase: "order", turn: (dealer + 1) % 4, passes: 0, trump: null, maker: null, alone: false, trick: [], tricks: [0, 0, 0, 0], lastTrick: null };
}

export const partner = (seat: number) => (seat + 2) % 4;
export const team = (seat: number) => seat % 2;
/** The partner sitting out, if the maker went alone. */
export const sittingOut = (d: EuchreDeal) => (d.alone && d.maker !== null ? partner(d.maker) : null);

function nextSeat(d: EuchreDeal, seat: number): number {
  let s = (seat + 1) % 4;
  if (s === sittingOut(d)) s = (s + 1) % 4;
  return s;
}

function startPlay(d: EuchreDeal): EuchreDeal {
  const hands = d.hands.map((h) => sortEuchre(h, d.trump));
  let first = (d.dealer + 1) % 4;
  if (first === sittingOut(d)) first = (first + 1) % 4;
  return { ...d, hands, phase: "play", turn: first };
}

/** First round: order the upcard up (making its suit trump) or pass. */
export function orderUp(d: EuchreDeal, alone = false): EuchreDeal {
  if (d.phase !== "order") throw new Error("Not now");
  const hands = d.hands.map((h, i) => (i === d.dealer ? [...h, d.upcard] : h));
  return { ...d, hands, trump: d.upcard.suit, maker: d.turn, alone, phase: "discard", turn: d.dealer };
}

export function passBid(d: EuchreDeal): EuchreDeal {
  if (d.phase === "order") {
    if (d.passes === 3) return { ...d, phase: "name", passes: 0, turn: (d.dealer + 1) % 4 };
    return { ...d, passes: d.passes + 1, turn: (d.turn + 1) % 4 };
  }
  if (d.phase === "name") {
    if (d.turn === d.dealer) throw new Error("The dealer must name a suit");
    return { ...d, passes: d.passes + 1, turn: (d.turn + 1) % 4 };
  }
  throw new Error("Not bidding");
}

/** Second round: name a suit other than the turned-down one. */
export function nameTrump(d: EuchreDeal, suit: Suit, alone = false): EuchreDeal {
  if (d.phase !== "name" || suit === d.upcard.suit) throw new Error("Name another suit");
  return startPlay({ ...d, trump: suit, maker: d.turn, alone });
}

/** The dealer, having picked up the upcard, discards one card. */
export function dealerDiscard(d: EuchreDeal, card: SuitCard): EuchreDeal {
  if (d.phase !== "discard") throw new Error("Not now");
  const hands = d.hands.map((h, i) => (i === d.dealer ? h.filter((c) => c.id !== card.id) : h));
  if (hands[d.dealer]!.length !== 5) throw new Error("Not your card");
  return startPlay({ ...d, hands });
}

export function euchrePlayable(d: EuchreDeal): SuitCard[] {
  if (d.phase !== "play") return [];
  const hand = d.hands[d.turn]!;
  if (!d.trick.length) return hand.slice();
  const led = suitOf(d.trick[0]!.card, d.trump);
  const follow = hand.filter((c) => suitOf(c, d.trump) === led);
  return follow.length ? follow : hand.slice();
}

export function trickWinner(trick: readonly { seat: number; card: SuitCard }[], trump: Suit): number {
  const led = suitOf(trick[0]!.card, trump);
  return trick.reduce((best, p) => (power(p.card, trump, led) > power(best.card, trump, led) ? p : best)).seat;
}

export function playEuchre(d: EuchreDeal, card: SuitCard): EuchreDeal {
  if (!euchrePlayable(d).some((c) => c.id === card.id)) throw new Error("Follow suit");
  const hands = d.hands.map((h, i) => (i === d.turn ? h.filter((c) => c.id !== card.id) : h));
  const trick = [...d.trick, { seat: d.turn, card }];
  const players = d.alone ? 3 : 4;
  if (trick.length < players) return { ...d, hands, trick, turn: nextSeat(d, d.turn) };
  const w = trickWinner(trick, d.trump!);
  const tricks = d.tricks.map((n, i) => (i === w ? n + 1 : n));
  const done = tricks.reduce((a, b) => a + b, 0) === 5;
  return { ...d, hands, trick: [], lastTrick: trick, tricks, turn: w, phase: done ? "done" : "play" };
}

export interface EuchreScore {
  readonly team: number;
  readonly points: number;
  readonly label: string;
}

export function scoreEuchre(d: EuchreDeal): EuchreScore {
  const makers = team(d.maker!);
  const taken = d.tricks[makers]! + d.tricks[makers + 2]!;
  if (taken < 3) return { team: 1 - makers, points: 2, label: "Euchred" };
  if (taken === 5) return { team: makers, points: d.alone ? 4 : 2, label: d.alone ? "A march, alone" : "A march" };
  return { team: makers, points: 1, label: "Made it" };
}

/* ---------- Bots ---------- */

export type EuchreLevel = 1 | 2 | 3;

/** How strong a hand is with this suit as trump (about 3 tricks' worth is enough to call it). */
export function handStrength(hand: readonly SuitCard[], trump: Suit): number {
  let v = 0;
  for (const c of hand) {
    if (isRight(c, trump)) v += 1.25;
    else if (isLeft(c, trump)) v += 1.0;
    else if (c.suit === trump) v += c.rank === 1 ? 0.9 : c.rank === 13 ? 0.75 : 0.55;
    else if (c.rank === 1) v += 0.6;
    else if (c.rank === 13) v += 0.2;
  }
  const voids = SUITS.filter((s) => s !== trump && !hand.some((c) => suitOf(c, trump) === s)).length;
  return v + voids * 0.3;
}

export function euchreBotBid(d: EuchreDeal, level: EuchreLevel): { call: "pass" } | { call: "order"; alone: boolean } | { call: "name"; suit: Suit; alone: boolean } {
  const hand = d.hands[d.turn]!;
  const need = level === 1 ? 2.6 : 2.9;
  if (d.phase === "order") {
    const trump = d.upcard.suit;
    // The dealer gets the upcard; the dealer's partner gains from it too, the others give it away.
    const withUp = d.turn === d.dealer ? hand.concat(d.upcard) : hand;
    let v = handStrength(withUp, trump);
    if (d.turn !== d.dealer) v += team(d.turn) === team(d.dealer) ? 0.3 : -0.3;
    if (v >= need) return { call: "order", alone: level > 1 && v >= 4.6 };
    return { call: "pass" };
  }
  let best: { suit: Suit; v: number } | null = null;
  for (const s of SUITS) {
    if (s === d.upcard.suit) continue;
    const v = handStrength(hand, s);
    if (!best || v > best.v) best = { suit: s, v };
  }
  if (best && (best.v >= need || d.turn === d.dealer)) return { call: "name", suit: best.suit, alone: level > 1 && best.v >= 4.6 };
  return { call: "pass" };
}

/** The dealer's discard after picking up: the weakest card, shortening a side suit if possible. */
export function euchreBotDiscard(d: EuchreDeal): SuitCard {
  const hand = d.hands[d.dealer]!;
  const trump = d.trump!;
  const value = (c: SuitCard) => {
    if (suitOf(c, trump) === trump) return 1000 + power(c, trump, trump);
    if (c.rank === 1) return 500;
    const count = hand.filter((x) => suitOf(x, trump) === c.suit).length;
    return count * 20 + c.rank;
  };
  return hand.slice().sort((a, b) => value(a) - value(b))[0]!;
}

export function euchreBotPlay(d: EuchreDeal, level: EuchreLevel, rng: Rng): SuitCard {
  const options = euchrePlayable(d);
  const trump = d.trump!;
  if (level === 1 && rng() < 0.3) return options[Math.floor(rng() * options.length)]!;
  const me = d.turn;
  const led = d.trick.length ? suitOf(d.trick[0]!.card, trump) : null;
  const rankIn = (c: SuitCard) => power(c, trump, led ?? suitOf(c, trump));
  const low = (cs: SuitCard[]) => cs.slice().sort((a, b) => (suitOf(a, trump) === trump ? 1 : 0) - (suitOf(b, trump) === trump ? 1 : 0) || rankIn(a) - rankIn(b))[0]!;
  const high = (cs: SuitCard[]) => cs.slice().sort((a, b) => rankIn(b) - rankIn(a))[0]!;
  if (!d.trick.length) {
    const makers = team(d.maker!) === team(me);
    const trumps = options.filter((c) => suitOf(c, trump) === trump);
    // The makers draw trumps with the right bower; others lead off-suit aces.
    if (makers && trumps.some((c) => isRight(c, trump))) return trumps.find((c) => isRight(c, trump))!;
    const aces = options.filter((c) => c.rank === 1 && suitOf(c, trump) !== trump);
    if (aces.length) return aces[0]!;
    if (makers && trumps.length >= 2) return high(trumps);
    return low(options);
  }
  const current = trickWinner(d.trick, trump);
  const wins = (c: SuitCard) => trickWinner([...d.trick, { seat: me, card: c }], trump) === me;
  const players = d.alone ? 3 : 4;
  const last = d.trick.length === players - 1;
  if (team(current) === team(me) && (last || level === 3)) {
    // Partner's winning: don't waste a card unless they're likely to be beaten.
    const partnerCard = d.trick.find((p) => p.seat === current)!.card;
    if (last || power(partnerCard, trump, led!) >= 100 + 13 || (partnerCard.rank === 1 && suitOf(partnerCard, trump) === led)) return low(options);
  }
  const winners = options.filter(wins);
  if (winners.length) return winners.slice().sort((a, b) => rankIn(a) - rankIn(b))[0]!;
  return low(options);
}
