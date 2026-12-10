import { describe, expect, it } from "vitest";
import type { TileFace } from "@ourjong/engine";
import { EMPTY_HAND, canAdd, deltas, exposedSets, scoreHand, settle } from "./scorer";
import type { ScorerContext } from "./scorer";

const d = (rank: number): TileFace => ({ kind: "suit", suit: "dots", rank } as TileFace);
const b = (rank: number): TileFace => ({ kind: "suit", suit: "bamboo", rank } as TileFace);
const c = (rank: number): TileFace => ({ kind: "suit", suit: "characters", rank } as TileFace);
const red: TileFace = { kind: "dragon", dragon: "red" };
const east: TileFace = { kind: "wind", wind: "east" };
const ctx = (over: Partial<ScorerContext> = {}): ScorerContext => ({ rules: "hk", seatWind: "south", prevailingWind: "east", selfDrawn: true, extras: 0, ...over });

const halfFlush = [d(1), d(2), d(3), d(4), d(4), d(4), d(7), d(8), d(9), red, red, east, east, red];

describe("the mahjong scorer", () => {
  it("scores a Hong Kong hand with the table's own engine, and settles a self-draw", () => {
    const score = scoreHand({ ...EMPTY_HAND, concealed: halfFlush }, ctx());
    expect(score).toMatchObject({ ok: true, unit: "faan", total: 4, minimum: 3 });
    if (!score.ok) return;
    expect(score.lines.map((l) => l.name).sort()).toEqual(["Mixed One Suit", "Red Dragon"]);
    const pay = settle(score, ctx(), { count: 4, winner: 2, discarder: null, dealer: 0, dealerRepeats: 0 });
    expect(pay).toHaveLength(3);
    expect(deltas(4, pay)).toEqual([-17, -17, 51, -17]);
  });

  it("counts house extras and caps at the limit", () => {
    const score = scoreHand({ ...EMPTY_HAND, concealed: halfFlush }, ctx({ extras: 2 }));
    expect(score).toMatchObject({ ok: true, total: 6 });
    const limit = scoreHand({ ...EMPTY_HAND, concealed: halfFlush }, ctx({ extras: 40 }));
    expect(limit).toMatchObject({ ok: true, total: 13 });
  });

  it("knows a plain hand from a non-hand, and counts what's missing", () => {
    const plain = [d(1), d(2), d(3), b(4), b(5), b(6), c(7), c(8), c(9), c(2), c(2), c(2), d(9), d(9)];
    expect(scoreHand({ ...EMPTY_HAND, concealed: plain }, ctx())).toMatchObject({ ok: true, total: 0 });
    const junk = [d(1), d(5), d(9), b(1), b(5), b(9), c(1), c(5), c(9), red, east, d(2), d(3), d(4)];
    expect(scoreHand({ ...EMPTY_HAND, concealed: junk }, ctx())).toMatchObject({ ok: false });
    expect(scoreHand({ ...EMPTY_HAND, concealed: halfFlush.slice(0, 10) }, ctx())).toEqual({ ok: false, reason: "Add 4 more tiles (the winning tile last)" });
  });

  it("reads exposed sets, kongs included, and scores around them", () => {
    expect(exposedSets([d(4), d(4), d(4), d(4), b(1), b(2), b(3)])?.map((m) => m.type)).toEqual(["kong", "chow"]);
    expect(exposedSets([d(4), d(5)])).toBeNull();
    const hand = { ...EMPTY_HAND, exposed: [d(4), d(4), d(4)], concealed: [d(1), d(2), d(3), d(7), d(8), d(9), red, red, east, east, red] };
    expect(scoreHand(hand, ctx())).toMatchObject({ ok: true, total: 4 });
  });

  it("scores Taiwanese with flowers and pays the dealer's extra tai", () => {
    const tw = [d(1), d(2), d(3), d(4), d(5), d(6), d(7), d(8), d(9), b(2), b(3), b(4), c(5), c(6), c(7), red, red];
    const flowers: TileFace[] = [{ kind: "flower", number: 2 }];
    const twCtx = ctx({ rules: "tw", seatWind: "south", selfDrawn: false });
    const score = scoreHand({ concealed: tw, exposed: [], flowers }, twCtx);
    expect(score.ok).toBe(true);
    if (!score.ok) return;
    expect(score.unit).toBe("tai");
    expect(score.lines.some((l) => l.name.startsWith("Own flower"))).toBe(true);
    const pay = settle(score, twCtx, { count: 4, winner: 1, discarder: 0, dealer: 0, dealerRepeats: 1 });
    expect(pay).toEqual([{ from: 0, to: 1, amount: 50 + (score.total + 3) * 20 }]);
  });

  it("allows four of a tile and one of each flower", () => {
    const four = { ...EMPTY_HAND, concealed: [d(5), d(5), d(5), d(5)] };
    expect(canAdd(four, d(5))).toBe(false);
    expect(canAdd(four, d(6))).toBe(true);
    expect(canAdd({ ...EMPTY_HAND, flowers: [{ kind: "flower", number: 1 }] }, { kind: "flower", number: 1 })).toBe(false);
  });
});
