import { describe, expect, it } from "vitest";
import { parseCard, seededRng } from "@ourjong/cards";
import type { SuitCard } from "@ourjong/cards";
import * as bj from "./blackjack.ts";
import * as b2 from "./big2.ts";
import * as sp from "./spades.ts";
import * as pk from "./poker.ts";
import * as sk from "./skat.ts";

let nextId = 1000;
const cards = (text: string): SuitCard[] => text.split(" ").map((t) => ({ ...(parseCard(t) as SuitCard), id: nextId++ }));

describe("blackjack", () => {
  it("counts hands, soft and hard", () => {
    expect(bj.handValue(cards("AS 6H"))).toEqual({ total: 17, soft: true });
    expect(bj.handValue(cards("AS 6H 9C"))).toEqual({ total: 16, soft: false });
    expect(bj.handValue(cards("AS AH 9C"))).toEqual({ total: 21, soft: true });
    expect(bj.isBlackjack(cards("AS KD"))).toBe(true);
  });
  it("plays rounds to the end and keeps the chips honest", () => {
    const rng = seededRng("bj");
    let t = bj.newTable(1000, rng);
    for (let round = 0; round < 300; round++) {
      const bet = 10;
      if (t.bankroll < bet) break;
      const before = t.bankroll;
      t = bj.deal(t, bet, rng);
      if (t.phase === "insurance") t = bj.insure(t, round % 2 === 0);
      let guard = 0;
      while (t.phase === "play" && guard++ < 50) {
        const move = bj.basicStrategy(t) ?? "stand";
        t = move === "hit" ? bj.hit(t, rng) : move === "double" ? bj.double(t, rng) : move === "split" ? bj.split(t, rng) : bj.stand(t, rng);
      }
      expect(t.phase).toBe("settled");
      expect(t.bankroll).toBe(before + t.net);
    }
  });
  it("pays a natural 3 to 2", () => {
    const rng = seededRng("x");
    const t = bj.newTable(100, rng);
    // Stack the shoe: player A, K; dealer 9, 7 (drawn from the end: p1 d1 p2 d2).
    const shoe = [...t.shoe.slice(0, -4), ...cards("7C KD 9H AS")];
    const dealt = bj.deal({ ...t, shoe }, 10, rng);
    expect(dealt.phase).toBe("settled");
    expect(dealt.outcomes).toEqual(["blackjack"]);
    expect(dealt.net).toBe(15);
  });
});

