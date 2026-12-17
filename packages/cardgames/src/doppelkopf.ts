import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, Suit, SuitCard } from "@ourjong/cards";

/**
 * Doppelkopf, by the German club rules without announcements or solos (bar the silent one):
 * four players, 48 cards (two of each 9 10 J Q K A), twelve each.
 *
 * Trumps, high to low: ♥10 (the Dulle), the queens ♣ ♠ ♥ ♦, the jacks ♣ ♠ ♥ ♦, then ♦A 10 K 9.
 * Plain suits: ♣ and ♠ A 10 K 9; ♥ A K 9. Of two equal cards, the first played wins. Follow suit
 * (trumps count as one suit) if you can.
 *
 * The two holders of the ♣ queens are Re; the others Kontra — nobody knows who's who until the
 * queens fall. Whoever holds both plays alone (a silent solo). Card points: A 11, 10 10, K 4, Q 3,
 * J 2 — 240 in all. Re wins with 121; Kontra with 120.
 *
 * The winners score 1, plus 1 each if the losers took under 90, under 60, under 30, or no trick;
 * plus 1 for beating Re. Extras go to the side that earns them: a Doppelkopf (a trick of 40 or
 * more), catching a fox (an opponent's ♦A), and Charlie (the ♣J taking the last trick). The losers'
 * extras come off the winners'. A soloist scores three times.
 */
export const POINTS: Record<number, number> = { 1: 11, 10: 10, 13: 4, 12: 3, 11: 2, 9: 0 };
export const cardPoints = (c: SuitCard) => POINTS[c.rank] ?? 0;

const TRUMP_ORDER: readonly [Suit, number][] = [
  ["hearts", 10],
  ["clubs", 12],
  ["spades", 12],
  ["hearts", 12],
  ["diamonds", 12],
  ["clubs", 11],
  ["spades", 11],
  ["hearts", 11],
  ["diamonds", 11],
  ["diamonds", 1],
  ["diamonds", 10],
  ["diamonds", 13],
  ["diamonds", 9],
];
const PLAIN_ORDER = [1, 10, 13, 9];

export const isTrump = (c: SuitCard) => TRUMP_ORDER.some(([s, r]) => s === c.suit && r === c.rank);
export const suitOf = (c: SuitCard): Suit | "trump" => (isTrump(c) ? "trump" : c.suit);
/** Higher is stronger; trumps above all plain cards. */
export function strength(c: SuitCard): number {
  const t = TRUMP_ORDER.findIndex(([s, r]) => s === c.suit && r === c.rank);
  if (t >= 0) return 100 - t;
  return 10 - PLAIN_ORDER.indexOf(c.rank);
}

export function doppelDeck(): SuitCard[] {
  return (makeDeck({ decks: 2, without: [2, 3, 4, 5, 6, 7, 8] }) as SuitCard[]).map((c, i) => ({ ...c, id: i }));
}

export function sortDoppel(cards: readonly SuitCard[]): SuitCard[] {
  const order = ["trump", "clubs", "spades", "hearts"];
  return cards.slice().sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || strength(b) - strength(a) || a.id - b.id);
}

export const isClubQueen = (c: SuitCard) => c.suit === "clubs" && c.rank === 12;

export interface DoppelDeal {
  readonly dealer: number;
  readonly hands: readonly (readonly SuitCard[])[];
  /** Re players (one for a silent solo). */
  readonly re: readonly number[];
  readonly turn: number;
  readonly trick: readonly { readonly seat: number; readonly card: SuitCard }[];
  readonly won: readonly (readonly { readonly seat: number; readonly card: SuitCard }[])[][];
  readonly lastTrick: readonly { readonly seat: number; readonly card: SuitCard }[] | null;
  readonly phase: "play" | "done";
  /** Club queens played so far, by seat: teams are revealed as they fall. */
  readonly revealed: readonly number[];
}

export function dealDoppel(dealer: number, rng: Rng): DoppelDeal {
  const deck = shuffle(doppelDeck(), rng) as SuitCard[];
  const hands = [0, 1, 2, 3].map((p) => sortDoppel(deck.slice(p * 12, p * 12 + 12)));
  const re = [0, 1, 2, 3].filter((p) => hands[p]!.some(isClubQueen));
  return { dealer, hands, re, turn: (dealer + 1) % 4, trick: [], won: [[], [], [], []], lastTrick: null, phase: "play", revealed: [] };
}

