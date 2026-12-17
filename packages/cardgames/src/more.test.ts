import { describe, expect, it } from "vitest";
import { parseCard, seededRng } from "@ourjong/cards";
import type { Card, SuitCard } from "@ourjong/cards";
import * as gin from "./gin.ts";
import * as eu from "./euchre.ts";
import * as br from "./bridge.ts";
import * as ddz from "./doudizhu.ts";
import * as bac from "./baccarat.ts";
import * as dk from "./doppelkopf.ts";
import * as of from "./offiziersskat.ts";

let nextId = 5000;
const cards = (text: string): SuitCard[] => text.split(" ").map((t) => ({ ...(parseCard(t) as SuitCard), id: nextId++ }));
const joker = (kind: "red" | "black"): Card => ({ id: nextId++, joker: kind });

describe("gin rummy", () => {
  it("finds the arrangement with the least deadwood", () => {
    // 7-8-9♥ run, three 7s would steal the 7♥: the run plus 7♠ 7♣ deadwood beats the set.
    const a = gin.bestArrangement(cards("7H 8H 9H 7S 7C KD QD"));
    expect(a.count).toBe(20 + 14);
    const b = gin.bestArrangement(cards("7H 8H 9H 10H 7S 7C 7D 2C"));
    expect(b.count).toBe(2);
    expect(gin.bestArrangement(cards("AS 2S 3S 4H 4D 4C KS QS JS 10S")).count).toBe(0);
  });

  it("lays off on runs and sets, and scores an undercut", () => {
    const melds: gin.Meld[] = [
      { kind: "run", cards: cards("5H 6H 7H") },
      { kind: "set", cards: cards("KS KC KD") },
    ];
    const off = gin.layOff(melds, cards("4H 8H KH 2C"));
    expect(off.laid.map((c) => c.rank).sort((a, b) => a - b)).toEqual([4, 8, 13]);
    expect(off.left.map((c) => c.rank)).toEqual([2]);
  });

  it("plays whole hands between bots", () => {
    const rng = seededRng("gin");
    let knocks = 0;
    for (let i = 0; i < 20; i++) {
      let h = gin.dealGin(i % 2, rng);
      for (let step = 0; h.phase !== "done" && step < 200; step++) {
        const level = (h.turn + 2) as 2 | 3 as gin.GinLevel;
        if (h.phase === "draw") h = gin.drawGin(h, gin.ginBotDraw(h, level, rng));
        else {
          const { card, knock } = gin.ginBotDiscard(h, level, rng);
          h = gin.discardGin(h, card, knock);
        }
      }
      expect(h.phase).toBe("done");
      if (h.result!.knocker !== null) {
        knocks++;
        expect(h.result!.points).toBeGreaterThanOrEqual(0);
      }
    }
    expect(knocks).toBeGreaterThan(10);
  });
});

describe("euchre", () => {
  it("ranks the bowers above the trump ace, and the left bower follows trump", () => {
    const [rb, lb, ace, offAce] = cards("JH JD AH AS");
    expect(eu.power(rb!, "hearts", "spades")).toBeGreaterThan(eu.power(lb!, "hearts", "spades"));
    expect(eu.power(lb!, "hearts", "spades")).toBeGreaterThan(eu.power(ace!, "hearts", "spades"));
    expect(eu.suitOf(lb!, "hearts")).toBe("hearts");
    expect(
      eu.trickWinner(
        [
          { seat: 0, card: offAce! },
          { seat: 1, card: lb! },
        ],
        "hearts",
      ),
    ).toBe(1);
  });

  it("sticks the dealer and plays deals to a score", () => {
    const rng = seededRng("euchre");
    const score = [0, 0];
    for (let i = 0; i < 30; i++) {
      let d = eu.dealEuchre(i % 4, rng);
      for (let step = 0; d.phase !== "done" && step < 100; step++) {
        if (d.phase === "order" || d.phase === "name") {
          const c = eu.euchreBotBid(d, 3);
          d = c.call === "pass" ? eu.passBid(d) : c.call === "order" ? eu.orderUp(d, c.alone) : eu.nameTrump(d, c.suit, c.alone);
        } else if (d.phase === "discard") d = eu.dealerDiscard(d, eu.euchreBotDiscard(d));
        else d = eu.playEuchre(d, eu.euchreBotPlay(d, 2, rng));
      }
      expect(d.phase).toBe("done");
      expect(d.tricks.reduce((a, b) => a + b, 0)).toBe(5);
      const s = eu.scoreEuchre(d);
      score[s.team]! += s.points;
    }
    expect(score[0]! + score[1]!).toBeGreaterThan(30);
  });

  it("won't let the dealer pass in the second round", () => {
    let d = eu.dealEuchre(0, seededRng("stick"));
    for (let i = 0; i < 4; i++) d = eu.passBid(d);
    expect(d.phase).toBe("name");
    for (let i = 0; i < 3; i++) d = eu.passBid(d);
    expect(d.turn).toBe(0);
    expect(() => eu.passBid(d)).toThrow();
  });
});

