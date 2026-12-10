import { describe, expect, it } from "vitest";
import { HKOS_RULES, TW_RULES, initializeGame } from "./game.ts";
import { generateDiceRoll, wallStacksPerSide } from "./dice.ts";
import { describeLedgerEntry, ledgerEntryOf } from "./ledger.ts";
import { processAction } from "./moves.ts";
import { runBots } from "./ai/bot.ts";
import { calcShanten } from "./ai/shanten.ts";
import { calculateTai, dealerTai, settleTai } from "./scoring-tw.ts";
import { isBonusTile } from "./drawing.ts";
import type { GameState, Meld, SeatIndex, SuitName, Tile, TileFace } from "./types.ts";

let nextId = 1000;
const t = (face: TileFace): Tile => ({ id: nextId++, face, copy: 0 });
const s = (suit: SuitName, rank: number) => t({ kind: "suit", suit, rank: rank as 1 });
const b = (r: number) => s("bamboo", r);
const c = (r: number) => s("characters", r);
const d = (r: number) => s("dots", r);
const wind = (w: "east" | "south" | "west" | "north") => t({ kind: "wind", wind: w });
const dragon = (x: "red" | "green" | "white") => t({ kind: "dragon", dragon: x });
const flower = (n: 1 | 2 | 3 | 4) => t({ kind: "flower", number: n });
const season = (n: 1 | 2 | 3 | 4) => t({ kind: "season", number: n });
const pungOf = (make: () => Tile): Meld => ({ type: "pung", tiles: [make(), make(), make()], isOpen: true });

const ids = ["a", "b", "c", "d"] as const;
const everyTile = (state: GameState): Tile[] => [
  ...state.wall.liveTiles,
  ...state.wall.deadWall,
  ...state.players.flatMap((p) => [...p.hand, ...(p.drawnTile ? [p.drawnTile] : []), ...p.bonusTiles, ...p.melds.flatMap((m) => m.tiles), ...p.discards.filter((x) => x.claimedBy === undefined).map((x) => x.tile)]),
];

describe("Taiwanese deal", () => {
  it("uses 144 tiles with four flowers and four seasons", () => {
    const state = initializeGame(TW_RULES, "g", ids, "seed-1");
    const all = everyTile(state);
    expect(all).toHaveLength(144);
    expect(new Set(all.map((x) => x.id)).size).toBe(144);
    expect(all.filter(isBonusTile)).toHaveLength(8);
  });

  it("deals 16 playable tiles each, flowers set aside and replaced", () => {
    for (const seed of ["s1", "s2", "s3", "s4", "s5"]) {
      const state = initializeGame(TW_RULES, "g", ids, seed);
      for (const p of state.players) {
        expect(p.hand).toHaveLength(16);
        expect(p.hand.some(isBonusTile)).toBe(false);
        expect(p.bonusTiles.every(isBonusTile)).toBe(true);
      }
      expect(state.wall.deadWall).toHaveLength(16);
    }
  });

  it("replaces a drawn flower from the back of the wall", () => {
    let state = initializeGame(TW_RULES, "g", ids, "draw-flower");
    state = processAction(state, { type: "system", seq: 0, event: "hand-start" });
    // Put a flower on top of the live wall, then let the dealer discard so the next seat draws it.
    const bonus = flower(2);
    state = { ...state, wall: { ...state.wall, liveTiles: [bonus, ...state.wall.liveTiles] } };
    const dealer = state.players[0]!;
    state = processAction(state, { type: "discard", seq: state.history.length, seat: 0, tile: dealer.drawnTile!, fromDraw: true });
    for (const seat of [1, 2, 3] as SeatIndex[]) {
      if (state.phase.type !== "claim-window") break;
      if (state.phase.passed.includes(seat) || !state.phase.availableClaims.some((x) => x.seat === seat)) continue;
      state = processAction(state, { type: "pass", seq: state.history.length, seat });
    }
    expect(state.phase).toMatchObject({ type: "draw", seat: 1 });
    const before = state.players[1]!.bonusTiles.length;
    state = processAction(state, { type: "draw", seq: state.history.length, seat: 1, tile: bonus, fromDeadWall: false });
    const p = state.players[1]!;
    expect(p.bonusTiles).toHaveLength(before + 1);
    expect(p.bonusTiles.at(-1)!.id).toBe(bonus.id);
    expect(isBonusTile(p.drawnTile!)).toBe(false);
    expect(state.wall.deadWall).toHaveLength(16);
  });
});