export const isRe = (d: DoppelDeal, seat: number) => d.re.includes(seat);
export const solo = (d: DoppelDeal) => d.re.length === 1;

export function doppelPlayable(d: DoppelDeal): SuitCard[] {
  if (d.phase !== "play") return [];
  const hand = d.hands[d.turn]!;
  if (!d.trick.length) return hand.slice();
  const led = suitOf(d.trick[0]!.card);
  const follow = hand.filter((c) => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

export function doppelTrickWinner(trick: readonly { seat: number; card: SuitCard }[]): number {
  const led = suitOf(trick[0]!.card);
  let best = trick[0]!;
  for (const p of trick.slice(1)) {
    const s = suitOf(p.card);
    const bs = suitOf(best.card);
    const better = s === bs ? strength(p.card) > strength(best.card) : s === "trump" && bs !== "trump" ? true : false;
    if (better && (s === led || s === "trump")) best = p;
  }
  return best.seat;
}

export function playDoppel(d: DoppelDeal, card: SuitCard): DoppelDeal {
  if (!doppelPlayable(d).some((c) => c.id === card.id)) throw new Error("Follow suit");
  const hands = d.hands.map((h, i) => (i === d.turn ? h.filter((c) => c.id !== card.id) : h));
  const trick = [...d.trick, { seat: d.turn, card }];
  const revealed = isClubQueen(card) ? [...d.revealed, d.turn] : d.revealed;
  if (trick.length < 4) return { ...d, hands, trick, revealed, turn: (d.turn + 1) % 4 };
  const w = doppelTrickWinner(trick);
  const won = d.won.map((ts, i) => (i === w ? [...ts, trick] : ts));
  const done = hands.every((h) => !h.length);
  return { ...d, hands, trick: [], lastTrick: trick, won, revealed, turn: w, phase: done ? "done" : "play" };
}

export interface DoppelResult {
  readonly rePoints: number;
  readonly reWon: boolean;
  /** What the winners score, line by line. */
  readonly lines: readonly string[];
  readonly value: number;
  /** Each seat's score for the deal. */
  readonly delta: readonly number[];
}

export function doppelResult(d: DoppelDeal): DoppelResult {
  const reTeam = (s: number) => isRe(d, s);
  const tricksOf = (re: boolean) => [0, 1, 2, 3].filter((s) => reTeam(s) === re).flatMap((s) => d.won[s]!);
  const pts = (ts: readonly (readonly { card: SuitCard }[])[]) => ts.flat().reduce((n, p) => n + cardPoints(p.card), 0);
  const rePoints = pts(tricksOf(true));
  const kontraPoints = 240 - rePoints;
  const reWon = rePoints >= 121;
  const losers = reWon ? kontraPoints : rePoints;
  const loserTricks = tricksOf(!reWon).length;
  const lines: string[] = [reWon ? "Re wins" : "Kontra wins"];
  let value = 1;
  if (losers < 90) {
    value++;
    lines.push("No 90");
  }
  if (losers < 60) {
    value++;
    lines.push("No 60");
  }
  if (losers < 30) {
    value++;
    lines.push("No 30");
  }
  if (loserTricks === 0) {
    value++;
    lines.push("Schwarz");
  }
  if (!reWon) {
    value++;
    lines.push("Against the queens");
  }
  if (!solo(d)) {
    // Extras: each side's count; the losers' come off.
    const extras = [0, 0]; // [Re, Kontra]
    const all = [0, 1, 2, 3].flatMap((s) => d.won[s]!.map((t) => ({ winner: s, trick: t })));
    for (const { winner, trick } of all) {
      const sideIdx = reTeam(winner) ? 0 : 1;
      if (trick.reduce((n, p) => n + cardPoints(p.card), 0) >= 40) {
        extras[sideIdx]!++;
        if ((sideIdx === 0) === reWon) lines.push("Doppelkopf");
      }
      for (const p of trick)
        if (p.card.suit === "diamonds" && p.card.rank === 1 && reTeam(p.seat) !== reTeam(winner)) {
          extras[sideIdx]!++;
          if ((sideIdx === 0) === reWon) lines.push("Fox caught");
        }
    }
    const lastTrick = d.lastTrick!;
    const lastWinner = doppelTrickWinner(lastTrick);
    const winCard = lastTrick.find((p) => p.seat === lastWinner)!.card;
    if (winCard.suit === "clubs" && winCard.rank === 11) {
      extras[reTeam(lastWinner) ? 0 : 1]!++;
      if (reTeam(lastWinner) === reWon) lines.push("Charlie");
    }
    const mine = reWon ? extras[0]! : extras[1]!;
    const theirs = reWon ? extras[1]! : extras[0]!;
    if (theirs) lines.push(`Their extras −${theirs}`);
    value += mine - theirs;
  }
  const sign = reWon ? 1 : -1;
  const delta = [0, 1, 2, 3].map((s) => (reTeam(s) ? sign * value * (solo(d) ? 3 : 1) : -sign * value));
  return { rePoints, reWon, lines, value, delta };
}

/* ---------- Bots ---------- */

export type DoppelLevel = 1 | 2 | 3;

/** Who a seat thinks its partner is, from what it has seen: null while unknown. */
export function knownPartner(d: DoppelDeal, seat: number): number | null {
  if (solo(d)) return null;
  const me = isRe(d, seat);
  const others = [0, 1, 2, 3].filter((s) => s !== seat);
  if (me) {
    // My partner holds the other club queen: known once it's played.
    const p = d.revealed.find((s) => s !== seat);
    return p ?? null;
  }
  // Kontra: once both Re players have shown their queens, the one left is my partner.
  const reKnown = [...new Set(d.revealed)];
  if (reKnown.length === 2) return others.find((s) => !reKnown.includes(s)) ?? null;
  return null;
}

export function doppelBotPlay(d: DoppelDeal, level: DoppelLevel, rng: Rng): SuitCard {
  const options = doppelPlayable(d);
  if (level === 1 && rng() < 0.25) return options[Math.floor(rng() * options.length)]!;
  const me = d.turn;
  const partner = knownPartner(d, me);
  const re = isRe(d, me);
  const low = (cs: SuitCard[]) => cs.slice().sort((a, b) => cardPoints(a) - cardPoints(b) || strength(a) - strength(b))[0]!;
  const fat = (cs: SuitCard[]) => cs.slice().sort((a, b) => cardPoints(b) - cardPoints(a) || strength(a) - strength(b))[0]!;
  if (!d.trick.length) {
    // Lead a plain ace the first time round; Re (and soloists) pull trumps.
    const aces = options.filter((c) => c.rank === 1 && !isTrump(c));
    const firstRound = aces.filter((c) => !d.won.flat().some((t) => suitOf(t[0]!.card) === c.suit));
    if (firstRound.length) return firstRound[0]!;
    const trumps = options.filter(isTrump);
    if ((re || level === 3) && trumps.length >= 4) return trumps.slice().sort((a, b) => strength(b) - strength(a))[re ? 0 : trumps.length - 1]!;
    const plain = options.filter((c) => !isTrump(c));
    return low(plain.length ? plain : options);
  }
  const current = doppelTrickWinner(d.trick);
  const wins = (c: SuitCard) => doppelTrickWinner([...d.trick, { seat: me, card: c }]) === me;
  const last = d.trick.length === 3;
  const friend = partner !== null && current === partner;
  if (friend) {
    const winningCard = d.trick.find((p) => p.seat === current)!.card;
    const safe = last || strength(winningCard) >= 96; // the Dulle or a ♣/♠ queen
    if (safe) return fat(options.filter((c) => !isTrump(c) || cardPoints(c) >= 10).length ? options.filter((c) => !isTrump(c) || cardPoints(c) >= 10) : options);
    return low(options);
  }
  const points = d.trick.reduce((n, p) => n + cardPoints(p.card), 0);
  const winners = options.filter(wins);
  if (winners.length && (points >= 10 || last || level === 3)) {
    // Win as cheaply as possible — on the last seat, the lowest winner; earlier, one high enough to hold.
    const sorted = winners.slice().sort((a, b) => strength(a) - strength(b));
    if (last) return sorted[0]!;
    const holds = sorted.filter((c) => strength(c) >= 95);
    return (holds.length && points >= 14 ? holds[0] : sorted[0])!;
  }
  return low(options);
}
