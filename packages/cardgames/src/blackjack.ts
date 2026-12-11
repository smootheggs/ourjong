import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, SuitCard } from "@ourjong/cards";

/**
 * Blackjack against the dealer, as most casinos deal it: a six-deck shoe reshuffled at the cut
 * card, the dealer peeks for blackjack under an ace or ten, stands on soft 17 (or hits it, an
 * option), blackjack pays 3 to 2, insurance 2 to 1. Double on any first two cards (after a split
 * too), split pairs up to four hands, split aces take one card each.
 *
 * The table is plain data; every action returns a new one.
 */
export type BjPhase = "bet" | "insurance" | "play" | "settled";

export interface BjHand {
  readonly cards: readonly SuitCard[];
  readonly bet: number;
  readonly doubled: boolean;
  /** Split from aces: one card only. */
  readonly splitAces: boolean;
  readonly fromSplit: boolean;
  readonly done: boolean;
}

export type BjOutcome = "blackjack" | "win" | "push" | "lose" | "bust";

export interface BjRules {
  readonly decks: number;
  readonly hitSoft17: boolean;
}

export interface BjTable {
  readonly rules: BjRules;
  readonly shoe: readonly SuitCard[];
  /** Reshuffle once the shoe is this short (the cut card, about three quarters in). */
  readonly cut: number;
  readonly bankroll: number;
  readonly phase: BjPhase;
  readonly hands: readonly BjHand[];
  readonly active: number;
  readonly dealer: readonly SuitCard[];
  /** The dealer's hole card is face down until the hands are played. */
  readonly holeShown: boolean;
  readonly insurance: number;
  readonly outcomes: readonly BjOutcome[];
  /** Net chips won or lost on the hand just settled. */
  readonly net: number;
  readonly lastBet: number;
}

export const DEFAULT_RULES: BjRules = { decks: 6, hitSoft17: false };

/** A new shoe: `decks` decks shuffled together, every card with its own id. */
function freshShoe(rules: BjRules, rng: Rng): SuitCard[] {
  const cards = Array.from({ length: rules.decks }, (_, d) => (makeDeck() as SuitCard[]).map((c) => ({ ...c, id: c.id + d * 52 }))).flat();
  return shuffle(cards, rng) as SuitCard[];
}

export function newTable(bankroll: number, rng: Rng, rules: BjRules = DEFAULT_RULES): BjTable {
  const shoe = freshShoe(rules, rng);
  return { rules, shoe, cut: Math.floor(shoe.length * 0.25), bankroll, phase: "bet", hands: [], active: 0, dealer: [], holeShown: false, insurance: 0, outcomes: [], net: 0, lastBet: 0 };
}