describe("tai", () => {
  const ctx = { seatWind: "south" as const, prevailingWind: "east" as const, selfDrawn: false };

  it("refuses anything that isn't five sets and a pair", () => {
    const thirteen = [b(1), b(2), b(3), c(4), c(5), c(6), d(7), d(8), d(9), c(1), c(1), c(1), d(2)];
    expect(calculateTai(thirteen, [], d(2), ctx)).toBeNull();
  });

  it("scores a concealed self-drawn all-pungs hand with a dragon and the seat wind", () => {
    const hand = [b(1), b(1), b(1), c(5), c(5), c(5), d(9), d(9), d(9), dragon("red"), dragon("red"), dragon("red"), wind("south"), wind("south"), wind("south"), d(4)];
    const r = calculateTai(hand, [], d(4), { ...ctx, selfDrawn: true })!;
    const names = r.items.map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(["Concealed self-draw", "All pungs", "Red dragon", "Seat wind", "Five concealed pungs"]));
    expect(names).not.toContain("Self-drawn");
    expect(r.totalTai).toBe(3 + 4 + 8 + 1 + 1);
  });

  it("knows a pung finished by a discard is not concealed", () => {
    const hand = [b(1), b(1), b(1), c(5), c(5), c(5), d(9), d(9), d(9), b(4), b(5), b(6), c(7), c(8), c(9), d(2)];
    // Waiting on d2 for the pair: all three pungs stay concealed.
    expect(calculateTai(hand, [], d(2), ctx)!.items.map((i) => i.name)).toContain("Three concealed pungs");
    // Waiting on the third c5: that pung was finished by the discard.
    const shanpon = [b(1), b(1), b(1), c(5), c(5), d(2), d(2), d(9), d(9), d(9), b(4), b(5), b(6), c(7), c(8), c(9)];
    const r = calculateTai(shanpon, [], c(5), ctx)!;
    expect(r.items.map((i) => i.name)).not.toContain("Three concealed pungs");
  });

  it("finds flushes, small three dragons, flowers and a fully melded hand", () => {
    const melds: Meld[] = [pungOf(() => dragon("red")), pungOf(() => dragon("green")), pungOf(() => b(2)), pungOf(() => b(7)), pungOf(() => b(9))];
    const r = calculateTai([dragon("white")], melds, dragon("white"), { ...ctx, flowers: [flower(2), season(2), flower(1)] })!;
    const names = r.items.map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(["Fully melded", "All pungs", "Half flush", "Small three dragons", "Own flower"]));
    expect(names).not.toContain("Red dragon");
    expect(r.items.find((i) => i.name === "Own flower")!.times).toBe(2);
  });

  it("gives all chows only to a plain discard win", () => {
    const hand = [b(1), b(2), b(3), b(4), b(5), b(6), c(1), c(2), c(3), c(6), c(7), c(8), d(2), d(3), d(4), d(5)];
    expect(calculateTai(hand, [], d(5), ctx)!.items.map((i) => i.name)).toEqual(expect.arrayContaining(["All chows", "Concealed hand"]));
    expect(calculateTai(hand, [], d(5), { ...ctx, flowers: [flower(1)] })!.items.map((i) => i.name)).not.toContain("All chows");
  });

  it("settles the dealer's extra tai only between the dealer and the winner", () => {
    expect(dealerTai(0)).toBe(1);
    expect(dealerTai(2)).toBe(5);
    const selfDrawByNonDealer = settleTai({ playerCount: 4, winner: 1, selfDrawn: true, handTai: 3, dealerSeat: 0, dealerRepeats: 1, base: 50, perTai: 20 });
    expect(selfDrawByNonDealer).toEqual([
      { from: 0, to: 1, amount: 50 + (3 + 3) * 20 },
      { from: 2, to: 1, amount: 50 + 3 * 20 },
      { from: 3, to: 1, amount: 50 + 3 * 20 },
    ]);
    const dealerWinsOnDiscard = settleTai({ playerCount: 4, winner: 0, selfDrawn: false, chucker: 2, handTai: 2, dealerSeat: 0, dealerRepeats: 0, base: 50, perTai: 20 });
    expect(dealerWinsOnDiscard).toEqual([{ from: 2, to: 0, amount: 50 + 3 * 20 }]);
  });
});

