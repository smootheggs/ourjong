import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, Suit, SuitCard } from "@ourjong/cards";

/**
 * Skat, to the international rules (ISkO) without Ramsch: three players, a 32-card deck (7 to
 * ace), ten cards each and two in the skat.
 *
 * The auction: middlehand bids to forehand (who holds or passes), then rearhand bids to whoever
 * is left. The winner declares — after taking the skat and discarding two, or playing from hand —
 * a suit game (♦ 9, ♥ 10, ♠ 11, ♣ 12), a grand (24, only jacks are trump) or a null (23; from hand
 * 35, open 46, open from hand 59). In suit games and grands the four jacks are the top trumps
 * (♣ ♠ ♥ ♦), then A 10 K Q 9 8 7 of the trump suit.
 *
 * The declarer needs 61 of the 120 card points (A 11, 10 10, K 4, Q 3, J 2). A game's value is its
 * base times the multiplier: matadors (top trumps held, or missing, in an unbroken run) + 1, + 1
 * from hand, + 1 for schneider (90 points, or 30 or fewer for the declarer), + 1 for schwarz (every
 * trick). A won game scores its value; a lost one minus twice it. Bidding more than the game turns
 * out to be worth loses it (overbid). A null is won by taking no trick at all.
 */
export const SKAT_RANKS = [7, 8, 9, 10, 11, 12, 13, 1] as const;
export const POINTS: Record<number, number> = { 1: 11, 10: 10, 13: 4, 12: 3, 11: 2 };
export const cardPoints = (c: SuitCard) => POINTS[c.rank] ?? 0;
const JACK_ORDER: Suit[] = ["diamonds", "hearts", "spades", "clubs"];
export const SUIT_BASE: Record<Suit, number> = { diamonds: 9, hearts: 10, spades: 11, clubs: 12 };

export type SkatGame = { readonly kind: "suit"; readonly suit: Suit } | { readonly kind: "grand" } | { readonly kind: "null"; readonly ouvert: boolean };

/** Every value a bid can name, from 18 up. */
export const BID_VALUES: readonly number[] = (() => {
  const v = new Set<number>([23, 35, 46, 59]);
  for (const b of [9, 10, 11, 12]) for (let m = 2; m <= 18; m++) v.add(b * m);
  for (let m = 2; m <= 7; m++) v.add(24 * m);
  return [...v].filter((x) => x >= 18).sort((a, b) => a - b);
})();
export const nextBid = (after: number) => BID_VALUES.find((v) => v > after) ?? null;

export const isTrump = (c: SuitCard, g: SkatGame) => g.kind !== "null" && (c.rank === 11 || (g.kind === "suit" && c.suit === g.suit));
/** The suit a card belongs to for following: "trump" for trumps. */
export const effectiveSuit = (c: SuitCard, g: SkatGame): Suit | "trump" => (isTrump(c, g) ? "trump" : c.suit);

/** A card's strength within its own effective suit (and trumps over all). */
export function strength(c: SuitCard, g: SkatGame): number {
  if (g.kind === "null") return [7, 8, 9, 10, 11, 12, 13, 1].indexOf(c.rank);
  const plain = [7, 8, 9, 12, 13, 10, 1].indexOf(c.rank); // 7 8 9 Q K 10 A
  if (c.rank === 11) return 100 + JACK_ORDER.indexOf(c.suit);
  return isTrump(c, g) ? 50 + plain : plain;
}

export const sortSkat = (cards: readonly SuitCard[], g: SkatGame | null = null) => {
  const game: SkatGame = g ?? { kind: "grand" };
  const suitIdx = (c: SuitCard) => (isTrump(c, game) ? -1 : ["clubs", "spades", "hearts", "diamonds"].indexOf(c.suit));
  return cards.slice().sort((a, b) => suitIdx(a) - suitIdx(b) || strength(b, game) - strength(a, game));
};

export function skatDeck(): SuitCard[] {
  return (makeDeck({ without: [2, 3, 4, 5, 6] }) as SuitCard[]).map((c, i) => ({ ...c, id: i }));
}

export interface Auction {
  /** Stage 1: middlehand asks forehand; stage 2: rearhand asks the survivor; stage 3: forehand may play at 18 if nobody bid. */
  readonly stage: 1 | 2 | 3;
  readonly asker: number;
  readonly listener: number;
  readonly value: number;
  /** Whose decision it is now: the asker (to bid or pass) or the listener (to hold or pass). */
  readonly waiting: "asker" | "listener";
}