/** A hand's best total and whether an ace is still counted as 11 (soft). */
export function handValue(cards: readonly SuitCard[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += c.rank === 1 ? 11 : Math.min(c.rank, 10);
    if (c.rank === 1) aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export const isBlackjack = (cards: readonly SuitCard[]) => cards.length === 2 && handValue(cards).total === 21;
const tenValue = (c: SuitCard) => Math.min(c.rank, 10);

function draw(t: BjTable, rng: Rng): { card: SuitCard; shoe: SuitCard[] } {
  let shoe = t.shoe.slice();
  if (shoe.length === 0) shoe = freshShoe(t.rules, rng);
  const card = shoe.pop()!;
  return { card, shoe };
}

/** Bets and deals: two cards each, the dealer's second face down. */
export function deal(t: BjTable, bet: number, rng: Rng): BjTable {
  if (t.phase !== "bet" && t.phase !== "settled") throw new Error("Not time to bet");
  if (!(bet > 0) || bet > t.bankroll) throw new Error("Bad bet");
  // Reshuffle at the cut card, between rounds.
  let shoe = t.shoe.length <= t.cut ? freshShoe(t.rules, rng) : t.shoe.slice();
  const take = () => {
    if (shoe.length === 0) shoe = freshShoe(t.rules, rng);
    return shoe.pop()!;
  };
  const p1 = take();
  const d1 = take();
  const p2 = take();
  const d2 = take();
  const hand: BjHand = { cards: [p1, p2], bet, doubled: false, splitAces: false, fromSplit: false, done: false };
  let next: BjTable = { ...t, shoe, bankroll: t.bankroll - bet, phase: "play", hands: [hand], active: 0, dealer: [d1, d2], holeShown: false, insurance: 0, outcomes: [], net: 0, lastBet: bet };
  if (d1.rank === 1) return { ...next, phase: "insurance" };
  next = peek(next);
  return next;
}

/** The dealer checks under a ten (or, after insurance, an ace) for blackjack; and a player blackjack stands at once. */
function peek(t: BjTable): BjTable {
  if (isBlackjack(t.dealer)) return settle({ ...t, holeShown: true, hands: t.hands.map((h) => ({ ...h, done: true })) });
  if (isBlackjack(t.hands[0]!.cards)) return settle({ ...t, holeShown: true, hands: t.hands.map((h) => ({ ...h, done: true })) });
  return { ...t, phase: "play" };
}

/** Insurance, offered when the dealer shows an ace: half the bet, paying 2 to 1 if the dealer has blackjack. */
export function insure(t: BjTable, take: boolean): BjTable {
  if (t.phase !== "insurance") return t;
  const cost = take ? Math.min(Math.floor(t.hands[0]!.bet / 2), t.bankroll) : 0;
  return peek({ ...t, bankroll: t.bankroll - cost, insurance: cost });
}

const current = (t: BjTable) => t.hands[t.active];

export function canDouble(t: BjTable): boolean {
  const h = current(t);
  return t.phase === "play" && !!h && !h.done && h.cards.length === 2 && !h.splitAces && t.bankroll >= h.bet;
}

export function canSplit(t: BjTable): boolean {
  const h = current(t);
  return t.phase === "play" && !!h && !h.done && h.cards.length === 2 && tenValue(h.cards[0]!) === tenValue(h.cards[1]!) && t.hands.length < 4 && t.bankroll >= h.bet && !h.splitAces;
}

function replaceHand(t: BjTable, h: BjHand): BjTable {
  return { ...t, hands: t.hands.map((x, i) => (i === t.active ? h : x)) };
}

/** Moves to the next unfinished hand, or lets the dealer play. */
function advance(t: BjTable, rng: Rng): BjTable {
  const next = t.hands.findIndex((h) => !h.done);
  if (next >= 0) return { ...t, active: next };
  return dealerPlays(t, rng);
}

export function hit(t: BjTable, rng: Rng): BjTable {
  const h = current(t);
  if (t.phase !== "play" || !h || h.done) return t;
  const { card, shoe } = draw(t, rng);
  const cards = [...h.cards, card];
  const total = handValue(cards).total;
  return advance(replaceHand({ ...t, shoe }, { ...h, cards, done: total >= 21 }), rng);
}

export function stand(t: BjTable, rng: Rng): BjTable {
  const h = current(t);
  if (t.phase !== "play" || !h) return t;
  return advance(replaceHand(t, { ...h, done: true }), rng);
}

export function double(t: BjTable, rng: Rng): BjTable {
  if (!canDouble(t)) return t;
  const h = current(t)!;
  const { card, shoe } = draw(t, rng);
  return advance(replaceHand({ ...t, shoe, bankroll: t.bankroll - h.bet }, { ...h, cards: [...h.cards, card], bet: h.bet * 2, doubled: true, done: true }), rng);
}

export function split(t: BjTable, rng: Rng): BjTable {
  if (!canSplit(t)) return t;
  const h = current(t)!;
  const aces = h.cards[0]!.rank === 1;
  let shoe = t.shoe;
  const deal1 = draw({ ...t, shoe }, rng);
  shoe = deal1.shoe;
  const deal2 = draw({ ...t, shoe }, rng);
  shoe = deal2.shoe;
  const a: BjHand = { cards: [h.cards[0]!, deal1.card], bet: h.bet, doubled: false, splitAces: aces, fromSplit: true, done: aces || handValue([h.cards[0]!, deal1.card]).total === 21 };
  const b: BjHand = { cards: [h.cards[1]!, deal2.card], bet: h.bet, doubled: false, splitAces: aces, fromSplit: true, done: aces || handValue([h.cards[1]!, deal2.card]).total === 21 };
  const hands = [...t.hands.slice(0, t.active), a, b, ...t.hands.slice(t.active + 1)];
  const next: BjTable = { ...t, shoe, bankroll: t.bankroll - h.bet, hands };
  return a.done ? advance(next, rng) : next;
}

/** The dealer turns the hole card and draws to 17 (hitting soft 17 if the rules say so). */
function dealerPlays(t: BjTable, rng: Rng): BjTable {
  let shoe = t.shoe.slice();
  const dealer = t.dealer.slice();
  // With every hand bust the dealer needn't draw.
  const live = t.hands.some((h) => handValue(h.cards).total <= 21);
  for (;;) {
    if (!live) break;
    const v = handValue(dealer);
    if (v.total > 17 || (v.total === 17 && !(v.soft && t.rules.hitSoft17))) break;
    if (shoe.length === 0) shoe = freshShoe(t.rules, rng);
    dealer.push(shoe.pop()!);
  }
  return settle({ ...t, shoe, dealer, holeShown: true });
}

/** Pays every hand and the insurance. */
function settle(t: BjTable): BjTable {
  const dealer = handValue(t.dealer).total;
  const dealerBj = isBlackjack(t.dealer);
  let back = 0;
  const outcomes = t.hands.map((h): BjOutcome => {
    const v = handValue(h.cards).total;
    const natural = isBlackjack(h.cards) && !h.fromSplit && t.hands.length === 1;
    if (v > 21) return "bust";
    if (natural && !dealerBj) {
      back += h.bet + Math.floor((h.bet * 3) / 2);
      return "blackjack";
    }
    if (dealerBj) {
      if (natural) {
        back += h.bet;
        return "push";
      }
      return "lose";
    }
    if (dealer > 21 || v > dealer) {
      back += h.bet * 2;
      return "win";
    }
    if (v === dealer) {
      back += h.bet;
      return "push";
    }
    return "lose";
  });
  if (t.insurance > 0 && dealerBj) back += t.insurance * 3;
  const staked = t.hands.reduce((n, h) => n + h.bet, 0) + t.insurance;
  return { ...t, phase: "settled", holeShown: true, bankroll: t.bankroll + back, outcomes, net: back - staked, hands: t.hands.map((h) => ({ ...h, done: true })) };
}

export type BjAction = "hit" | "stand" | "double" | "split";

/**
 * Basic strategy for these rules (six decks, dealer stands on soft 17, double after split): the
 * coach's advice for the hand in play.
 */
export function basicStrategy(t: BjTable): BjAction | null {
  const h = current(t);
  if (t.phase !== "play" || !h || h.done) return null;
  const up = t.dealer[0]!.rank === 1 ? 11 : Math.min(t.dealer[0]!.rank, 10);
  const { total, soft } = handValue(h.cards);
  const dbl = canDouble(t);
  if (canSplit(t)) {
    const r = Math.min(h.cards[0]!.rank, 10);
    const pairSplit: Record<number, (u: number) => boolean> = {
      1: () => true,
      8: () => true,
      10: () => false,
      5: () => false,
      9: (u) => u !== 7 && u !== 10 && u !== 11,
      7: (u) => u <= 7,
      6: (u) => u <= 6,
      4: (u) => u === 5 || u === 6,
      3: (u) => u <= 7,
      2: (u) => u <= 7,
    };
    if (pairSplit[r]?.(up)) return "split";
  }
  if (soft) {
    if (total >= 20) return "stand";
    if (total === 19) return up === 6 && dbl ? "double" : "stand";
    if (total === 18) {
      if (up >= 2 && up <= 6) return dbl ? "double" : "stand";
      if (up === 7 || up === 8) return "stand";
      return "hit";
    }
    const doubleFrom: Record<number, number> = { 17: 3, 16: 4, 15: 4, 14: 5, 13: 5 };
    if (dbl && up >= (doubleFrom[total] ?? 99) && up <= 6) return "double";
    return "hit";
  }
  if (total >= 17) return "stand";
  if (total >= 13) return up <= 6 ? "stand" : "hit";
  if (total === 12) return up >= 4 && up <= 6 ? "stand" : "hit";
  if (total === 11) return dbl ? "double" : "hit";
  if (total === 10) return dbl && up <= 9 ? "double" : "hit";
  if (total === 9) return dbl && up >= 3 && up <= 6 ? "double" : "hit";
  return "hit";
}

export const cardsLeft = (t: BjTable) => t.shoe.length;