describe("Taiwanese with bots", () => {
  it("shanten counts toward five sets and a pair", () => {
    const ready = [b(1), b(2), b(3), b(4), b(5), b(6), c(1), c(2), c(3), c(6), c(7), c(8), d(2), d(3), d(4), d(5)];
    expect(calcShanten(ready, 0, true, 5)).toBe(0);
    expect(calcShanten([...ready, d(5)], 0, true, 5)).toBe(-1);
  });

  it("plays whole hands to the end, keeping every tile and every point", () => {
    for (const seed of ["tw-a", "tw-b", "tw-c", "tw-d", "tw-e", "tw-f", "tw-g", "tw-h"]) {
      let state = initializeGame(TW_RULES, "g", ids, seed);
      state = processAction(state, { type: "system", seq: 0, event: "hand-start" });
      state = runBots(state, () => true, 1, 5000).state;
      expect(state.phase.type).toBe("hand-end");
      expect(everyTile(state)).toHaveLength(144);
      expect(new Set(everyTile(state).map((x) => x.id)).size).toBe(everyTile(state).length);
      expect(state.round.scores.reduce((a, x) => a + x, 0)).toBe(0);
      if (state.phase.type === "hand-end" && state.phase.winners?.length) {
        expect(state.phase.patterns!.every((p) => /\(\d+\)$/.test(p))).toBe(true);
        expect(state.phase.payments!.length).toBeGreaterThan(0);
      }
    }
  });

  it("deals the next hand with the same rules and the dealer's streak", () => {
    let state = initializeGame(TW_RULES, "g", ids, "next");
    state = processAction(state, { type: "system", seq: 0, event: "hand-start" });
    state = runBots(state, () => true, 1, 5000).state;
    const next = processAction(state, { type: "system", seq: state.history.length, event: "round-advance", payload: { seed: "n2" } });
    expect(next.rules.id).toBe("taiwanese");
    expect(next.players.every((p) => p.hand.length === 16)).toBe(true);
  });
});

describe("Taiwanese around the table", () => {
  it("lays the wall out as 18 stacks a side, and breaks it inside the right wall", () => {
    expect(wallStacksPerSide(HKOS_RULES)).toBe(17);
    expect(wallStacksPerSide(TW_RULES)).toBe(18);
    for (const seed of ["w1", "w2", "w3", "w4", "w5"]) {
      const roll = generateDiceRoll(initializeGame(TW_RULES, "g", ids, seed));
      expect(roll.breakIndex).toBe(roll.breakerSeat * 18 + roll.total - 1);
    }
  });

  it("records won hands in the ledger in tai", () => {
    for (const seed of ["l1", "l2", "l3", "l4"]) {
      let state = initializeGame(TW_RULES, "g", ids, seed);
      state = processAction(state, { type: "system", seq: 0, event: "hand-start" });
      state = runBots(state, () => true, 1, 5000).state;
      const entry = ledgerEntryOf(state)!;
      expect(entry.unit).toBe("tai");
      if (entry.winner !== null) {
        expect(describeLedgerEntry(entry, (seat) => `P${seat}`).text).toMatch(/ \d+ Tai[ .]/);
      }
    }
  });
});