export interface SkatDeal {
  readonly dealer: number;
  readonly hands: readonly (readonly SuitCard[])[];
  readonly skat: readonly SuitCard[];
  readonly phase: "bid" | "skat" | "discard" | "declare" | "play" | "done" | "passed";
  readonly auction: Auction;
  readonly declarer: number | null;
  readonly bid: number;
  readonly hand: boolean;
  readonly game: SkatGame | null;
  /** The two cards put away (or the untouched skat, for a hand game). */
  readonly discard: readonly SuitCard[];
  /** The declarer's twelve cards at the declaration (hand and skat), for the matadors. */
  readonly declarerCards: readonly SuitCard[];
  readonly turn: number;
  readonly trick: readonly { readonly seat: number; readonly card: SuitCard }[];
  readonly leader: number;
  readonly won: readonly (readonly SuitCard[])[];
  readonly tricksWon: readonly number[];
  readonly lastTrick: readonly { readonly seat: number; readonly card: SuitCard }[] | null;
}

export const forehand = (dealer: number) => (dealer + 1) % 3;
export const middlehand = (dealer: number) => (dealer + 2) % 3;
export const rearhand = (dealer: number) => dealer;

export function dealSkat(dealer: number, rng: Rng): SkatDeal {
  const deck = shuffle(skatDeck(), rng) as SuitCard[];
  // Dealt 3, skat 2, 4, 3 as at the table; the result is the same as any fair deal.
  const hands = [0, 1, 2].map((p) => sortSkat(deck.slice(p * 10, p * 10 + 10)));
  const skat = deck.slice(30, 32);
  const fh = forehand(dealer);
  return {
    dealer,
    hands,
    skat,
    phase: "bid",
    auction: { stage: 1, asker: middlehand(dealer), listener: fh, value: 0, waiting: "asker" },
    declarer: null,
    bid: 0,
    hand: false,
    game: null,
    discard: [],
    declarerCards: [],
    turn: middlehand(dealer),
    trick: [],
    leader: fh,
    won: [[], [], []],
    tricksWon: [0, 0, 0],
    lastTrick: null,
  };
}

/** Whose decision it is in the auction. */
export const auctionTurn = (d: SkatDeal) => (d.auction.waiting === "asker" ? d.auction.asker : d.auction.listener);

function winAuction(d: SkatDeal, seat: number, value: number): SkatDeal {
  return { ...d, phase: "skat", declarer: seat, bid: value, turn: seat };
}

/** The asker bids the next value (or a higher one). */
export function bidUp(d: SkatDeal, value?: number): SkatDeal {
  const a = d.auction;
  if (d.phase !== "bid" || a.waiting !== "asker" || a.stage === 3) throw new Error("Not your bid");
  const v = value ?? nextBid(a.value)!;
  if (!BID_VALUES.includes(v) || v <= a.value) throw new Error("Bid higher");
  return { ...d, auction: { ...a, value: v, waiting: "listener" }, turn: a.listener };
}

/** The listener holds the bid. */
export function hold(d: SkatDeal): SkatDeal {
  const a = d.auction;
  if (d.phase !== "bid" || a.waiting !== "listener") throw new Error("Nothing to hold");
  if (a.stage === 3) return winAuction(d, a.listener, 18);
  return { ...d, auction: { ...a, waiting: "asker" }, turn: a.asker };
}

/** Passing: the other player in this stage stays in; the next stage begins, or the auction ends. */
export function passBid(d: SkatDeal): SkatDeal {
  const a = d.auction;
  if (d.phase !== "bid") throw new Error("Not bidding");
  if (a.stage === 3) return { ...d, phase: "passed" }; // nobody wants to play: deal again
  const survivor = a.waiting === "asker" ? a.listener : a.asker;
  if (a.stage === 1) {
    const rh = rearhand(d.dealer);
    return { ...d, auction: { stage: 2, asker: rh, listener: survivor, value: a.value, waiting: "asker" }, turn: rh };
  }
  // Stage 2 over: the survivor plays — unless nobody bid at all, when forehand may play at 18.
  if (a.value === 0) {
    const fh = forehand(d.dealer);
    if (survivor === fh) return { ...d, auction: { stage: 3, asker: fh, listener: fh, value: 0, waiting: "listener" }, turn: fh };
    return winAuction(d, survivor, 18);
  }
  return winAuction(d, survivor, a.value);
}