describe("bridge", () => {
  it("scores contracts", () => {
    const c = (level: number, strain: br.Strain, doubled: 0 | 1 | 2 = 0): br.Contract => ({ level, strain, doubled, declarer: 0 });
    expect(br.bridgeScore(c(4, "S"), 10, false)).toBe(420);
    expect(br.bridgeScore(c(3, "NT"), 9, true)).toBe(600);
    expect(br.bridgeScore(c(2, "H"), 9, false)).toBe(140);
    expect(br.bridgeScore(c(6, "S"), 12, false)).toBe(980);
    expect(br.bridgeScore(c(7, "NT"), 13, true)).toBe(2220);
    expect(br.bridgeScore(c(4, "S"), 9, false)).toBe(-50);
    expect(br.bridgeScore(c(4, "S", 1), 7, false)).toBe(-500);
    expect(br.bridgeScore(c(4, "S", 1), 8, true)).toBe(-500);
    expect(br.bridgeScore(c(2, "H", 1), 8, false)).toBe(470);
    expect(br.bridgeScore(c(1, "NT", 1), 8, false)).toBe(280);
  });

  it("ends the auction after three passes, and the first to name the strain declares", () => {
    let d = br.dealBridge(1, seededRng("auction"));
    d = br.makeCall(d, br.bid(1, "H")); // South
    d = br.makeCall(d, br.PASS);
    d = br.makeCall(d, br.bid(2, "H")); // North raises
    d = br.makeCall(d, br.PASS);
    d = br.makeCall(d, br.bid(4, "H")); // South
    d = br.makeCall(d, br.DOUBLE);
    expect(br.legalCalls(d).some((c) => "redouble" in c)).toBe(true);
    d = br.makeCall(d, br.PASS);
    d = br.makeCall(d, br.PASS);
    d = br.makeCall(d, br.PASS);
    expect(d.phase).toBe("play");
    expect(d.contract).toEqual({ level: 4, strain: "H", doubled: 1, declarer: 0 });
    expect(d.turn).toBe(1);
  });

  it("bots bid and play deals out", () => {
    const rng = seededRng("bridge");
    let contracts = 0;
    for (let n = 1; n <= 16; n++) {
      let d = br.dealBridge(n, rng);
      for (let step = 0; d.phase === "auction" && step < 60; step++) d = br.makeCall(d, br.bridgeBotCall(d, 3));
      expect(["play", "passed"]).toContain(d.phase);
      if (d.phase === "passed") continue;
      contracts++;
      expect(d.contract!.level).toBeLessThanOrEqual(7);
      for (let step = 0; d.phase === "play" && step < 60; step++) d = br.playBridge(d, br.bridgeBotPlay(d, 3, rng));
      expect(d.phase).toBe("done");
      expect(d.tricks[0] + d.tricks[1]).toBe(13);
    }
    expect(contracts).toBeGreaterThan(8);
  });

  it("bids game with 26 points and a heart fit", () => {
    // South: 14 HCP, 5 hearts; North: 12 HCP, 4 hearts.
    let d = br.dealBridge(1, seededRng("fit"));
    const south = cards("AH KH 7H 5H 3H AS 4S 3S KC 7C 2C 8D 6D");
    const north = cards("QH JH 9H 2H KS QS 6S AD QD 4D 9C 8C 5C");
    const west = cards("10H 8H JS 10S 9S 7S KD JD 10D 7D QC JC 10C");
    const east = cards("6H 4H 8S 5S 2S 9D 5D 3D 2D AC 6C 4C 3C");
    d = { ...d, hands: [south, west, north, east] };
    for (let step = 0; d.phase === "auction" && step < 40; step++) d = br.makeCall(d, br.bridgeBotCall(d, 3));
    expect(d.contract).toMatchObject({ level: 4, strain: "H" });
  });
});

