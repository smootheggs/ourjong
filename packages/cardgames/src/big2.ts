import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, SuitCard } from "@ourjong/cards";

/**
 * Big 2 (鋤大D), as played in Hong Kong: four players, thirteen cards each. Twos are high, then
 * aces, down to threes; suits rank spades, hearts, clubs, diamonds (♠ ♥ ♣ ♦). The holder of the
 * 3♦ leads first and must play it. Play singles, pairs, triples or five-card hands; the next
 * player beats it with the same number of cards or passes. When everyone else passes, the last
 * player to play leads anything. The first out wins the deal.
 *
 * Five-card hands rank: straight < flush < full house < four of a kind (with any fifth card) <
 * straight flush. Straights run 3-4-5-6-7 up to 10-J-Q-K-A (no 2s, no wrapping) and compare by
 * their top card; flushes by their top card; full houses and fours by the set.
 *
 * Losers pay a point per card left, double with ten or more, triple holding all thirteen.
 */
export const SUIT_ORDER = { diamonds: 0, clubs: 1, hearts: 2, spades: 3 } as const;
/** 3 → 0 … K → 10, A → 11, 2 → 12. */
export const big2Rank = (c: SuitCard) => (c.rank === 1 ? 11 : c.rank === 2 ? 12 : c.rank - 3);
/** Every card's strength: rank first, suit second. */
export const big2Value = (c: SuitCard) => big2Rank(c) * 4 + SUIT_ORDER[c.suit];
export const sortBig2 = (cards: readonly SuitCard[]) => cards.slice().sort((a, b) => big2Value(a) - big2Value(b));

export type ComboKind = "single" | "pair" | "triple" | "straight" | "flush" | "full house" | "four of a kind" | "straight flush";
const FIVE_ORDER: ComboKind[] = ["straight", "flush", "full house", "four of a kind", "straight flush"];

export interface Combo {
  readonly kind: ComboKind;
  readonly cards: readonly SuitCard[];
  /** Compares combos of the same size: higher beats lower. */
  readonly key: number;
}

/** What a set of cards is, if it is anything playable. */
export function comboOf(cards: readonly SuitCard[]): Combo | null {
  const s = sortBig2(cards);
  const n = s.length;
  const top = s[n - 1];
  if (!top) return null;
  const sameRank = s.every((c) => c.rank === s[0]!.rank);
  if (n === 1) return { kind: "single", cards: s, key: big2Value(top) };
  if (n === 2 && sameRank) return { kind: "pair", cards: s, key: big2Value(top) };
  if (n === 3 && sameRank) return { kind: "triple", cards: s, key: big2Rank(top) };
  if (n !== 5) return null;
  const ranks = s.map(big2Rank);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const flush = s.every((c) => c.suit === s[0]!.suit);
  const straight = counts.size === 5 && ranks[4]! - ranks[0]! === 4 && ranks[4]! <= 11; // no 2s
  const five = (kind: ComboKind, main: number) => ({ kind, cards: s, key: FIVE_ORDER.indexOf(kind) * 1000 + main });
  if (straight && flush) return five("straight flush", big2Value(top));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (groups[0]![1] === 4) return five("four of a kind", groups[0]![0]);
  if (groups[0]![1] === 3 && groups[1]![1] === 2) return five("full house", groups[0]![0]);
  if (flush) return five("flush", big2Value(top));
  if (straight) return five("straight", big2Value(top));
  return null;
}

/** Does `play` beat `current` (or lead, when there is nothing to beat)? */
export function beats(play: Combo, current: Combo | null): boolean {
  if (!current) return true;
  return play.cards.length === current.cards.length && play.key > current.key;
}

/** Every playable combo in a hand (all singles, pairs, triples and five-card hands). */
export function allCombos(hand: readonly SuitCard[]): Combo[] {
  const s = sortBig2(hand);
  const out: Combo[] = [];
  const n = s.length;
  for (let i = 0; i < n; i++) out.push(comboOf([s[i]!])!);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const c = comboOf([s[i]!, s[j]!]);
      if (c) out.push(c);
      for (let k = j + 1; k < n; k++) {
        const t = comboOf([s[i]!, s[j]!, s[k]!]);
        if (t) out.push(t);
      }
    }
  if (n >= 5) {
    const idx = [0, 1, 2, 3, 4];
    for (;;) {
      const c = comboOf(idx.map((i) => s[i]!));
      if (c) out.push(c);
      let p = 4;
      while (p >= 0 && idx[p] === n - 5 + p) p--;
      if (p < 0) break;
      idx[p]!++;
      for (let q = p + 1; q < 5; q++) idx[q] = idx[q - 1]! + 1;
    }
  }
  return out;
}

export interface Big2Deal {
  readonly hands: readonly (readonly SuitCard[])[];
  readonly turn: number;
  /** The combo to beat, and who played it; null when the turn is a lead. */
  readonly current: { readonly combo: Combo; readonly by: number } | null;
  /** Consecutive passes since the last play. */
  readonly passes: number;
  readonly firstPlay: boolean;
  readonly winner: number | null;
  readonly log: readonly { readonly seat: number; readonly combo: Combo | null }[];
}

const isThreeOfDiamonds = (c: SuitCard) => c.rank === 3 && c.suit === "diamonds";

export function dealBig2(rng: Rng): Big2Deal {
  const deck = shuffle(makeDeck(), rng) as SuitCard[];
  const hands = [0, 1, 2, 3].map((p) => sortBig2(deck.slice(p * 13, p * 13 + 13)));
  const turn = hands.findIndex((h) => h.some(isThreeOfDiamonds));
  return { hands, turn, current: null, passes: 0, firstPlay: true, winner: null, log: [] };
}