/** The declarer picks up the skat (then discards two) or plays from hand. */
export function takeSkat(d: SkatDeal, pickUp: boolean): SkatDeal {
  if (d.phase !== "skat" || d.declarer === null) throw new Error("Not now");
  if (!pickUp) return { ...d, phase: "declare", hand: true, discard: d.skat };
  const hands = d.hands.map((h, i) => (i === d.declarer ? sortSkat([...h, ...d.skat]) : h));
  return { ...d, hands, phase: "discard", hand: false };
}

export function putAway(d: SkatDeal, cards: readonly SuitCard[]): SkatDeal {
  if (d.phase !== "discard" || cards.length !== 2 || d.declarer === null) throw new Error("Put two cards away");
  const ids = new Set(cards.map((c) => c.id));
  if (ids.size !== 2) throw new Error("Put two different cards away");
  const mine = d.hands[d.declarer]!;
  if (!cards.every((c) => mine.some((m) => m.id === c.id))) throw new Error("Not your cards");
  return { ...d, hands: d.hands.map((h, i) => (i === d.declarer ? h.filter((c) => !ids.has(c.id)) : h)), discard: cards.slice(), phase: "declare" };
}

export function declare(d: SkatDeal, game: SkatGame): SkatDeal {
  if (d.phase !== "declare") throw new Error("Not now");
  const fh = forehand(d.dealer);
  const declarerCards = [...d.hands[d.declarer!]!, ...d.discard];
  return { ...d, game, declarerCards, phase: "play", hands: d.hands.map((h) => sortSkat(h, game)), turn: fh, leader: fh };
}

export function skatPlayable(d: SkatDeal): SuitCard[] {
  if (d.phase !== "play" || !d.game) return [];
  const hand = d.hands[d.turn]!;
  const lead = d.trick[0];
  if (!lead) return hand.slice();
  const suit = effectiveSuit(lead.card, d.game);
  const follow = hand.filter((c) => effectiveSuit(c, d.game!) === suit);
  return follow.length ? follow : hand.slice();
}

export function skatTrickWinner(trick: readonly { seat: number; card: SuitCard }[], g: SkatGame): number {
  let best = trick[0]!;
  for (const p of trick.slice(1)) {
    const s = effectiveSuit(p.card, g);
    const bs = effectiveSuit(best.card, g);
    if (s === bs ? strength(p.card, g) > strength(best.card, g) : s === "trump" && bs !== "trump") best = p;
  }
  return best.seat;
}

export function skatPlay(d: SkatDeal, card: SuitCard): SkatDeal {
  if (!skatPlayable(d).some((c) => c.id === card.id)) throw new Error("Can't play that");
  const hands = d.hands.map((h, i) => (i === d.turn ? h.filter((c) => c.id !== card.id) : h));
  const trick = [...d.trick, { seat: d.turn, card }];
  if (trick.length < 3) return { ...d, hands, trick, turn: (d.turn + 1) % 3 };
  const w = skatTrickWinner(trick, d.game!);
  const won = d.won.map((cards, i) => (i === w ? [...cards, ...trick.map((t) => t.card)] : cards));
  const tricksWon = d.tricksWon.map((n, i) => (i === w ? n + 1 : n));
  // A null is lost the moment the declarer takes a trick.
  const nullLost = d.game!.kind === "null" && w === d.declarer;
  const over = hands.every((h) => h.length === 0) || nullLost;
  return { ...d, hands, trick: [], lastTrick: trick, won, tricksWon, turn: w, leader: w, phase: over ? "done" : "play" };
}

/** The matadors: an unbroken run of top trumps held (with) or missing (without), counted over hand and skat. */
export function matadors(cards: readonly SuitCard[], g: SkatGame): number {
  if (g.kind === "null") return 0;
  const order: { suit: Suit; rank: number }[] = [...JACK_ORDER].reverse().map((suit) => ({ suit, rank: 11 }));
  if (g.kind === "suit") for (const rank of [1, 10, 13, 12, 9, 8, 7]) order.push({ suit: g.suit, rank });
  const has = (o: { suit: Suit; rank: number }) => cards.some((c) => c.suit === o.suit && c.rank === o.rank);
  const withTop = has(order[0]!);
  let n = 0;
  while (n < order.length && has(order[n]!) === withTop) n++;
  return n;
}