describe("big 2", () => {
  it("names and ranks combos", () => {
    expect(b2.comboOf(cards("3D 4D 5C 6H 7S"))!.kind).toBe("straight");
    expect(b2.comboOf(cards("JD QD KC AH 2S"))).toBeNull(); // no 2s in straights
    expect(b2.comboOf(cards("3H 3D 3C 9S 9H"))!.kind).toBe("full house");
    expect(b2.comboOf(cards("4H 4D 4C 4S 9H"))!.kind).toBe("four of a kind");
    const pairLow = b2.comboOf(cards("KD KH"))!;
    const pairHigh = b2.comboOf(cards("KC KS"))!;
    expect(b2.beats(pairHigh, pairLow)).toBe(true);
    expect(b2.beats(b2.comboOf(cards("2D"))!, b2.comboOf(cards("AS"))!)).toBe(true);
    expect(b2.beats(b2.comboOf(cards("3D 5D 8D 9D JD"))!, b2.comboOf(cards("9S TH JC QD KS"))!)).toBe(true);
  });
  it("bots play whole deals: the 3♦ first, and somebody goes out", () => {
    const rng = seededRng("b2");
    for (let n = 0; n < 40; n++) {
      let d = b2.dealBig2(rng);
      const start = d.turn;
      expect(d.hands[start]!.some((c) => c.rank === 3 && c.suit === "diamonds")).toBe(true);
      let guard = 0;
      while (d.winner === null && guard++ < 400) {
        const play = b2.big2Bot(d, ((n % 3) + 1) as 1 | 2 | 3, rng);
        d = play ? b2.playCards(d, play) : b2.pass(d);
      }
      expect(d.winner).not.toBeNull();
      const s = b2.scoreDeal(d);
      expect(s.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});

describe("spades", () => {
  it("follows suit, keeps spades back until broken, and scores bids, bags and nils", () => {
    const rng = seededRng("sp");
    let scores: sp.TeamScore[] = [
      { points: 0, bags: 0 },
      { points: 0, bags: 0 },
    ];
    for (let n = 0; n < 20; n++) {
      let d = sp.dealSpades(n % 4, rng);
      while (d.phase === "bid") d = sp.bid(d, sp.spadesBotBid(d, 3));
      let first = true;
      while (d.phase === "play") {
        const opts = sp.playable(d);
        if (first) expect(opts.every((c) => c.suit !== "spades") || d.hands[d.turn]!.every((c) => c.suit === "spades")).toBe(true);
        first = false;
        d = sp.playCard(d, sp.spadesBotPlay(d, 2, rng));
      }
      expect(d.tricks.reduce((a, b) => a + b, 0)).toBe(13);
      scores = sp.scoreSpades(d, scores).scores;
    }
    expect(scores.every((s) => s.bags < 10)).toBe(true);
  });
  it("scores a made bid with a bag, a set and a nil", () => {
    const deal = { bids: [4, 3, 0, 2], tricks: [5, 3, 0, 5] } as unknown as sp.SpadesDeal;
    const { scores } = sp.scoreSpades(deal, [
      { points: 0, bags: 9 },
      { points: 0, bags: 0 },
    ]);
    expect(scores[0]).toEqual({ points: 141 - 100, bags: 0 }); // 4 bid, 5 taken: 41; nil made: 100; tenth bag: −100
    expect(scores[1]).toEqual({ points: 53, bags: 3 });
  });
});

describe("hold'em", () => {
  it("ranks hands", () => {
    const s = (t: string) => pk.bestHand(cards(t)).score;
    expect(pk.handName(s("AS KS QS JS TS 2D 3C"))).toBe("Royal flush");
    expect(pk.handName(s("AS 2S 3D 4C 5H 9D 9C"))).toBe("Straight");
    expect(s("AS 2S 3D 4C 5H")).toBeLessThan(s("2S 3D 4C 5H 6H")); // the wheel is the lowest straight
    expect(s("KH KD 4C 4S 9H")).toBeGreaterThan(s("KH KD 3C 3S AH"));
    expect(pk.handName(s("9H 9D 9C 4S 4H"))).toBe("Full house");
  });
  it("side pots go to the right players", () => {
    const rng = seededRng("pk");
    // Three players; seat 0 short-stacked all in with the best hand.
    let h = pk.startHand([100, 500, 500], 2, 10, 20, rng);
    const holes = [cards("AS AH"), cards("KS KH"), cards("2C 7D")];
    h = { ...h, seats: h.seats.map((s, i) => ({ ...s, hole: holes[i]! })), deck: [...cards("3C 4C 8D JH QS"), ...h.deck.filter(() => false)].reverse() };
    // Everyone all in preflop.
    while (h.street !== "showdown") {
      const o = pk.options(h);
      h = pk.act(h, o.canRaise ? { kind: "raise", to: o.maxTo } : { kind: "call" });
    }
    const chips = h.seats.map((s) => s.chips);
    expect(chips.reduce((a, b) => a + b, 0)).toBe(1100);
    expect(chips[0]).toBe(300); // the main pot: 100 from each
    expect(chips[1]).toBe(800); // the side pot between seats 1 and 2
  });
  it("bots play a sit-and-go to the end without losing a chip", () => {
    const rng = seededRng("sng");
    let t = pk.newTournament(4, 500, 20, rng);
    let hands = 0;
    while (pk.tournamentWinner(t) === null && hands++ < 400) {
      t = pk.nextHand(t, 20, rng);
      let guard = 0;
      while (t.hand!.street !== "showdown" && guard++ < 200) t = { ...t, hand: pk.act(t.hand!, pk.pokerBot(t.hand!, 2, rng)) };
      expect(t.hand!.seats.reduce((n, s) => n + s.chips, 0)).toBe(2000);
    }
    expect(pk.tournamentWinner(t)).not.toBeNull();
  }, 60_000);
});

describe("skat", () => {
  it("has the right bid values and card points", () => {
    expect(sk.BID_VALUES.slice(0, 8)).toEqual([18, 20, 22, 23, 24, 27, 30, 33]);
    expect(sk.skatDeck().reduce((n, c) => n + sk.cardPoints(c), 0)).toBe(120);
  });
  it("counts matadors with and without", () => {
    const g: sk.SkatGame = { kind: "suit", suit: "clubs" };
    expect(sk.matadors(cards("JC JS JH 7D AC 8H"), g)).toBe(3); // with 3
    expect(sk.matadors(cards("JH JD AC TC"), g)).toBe(2); // without 2
    expect(sk.matadors(cards("JC JS JH JD AC TC KC"), g)).toBe(7);
  });
  it("jacks are trumps and outrank everything in a suit game", () => {
    const g: sk.SkatGame = { kind: "suit", suit: "hearts" };
    const [a, b, c] = cards("AH JD TS");
    expect(
      sk.skatTrickWinner(
        [
          { seat: 0, card: a! },
          { seat: 1, card: b! },
          { seat: 2, card: c! },
        ],
        g,
      ),
    ).toBe(1);
    const [d, e, f] = cards("TS AS 7H");
    expect(
      sk.skatTrickWinner(
        [
          { seat: 0, card: d! },
          { seat: 1, card: e! },
          { seat: 2, card: f! },
        ],
        g,
      ),
    ).toBe(2);
  });
  it("bots bid, declare and play whole deals; the points always add to 120", () => {
    const rng = seededRng("skat");
    let played = 0;
    for (let n = 0; n < 60; n++) {
      let d = sk.dealSkat(n % 3, rng);
      while (d.phase === "bid") {
        const choice = sk.skatBotBid(d, 3);
        d = choice === "bid" ? sk.bidUp(d) : choice === "hold" ? sk.hold(d) : sk.passBid(d);
      }
      if (d.phase === "passed") continue;
      const plan = sk.skatBotDeclare(d, 3);
      d = sk.takeSkat(d, plan.pickUp);
      if (d.phase === "discard") d = sk.putAway(d, plan.discard!);
      d = sk.declare(d, plan.game);
      while (d.phase === "play") d = sk.skatPlay(d, sk.skatBotPlay(d, 2, rng));
      const r = sk.skatResult(d);
      if (d.game!.kind !== "null") {
        const total = d.won.flat().reduce((a, c) => a + sk.cardPoints(c), 0) + d.discard.reduce((a, c) => a + sk.cardPoints(c), 0);
        expect(total).toBe(120);
        expect(r.value).toBeGreaterThanOrEqual(d.bid);
      }
      played++;
    }
    expect(played).toBeGreaterThan(20);
  });
});

describe("the same card twice", () => {
  it("big 2: one card isn't a pair", () => {
    const d = b2.dealBig2(seededRng("dup-b2"));
    const three = d.hands[d.turn]!.find((c) => c.suit === "diamonds" && c.rank === 3)!;
    expect(b2.canPlay(d, [three])).not.toBeNull();
    expect(b2.canPlay(d, [three, three])).toBeNull();
  });
  it("skat: putting away one card twice is refused", () => {
    const base = sk.dealSkat(0, seededRng("dup-skat"));
    const d = { ...base, phase: "discard" as const, declarer: 0, hands: base.hands.map((h, i) => (i === 0 ? [...h, ...base.skat] : h)) };
    const c = d.hands[0]![0]!;
    expect(() => sk.putAway(d, [c, c])).toThrow();
  });
});

describe("hold'em chips", () => {
  const total = (h: pk.PokerHand) => h.seats.reduce((n, s) => n + s.chips, 0);
  it("a bet nobody matched goes back to whoever made it, even after a fold", () => {
    // Seat 1 posts the small blind all in, seat 2 the big blind; seat 0 calls all in; the big
    // blind folds. Its 10 above the all-ins was never matched.
    let h = pk.startHand([10, 10, 100], 0, 10, 20, seededRng("pk-leak"));
    while (h.street !== "showdown") {
      const o = pk.options(h);
      h = pk.act(h, h.turn === 2 ? { kind: "fold" } : o.canCheck ? { kind: "check" } : { kind: "call" });
    }
    expect(total(h)).toBe(120);
    expect(h.seats[2]!.chips).toBe(90);
  });
  it("a short all-in doesn't reopen the betting for someone who already raised", () => {
    let h = pk.startHand([200, 70, 200], 0, 10, 20, seededRng("pk-short"));
    expect(h.turn).toBe(0);
    h = pk.act(h, { kind: "raise", to: 60 });
    h = pk.act(h, { kind: "raise", to: 70 }); // seat 1, all in: 10 more is short of a full raise
    h = pk.act(h, { kind: "call" }); // seat 2
    expect(h.turn).toBe(0);
    expect(pk.options(h).canRaise).toBe(false);
    expect(pk.options(h).call).toBe(10);
  });
});