describe("dou dizhu", () => {
  const hand = (text: string) =>
    text.split(" ").map((t) => (t === "BJ" ? joker("red") : t === "SJ" ? joker("black") : ({ ...(parseCard(t.length === 1 || t === "10" ? `${t}S` : t) as SuitCard), id: nextId++ } as Card)));
  it("classifies combinations", () => {
    expect(ddz.classify(hand("3 4 5 6 7"))).toMatchObject({ kind: "straight", rank: 7, length: 5 });
    expect(ddz.classify(hand("3 3 4 4 5 5"))).toMatchObject({ kind: "pairs", length: 3 });
    expect(ddz.classify(hand("8 8 8 9 9 9 3 4"))).toMatchObject({ kind: "plane1", rank: 9, length: 2 });
    expect(ddz.classify(hand("8 8 8 9 9 9 3 3 4 4"))).toMatchObject({ kind: "plane2", length: 2 });
    expect(ddz.classify(hand("K K K 5"))).toMatchObject({ kind: "triple1", rank: 13 });
    expect(ddz.classify(hand("Q Q Q Q"))).toMatchObject({ kind: "bomb" });
    expect(ddz.classify(hand("SJ BJ"))).toMatchObject({ kind: "rocket" });
    expect(ddz.classify(hand("J Q K A 2"))).toBeNull();
    expect(ddz.classify(hand("3 4"))).toBeNull();
  });

  it("bombs beat everything but bigger bombs and the rocket", () => {
    const bomb = ddz.classify(hand("4 4 4 4"))!;
    expect(ddz.beats(bomb, ddz.classify(hand("2 2 2 3"))!)).toBe(true);
    expect(ddz.beats(ddz.classify(hand("3 3 3 3"))!, bomb)).toBe(false);
    expect(ddz.beats(ddz.classify(hand("SJ BJ"))!, bomb)).toBe(true);
    expect(ddz.beats(ddz.classify(hand("4 5 6 7 8"))!, ddz.classify(hand("3 4 5 6 7 8"))!)).toBe(false);
  });

  it("plays deals out with bots and settles the stake", () => {
    const rng = seededRng("ddz");
    let played = 0;
    for (let i = 0; i < 12; i++) {
      let d = ddz.dealDdz(i % 3, rng);
      while (d.phase === "bid") d = ddz.bidDdz(d, ddz.ddzBotBid(d, 3));
      if (d.phase === "redeal") continue;
      played++;
      expect(d.hands[d.landlord!]).toHaveLength(20);
      for (let step = 0; d.phase === "play" && step < 300; step++) {
        const p = ddz.ddzBotPlay(d, ((d.turn % 3) + 1) as ddz.DdzLevel, rng);
        d = p ? ddz.playDdz(d, p) : ddz.passDdz(d);
      }
      expect(d.phase).toBe("done");
      const r = ddz.ddzResult(d);
      expect(r.delta.reduce((a, b) => a + b, 0)).toBe(0);
    }
    expect(played).toBeGreaterThan(4);
  });
});