export function baseValue(g: SkatGame, hand: boolean): number {
  if (g.kind === "null") return g.ouvert ? (hand ? 59 : 46) : hand ? 35 : 23;
  return g.kind === "grand" ? 24 : SUIT_BASE[g.suit];
}

export interface SkatResult {
  readonly won: boolean;
  readonly value: number;
  /** The declarer's score for the deal: the value, or minus twice it. */
  readonly score: number;
  readonly points: number;
  readonly overbid: boolean;
  readonly schneider: boolean;
  readonly schwarz: boolean;
  readonly matadors: number;
  readonly multiplier: number;
}

export function skatResult(d: SkatDeal): SkatResult {
  const g = d.game!;
  const decl = d.declarer!;
  const cards = [...(d.won[decl] ?? []), ...d.discard];
  const points = cards.reduce((n, c) => n + cardPoints(c), 0);
  const base = baseValue(g, d.hand);
  if (g.kind === "null") {
    const won = d.tricksWon[decl] === 0;
    const overbid = base < d.bid;
    const value = overbid ? Math.ceil(d.bid / base) * base : base;
    const ok = won && !overbid;
    return { won: ok, value, score: ok ? value : -2 * value, points, overbid, schneider: false, schwarz: false, matadors: 0, multiplier: 1 };
  }
  const tricks = d.tricksWon[decl]!;
  const schwarz = tricks === 10 || tricks === 0;
  const schneider = points >= 90 || points <= 30;
  // Matadors over the declarer's twelve cards: what was dealt plus the skat.
  const m = matadors(d.declarerCards, g);
  const multiplier = m + 1 + (d.hand ? 1 : 0) + (schneider ? 1 : 0) + (schwarz ? 1 : 0);
  let value = base * multiplier;
  const overbid = value < d.bid;
  if (overbid) value = Math.ceil(d.bid / base) * base;
  const won = points >= 61 && !overbid;
  return { won, value, score: won ? value : -2 * value, points, overbid, schneider, schwarz, matadors: m, multiplier };
}

/* ---------- Bots ---------- */

export type SkatLevel = 1 | 2 | 3;

/** The best game a hand (of ten, before the skat) can declare, and what it is worth: the bot's bidding limit. */
export function bestGame(hand: readonly SuitCard[], level: SkatLevel): { game: SkatGame; value: number } | null {
  const jacks = hand.filter((c) => c.rank === 11);
  const aces = hand.filter((c) => c.rank === 1).length;
  const tens = hand.filter((c) => c.rank === 10).length;
  let best: { game: SkatGame; value: number; strength: number } | null = null;
  const consider = (game: SkatGame, strengthScore: number, need: number) => {
    if (strengthScore < need) return;
    const m = matadors(hand, game);
    const value = baseValue(game, false) * (m + 1);
    if (!best || value > best.value) best = { game, value, strength: strengthScore };
  };
  // Suit games: trumps held, jacks counted extra, side aces.
  for (const suit of ["diamonds", "hearts", "spades", "clubs"] as Suit[]) {
    const trumps = hand.filter((c) => c.rank === 11 || c.suit === suit);
    const score = trumps.length + jacks.length * 0.6 + aces * 0.6 + tens * 0.25 - (jacks.length === 0 ? 1.5 : 0);
    consider({ kind: "suit", suit }, score, level === 1 ? 6.2 : 6.8);
  }
  // A grand: three or four jacks and aces.
  const grandScore = jacks.length * 1.4 + aces * 1.1 + tens * 0.5;
  consider({ kind: "grand" }, grandScore, level === 1 ? 6 : 6.6);
  // A null: no card above a 10 that isn't backed by lower ones in its suit.
  let nullOk = true;
  for (const suit of ["diamonds", "hearts", "spades", "clubs"] as Suit[]) {
    const ranks = hand
      .filter((c) => c.suit === suit)
      .map((c) => [7, 8, 9, 10, 11, 12, 13, 1].indexOf(c.rank))
      .sort((a, b) => a - b);
    ranks.forEach((r, i) => {
      if (r > i * 2 + 1) nullOk = false;
    });
  }
  if (nullOk && level > 1) {
    const value = 23;
    if (!best || (best as { value: number }).value < value) best = { game: { kind: "null", ouvert: false }, value, strength: 0 };
  }
  return best ? { game: (best as { game: SkatGame }).game, value: (best as { value: number }).value } : null;
}

