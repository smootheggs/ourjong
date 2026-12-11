import { randomInt, seededRng } from "./random.ts";
import type { Rng } from "./random.ts";

/**
 * Playing cards, as data. A card is its suit and rank plus an id unique within its deck (so a
 * double deck can tell its two aces of spades apart, and a game can track a card as it moves).
 * Ranks run 1 (ace) to 13 (king); whether an ace is high is each game's business.
 */
export type Suit = "spades" | "hearts" | "diamonds" | "clubs";
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface SuitCard {
  readonly id: number;
  readonly suit: Suit;
  readonly rank: Rank;
}
export interface JokerCard {
  readonly id: number;
  readonly joker: "red" | "black";
}
export type Card = SuitCard | JokerCard;

export const SUITS: readonly Suit[] = ["spades", "hearts", "diamonds", "clubs"];
export const RANKS: readonly Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export const isJoker = (card: Card): card is JokerCard => "joker" in card;
export const isRed = (card: Card): boolean => (isJoker(card) ? card.joker === "red" : card.suit === "hearts" || card.suit === "diamonds");

export const SUIT_SYMBOL: Record<Suit, string> = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
const SUIT_NAME: Record<Suit, string> = { spades: "Spades", hearts: "Hearts", diamonds: "Diamonds", clubs: "Clubs" };
const RANK_NAME = ["", "Ace", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King"] as const;
const RANK_INDEX = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;

/** The corner index: "A", "2"… "10", "J", "Q", "K". */
export const rankIndex = (rank: Rank): string => RANK_INDEX[rank];
/** "Queen of Hearts", "Red Joker". */
export const cardName = (card: Card): string => (isJoker(card) ? `${card.joker === "red" ? "Red" : "Black"} Joker` : `${RANK_NAME[card.rank]} of ${SUIT_NAME[card.suit]}`);
/** "Q♥", "10♠", "🃏". */
export const cardLabel = (card: Card): string => (isJoker(card) ? "Joker" : `${rankIndex(card.rank)}${SUIT_SYMBOL[card.suit]}`);

export interface DeckOptions {
  /** 0, 1 or 2 jokers per deck (a red one first). */
  readonly jokers?: 0 | 1 | 2;
  /** How many 52-card decks are shuffled together (1 or 2). */
  readonly decks?: 1 | 2;
  /** Leave out these ranks (piquet and skat decks drop 2 to 6, for example). */
  readonly without?: readonly Rank[];
}

/** A fresh deck in new-deck order (spades, hearts, diamonds, clubs; ace to king), ids 0, 1, 2… */
export function makeDeck(options: DeckOptions = {}): Card[] {
  const decks = options.decks ?? 1;
  const jokers = options.jokers ?? 0;
  const without = new Set(options.without ?? []);
  const out: Card[] = [];
  let id = 0;
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) for (const rank of RANKS) if (!without.has(rank)) out.push({ id: id++, suit, rank });
    for (let j = 0; j < jokers; j++) out.push({ id: id++, joker: j === 0 ? "red" : "black" });
  }
  return out;
}

/** A shuffled copy (Fisher–Yates): from a seed (replayable) or any random source. */
export function shuffle(cards: readonly Card[], random: Rng | string): Card[] {
  const rng = typeof random === "string" ? seededRng(random) : random;
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Deals `handSize` cards to each of `players` hands, one at a time round the table as at a real
 * table, from the top (the end) of the deck. What is left is the stock.
 */
export function deal(deck: readonly Card[], players: number, handSize: number): { hands: Card[][]; stock: Card[] } {
  if (!Number.isInteger(players) || players < 1) throw new RangeError("deal to at least one player");
  if (!Number.isInteger(handSize) || handSize < 0 || players * handSize > deck.length) throw new RangeError("not enough cards to deal");
  const stock = deck.slice();
  const hands: Card[][] = Array.from({ length: players }, () => []);
  for (let round = 0; round < handSize; round++) for (let p = 0; p < players; p++) hands[p]!.push(stock.pop()!);
  return { hands, stock };
}

export interface SortOptions {
  /** Suits left to right (default: spades, hearts, clubs, diamonds, alternating colours). */
  readonly suitOrder?: readonly Suit[];
  /** Aces above kings (default true). */
  readonly aceHigh?: boolean;
  /** Group by suit (default) or by rank first. */
  readonly by?: "suit" | "rank";
  /** Low to high (default) or high to low. */
  readonly descending?: boolean;
}

const ALTERNATING: readonly Suit[] = ["spades", "hearts", "clubs", "diamonds"];

/** A sorted copy, as a player would hold it: jokers at the end. */
export function sortCards(cards: readonly Card[], options: SortOptions = {}): Card[] {
  const suitOrder = options.suitOrder ?? ALTERNATING;
  const aceHigh = options.aceHigh ?? true;
  const sign = options.descending ? -1 : 1;
  const value = (c: SuitCard) => (aceHigh && c.rank === 1 ? 14 : c.rank);
  return cards.slice().sort((a, b) => {
    if (isJoker(a) || isJoker(b)) return isJoker(a) === isJoker(b) ? a.id - b.id : isJoker(a) ? 1 : -1;
    const bySuit = suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit);
    const byRank = sign * (value(a) - value(b));
    return (options.by === "rank" ? byRank || bySuit : bySuit || byRank) || a.id - b.id;
  });
}

/** Reads "AS", "10h", "TD", "qc", "JK" (a joker) back into card data (id 0). Null if unreadable. */
export function parseCard(text: string): Card | null {
  const t = text.trim().toUpperCase();
  if (t === "JK" || t === "JOKER") return { id: 0, joker: "red" };
  const m = /^(A|K|Q|J|T|10|[2-9])([SHDC♠♥♦♣])$/.exec(t);
  if (!m) return null;
  const rankText = m[1] === "T" ? "10" : m[1]!;
  const rank = (RANK_INDEX as readonly string[]).indexOf(rankText) as Rank;
  const suit = ({ S: "spades", "♠": "spades", H: "hearts", "♥": "hearts", D: "diamonds", "♦": "diamonds", C: "clubs", "♣": "clubs" } as const)[m[2] as "S"];
  return { id: 0, suit, rank };
}
