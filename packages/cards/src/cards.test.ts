import { describe, expect, it } from "vitest";
import { cardLabel, cardName, deal, isJoker, isRed, makeDeck, parseCard, shuffle, sortCards } from "./index.ts";
import type { Card, SuitCard } from "./index.ts";

const labels = (cards: readonly Card[]) => cards.map(cardLabel);

describe("decks", () => {
  it("a new deck: 52 cards, every suit and rank once, unique ids", () => {
    const deck = makeDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.id)).size).toBe(52);
    expect(new Set(labels(deck)).size).toBe(52);
    expect(labels(deck).slice(0, 3)).toEqual(["A♠", "2♠", "3♠"]);
  });
  it("jokers, double decks and short decks", () => {
    expect(makeDeck({ jokers: 2 }).filter(isJoker)).toHaveLength(2);
    const double = makeDeck({ decks: 2, jokers: 1 });
    expect(double).toHaveLength(106);
    expect(new Set(double.map((c) => c.id)).size).toBe(106);
    // A skat deck: 32 cards, 7 to ace.
    const skat = makeDeck({ without: [2, 3, 4, 5, 6] });
    expect(skat).toHaveLength(32);
  });
});

describe("shuffling and dealing", () => {
  it("a seed always gives the same shuffle, and keeps every card", () => {
    const a = shuffle(makeDeck(), "table-1");
    expect(shuffle(makeDeck(), "table-1")).toEqual(a);
    expect(shuffle(makeDeck(), "table-2")).not.toEqual(a);
    expect(a.map((c) => c.id).sort((x, y) => x - y)).toEqual(makeDeck().map((c) => c.id));
  });
  it("deals one at a time round the table from the top", () => {
    const deck = makeDeck();
    const { hands, stock } = deal(deck, 4, 13);
    expect(hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(stock).toHaveLength(0);
    // Top card (the last in the array) goes to the first player, the next to the second.
    expect(hands[0]![0]).toBe(deck[51]);
    expect(hands[1]![0]).toBe(deck[50]);
    expect(() => deal(deck, 4, 14)).toThrow();
    expect(deal(deck, 3, 10).stock).toHaveLength(22);
  });
});

describe("sorting and names", () => {
  it("sorts a hand by suit (alternating colours), ace high, jokers last", () => {
    const hand = ["3D", "AS", "KS", "10H", "2C"].map((t, i) => ({ ...(parseCard(t) as SuitCard), id: i }));
    const withJoker: Card[] = [...hand, { id: 9, joker: "red" }];
    expect(labels(sortCards(withJoker))).toEqual(["K♠", "A♠", "10♥", "2♣", "3♦", "Joker"]);
    expect(labels(sortCards(hand, { by: "rank", aceHigh: false }))).toEqual(["A♠", "2♣", "3♦", "10♥", "K♠"]);
    expect(labels(sortCards(hand, { descending: true }))).toEqual(["A♠", "K♠", "10♥", "2♣", "3♦"]);
  });
  it("names cards and reads them back", () => {
    expect(cardName(parseCard("QH")!)).toBe("Queen of Hearts");
    expect(cardName({ id: 0, joker: "black" })).toBe("Black Joker");
    expect(parseCard("10c")).toEqual({ id: 0, suit: "clubs", rank: 10 });
    expect(parseCard("T♦")).toEqual({ id: 0, suit: "diamonds", rank: 10 });
    expect(parseCard("1S")).toBeNull();
    expect(isRed(parseCard("AD")!)).toBe(true);
    expect(isRed(parseCard("AS")!)).toBe(false);
  });
});