/** The bot's auction decision. */
export function skatBotBid(d: SkatDeal, level: SkatLevel): "bid" | "hold" | "pass" {
  const seat = auctionTurn(d);
  const limit = bestGame(d.hands[seat]!, level)?.value ?? 0;
  const a = d.auction;
  if (a.waiting === "listener") return (a.stage === 3 ? 18 : a.value) <= limit ? "hold" : "pass";
  const next = nextBid(a.value)!;
  return next <= limit ? "bid" : "pass";
}

/** The bot as declarer: pick up the skat (always, bar a very strong hand), put away two, and declare. */
export function skatBotDeclare(d: SkatDeal, level: SkatLevel): { pickUp: boolean; discard?: SuitCard[]; game: SkatGame } {
  const seat = d.declarer!;
  const twelve = [...d.hands[seat]!, ...d.skat];
  // Choose the game on all twelve cards, then put away the two worst for it.
  const choice = bestGame(twelve, level)?.game ?? { kind: "suit", suit: longestSuit(twelve) };
  const game = choice;
  const keep = (c: SuitCard) => (isTrump(c, game) ? 100 : 0) + (c.rank === 1 ? 50 : 0) + (game.kind === "null" ? -strength(c, game) * 5 : 0);
  const shortFirst = (c: SuitCard) => twelve.filter((x) => !isTrump(x, game) && x.suit === c.suit).length;
  const discard = twelve
    .slice()
    .sort((a, b) => keep(a) - keep(b) || shortFirst(a) - shortFirst(b) || cardPoints(b) - cardPoints(a))
    .slice(0, 2);
  return { pickUp: true, discard, game };
}

function longestSuit(cards: readonly SuitCard[]): Suit {
  const suits: Suit[] = ["clubs", "spades", "hearts", "diamonds"];
  return suits.sort((a, b) => cards.filter((c) => c.suit === b && c.rank !== 11).length - cards.filter((c) => c.suit === a && c.rank !== 11).length)[0]!;
}

/** The bot's card in play. */
export function skatBotPlay(d: SkatDeal, level: SkatLevel, rng: Rng): SuitCard {
  const g = d.game!;
  const options = skatPlayable(d);
  const me = d.turn;
  if (level === 1 && rng() < 0.25) return options[Math.floor(rng() * options.length)]!;
  const declarer = me === d.declarer;
  const lowest = (cs: SuitCard[]) => cs.slice().sort((a, b) => cardPoints(a) - cardPoints(b) || strength(a, g) - strength(b, g))[0]!;
  const highest = (cs: SuitCard[]) => cs.slice().sort((a, b) => strength(b, g) - strength(a, g))[0]!;
  const wins = (c: SuitCard) => skatTrickWinner([...d.trick, { seat: me, card: c }], g) === me;
  if (g.kind === "null") {
    if (declarer) {
      // Duck as high as is still safe.
      const losers = options.filter((c) => d.trick.length > 0 && !wins(c));
      return losers.length ? highest(losers) : lowest(options);
    }
    return lowest(options);
  }
  if (d.trick.length === 0) {
    if (declarer) {
      const trumps = options.filter((c) => isTrump(c, g));
      if (trumps.length >= 2) return highest(trumps);
    }
    const aces = options.filter((c) => c.rank === 1 && !isTrump(c, g));
    if (aces.length) return aces[0]!;
    return lowest(options);
  }
  const current = skatTrickWinner(d.trick, g);
  const friendWinning = !declarer && current !== d.declarer;
  if (friendWinning) {
    // Partner has it: give them points (an ace or ten, if it won't be over-trumped by the declarer still to play).
    const declarerStillToPlay = d.trick.length === 1 && (me + 1) % 3 === d.declarer;
    const rich = options.filter((c) => cardPoints(c) >= 10 && !isTrump(c, g));
    if (!declarerStillToPlay && rich.length) return rich[0]!;
    return lowest(options);
  }
  const winners = options.filter(wins);
  if (winners.length) return winners.slice().sort((a, b) => strength(a, g) - strength(b, g))[0]!;
  return lowest(options);
}