/** Can the player to move play these cards? */
export function canPlay(deal: Big2Deal, cards: readonly SuitCard[]): Combo | null {
  if (deal.winner !== null) return null;
  const hand = deal.hands[deal.turn]!;
  if (new Set(cards.map((c) => c.id)).size !== cards.length) return null; // one card named twice
  if (!cards.every((c) => hand.some((h) => h.id === c.id))) return null;
  const combo = comboOf(cards);
  if (!combo) return null;
  if (deal.firstPlay && !cards.some(isThreeOfDiamonds)) return null;
  return beats(combo, deal.current?.combo ?? null) ? combo : null;
}

export function playCards(deal: Big2Deal, cards: readonly SuitCard[]): Big2Deal {
  const combo = canPlay(deal, cards);
  if (!combo) throw new Error("Not a legal play");
  const ids = new Set(cards.map((c) => c.id));
  const hands = deal.hands.map((h, i) => (i === deal.turn ? h.filter((c) => !ids.has(c.id)) : h));
  const out = hands[deal.turn]!.length === 0;
  return {
    ...deal,
    hands,
    current: { combo, by: deal.turn },
    passes: 0,
    firstPlay: false,
    winner: out ? deal.turn : null,
    turn: out ? deal.turn : (deal.turn + 1) % 4,
    log: [...deal.log, { seat: deal.turn, combo }],
  };
}

/** Passing is allowed except when leading. Three passes give the lead back to the last player. */
export function canPass(deal: Big2Deal): boolean {
  return deal.winner === null && deal.current !== null;
}

export function pass(deal: Big2Deal): Big2Deal {
  if (!canPass(deal)) throw new Error("You must lead");
  const passes = deal.passes + 1;
  const next = (deal.turn + 1) % 4;
  const log = [...deal.log, { seat: deal.turn, combo: null }];
  if (passes >= 3) return { ...deal, turn: deal.current!.by, current: null, passes: 0, log };
  return { ...deal, turn: next, passes, log };
}

/** Points each player loses for the cards left (the winner collects them all). */
export function scoreDeal(deal: Big2Deal): number[] {
  if (deal.winner === null) return [0, 0, 0, 0];
  const lost = deal.hands.map((h) => (h.length === 13 ? 39 : h.length >= 10 ? h.length * 2 : h.length));
  const total = lost.reduce((a, b) => a + b, 0);
  return lost.map((l, i) => (i === deal.winner ? total : -l));
}

/** The plays open to the player to move. */
export function legalCombos(deal: Big2Deal): Combo[] {
  const hand = deal.hands[deal.turn]!;
  return allCombos(hand).filter((c) => (!deal.firstPlay || c.cards.some(isThreeOfDiamonds)) && beats(c, deal.current?.combo ?? null));
}

export type Big2Level = 1 | 2 | 3;

/**
 * The bot's play (null to pass). It leads its weakest cards, prefers getting rid of five-card hands
 * and pairs, keeps 2s back unless someone is about to go out, and never breaks a pair or a
 * five-card hand just to play a single — at Expert, it also watches how many cards each player
 * holds.
 */
export function big2Bot(deal: Big2Deal, level: Big2Level, rng: Rng): readonly SuitCard[] | null {
  const options = legalCombos(deal);
  if (options.length === 0) return null;
  const me = deal.turn;
  const hand = deal.hands[me]!;
  const danger = deal.hands.some((h, i) => i !== me && h.length <= (level === 3 ? 2 : 1));
  // How much a combo costs: the strength of the cards spent, and the structures it breaks.
  const inPair = (c: SuitCard) => hand.filter((h) => h.rank === c.rank).length >= 2;
  const cost = (combo: Combo) => {
    let v = combo.cards.reduce((n, c) => n + big2Value(c), 0) / combo.cards.length;
    if (combo.cards.length === 1 && inPair(combo.cards[0]!)) v += 10;
    if (combo.cards.some((c) => c.rank === 2) && !danger) v += 12;
    return v;
  };
  if (level === 1 && rng() < 0.3 && deal.current) return null; // a novice passes too easily
  if (!deal.current) {
    // Leading: dump the biggest cheap structure first.
    const leads = options.slice().sort((a, b) => b.cards.length - a.cards.length || cost(a) - cost(b));
    const fives = leads.filter((c) => c.cards.length === 5 && cost(c) < 30);
    if (fives.length && level > 1) return fives[0]!.cards;
    const lowest = options.slice().sort((a, b) => cost(a) - cost(b))[0]!;
    // With a pair of the lowest card, lead the pair.
    const pair = options.find((c) => c.kind === "pair" && c.cards.some((x) => x.id === lowest.cards[0]!.id));
    if (pair && level > 1) return pair.cards;
    if (danger && level === 3) {
      // Someone is nearly out: lead what they can't easily beat (a pair or more, or the top single).
      const multi = options.filter((c) => c.cards.length > 1).sort((a, b) => cost(a) - cost(b))[0];
      if (multi) return multi.cards;
      return options.slice().sort((a, b) => b.key - a.key)[0]!.cards;
    }
    return lowest.cards;
  }
  // Following: the cheapest combo that beats; pass if it is too dear and nobody is close.
  const best = options.slice().sort((a, b) => cost(a) - cost(b))[0]!;
  if (!danger && cost(best) > 46 && hand.length > 4) return null;
  if (danger && level >= 2) return options.slice().sort((a, b) => b.key - a.key)[0]!.cards;
  return best.cards;
}