describe("baccarat", () => {
  it("follows the third-card rules", () => {
    const [two, eight, six] = cards("2S 8S 6S");
    expect(bac.bankerDraws(3, eight!)).toBe(false);
    expect(bac.bankerDraws(3, two!)).toBe(true);
    expect(bac.bankerDraws(6, six!)).toBe(true);
    expect(bac.bankerDraws(6, null)).toBe(false);
    expect(bac.bankerDraws(5, null)).toBe(true);
    expect(bac.total(cards("KS 9H 5D"))).toBe(4);
  });
  it("pays bets", () => {
    expect(bac.payout({ player: 10, banker: 0, tie: 0 }, "player")).toBe(20);
    expect(bac.payout({ player: 0, banker: 100, tie: 0 }, "banker")).toBe(195);
    expect(bac.payout({ player: 10, banker: 0, tie: 5 }, "tie")).toBe(55);
  });
  it("deals a shoe of coups", () => {
    let shoe = bac.newShoe(seededRng("shoe"));
    const wins = { player: 0, banker: 0, tie: 0 };
    while (!bac.needsShuffle(shoe)) {
      const r = bac.dealCoup(shoe);
      shoe = r.shoe;
      wins[r.coup.winner]++;
      expect(r.coup.player.length).toBeGreaterThanOrEqual(2);
    }
    expect(wins.banker + wins.player).toBeGreaterThan(50);
  });
});

describe("doppelkopf", () => {
  it("ranks trumps and finds the teams", () => {
    const [dulle, cq, dj, d9, ca] = cards("10H QC JD 9D AC");
    expect(dk.strength(dulle!)).toBeGreaterThan(dk.strength(cq!));
    expect(dk.strength(dj!)).toBeGreaterThan(dk.strength(d9!));
    expect(dk.isTrump(ca!)).toBe(false);
    expect(
      dk.doppelTrickWinner([
        { seat: 0, card: ca! },
        { seat: 1, card: d9! },
      ]),
    ).toBe(1);
    const d = dk.dealDoppel(0, seededRng("teams"));
    const queens = d.hands.flatMap((h, s) => h.filter(dk.isClubQueen).map(() => s));
    expect(new Set(queens)).toEqual(new Set(d.re));
  });
  it("first of two equal cards wins", () => {
    const [a, b] = cards("AC AC");
    expect(
      dk.doppelTrickWinner([
        { seat: 2, card: a! },
        { seat: 3, card: b! },
      ]),
    ).toBe(2);
  });
  it("plays deals with bots; the scores balance outside a solo", () => {
    const rng = seededRng("doko");
    for (let i = 0; i < 20; i++) {
      let d = dk.dealDoppel(i % 4, rng);
      for (let step = 0; d.phase === "play" && step < 60; step++) d = dk.playDoppel(d, dk.doppelBotPlay(d, 3, rng));
      expect(d.phase).toBe("done");
      const r = dk.doppelResult(d);
      expect(r.rePoints).toBeGreaterThanOrEqual(0);
      if (!dk.solo(d)) expect(r.delta.reduce((x, y) => x + y, 0)).toBe(0);
      else expect(r.delta.reduce((x, y) => x + y, 0)).toBe(0);
    }
  });
});

describe("offiziersskat", () => {
  it("deals eight piles each and plays sixteen tricks", () => {
    const rng = seededRng("offiziers");
    for (let i = 0; i < 10; i++) {
      let d = of.dealOffiziers(i % 2, rng);
      expect(d.piles[0]).toHaveLength(8);
      expect(of.visiblePiles(d, d.turn)).toHaveLength(4);
      d = of.declareOffiziers(d, of.offiziersBotDeclare(d));
      d = of.answerKontra(d, of.offiziersBotKontra(d, 2));
      for (let step = 0; d.phase === "play" && step < 40; step++) d = of.playOffiziers(d, of.offiziersBotPlay(d, 3, rng));
      expect(d.phase).toBe("done");
      expect(d.tricks[0]! + d.tricks[1]!).toBe(16);
      const r = of.offiziersResult(d);
      expect(r.value).toBeGreaterThan(0);
    }
  });
  it("turns up the card underneath", () => {
    let d = of.dealOffiziers(0, seededRng("flip"));
    const under = d.piles[1]![0]!.down!;
    d = of.answerKontra(of.declareOffiziers(d, { kind: "grand" }), false);
    d = of.playOffiziers(d, 0);
    expect(d.piles[1]![0]!.up!.id).toBe(under.id);
    expect(d.piles[1]![0]!.down).toBeNull();
  });
});
