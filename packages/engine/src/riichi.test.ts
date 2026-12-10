import { describe, expect, it } from "vitest";
import { basicPoints, countDora, doraOf, riichiWaits, scoreRiichi, settleNoten, settleRiichi } from "./riichi.ts";
import type { Meld, SuitName, Tile, TileFace } from "./types.ts";

// Tenhou notation: 123m (萬), 456p (筒), 789s (索), 1-7z (East South West North, White Green Red).
let nextId = 1000;
const SUITS: Record<string, SuitName> = { m: "characters", p: "dots", s: "bamboo" };
const HONORS: TileFace[] = [
  { kind: "wind", wind: "east" },
  { kind: "wind", wind: "south" },
  { kind: "wind", wind: "west" },
  { kind: "wind", wind: "north" },
  { kind: "dragon", dragon: "white" },
  { kind: "dragon", dragon: "green" },
  { kind: "dragon", dragon: "red" },
];
function tiles(text: string): Tile[] {
  const out: Tile[] = [];
  for (const [, digits, suit] of text.matchAll(/(\d+)([mpsz])/g)) {
    for (const d of digits!) {
      const n = Number(d);
      const face: TileFace = suit === "z" ? HONORS[n - 1]! : { kind: "suit", suit: SUITS[suit!]!, rank: (n === 0 ? 5 : n) as 1 };
      out.push({ id: nextId++, face, copy: 0, ...(n === 0 ? { attributes: { red: true } } : {}) });
    }
  }
  return out;
}
const one = (text: string) => tiles(text)[0]!;
const meld = (type: Meld["type"], text: string, isOpen = true): Meld => ({ type, tiles: tiles(text), isOpen, ...(type === "kong" ? { kongVariant: isOpen ? "exposed" : "concealed" } : {}) });
const names = (s: { items: readonly { name: string }[] } | null) => s?.items.map((y) => y.name);
const EAST = { seatWind: "south", roundWind: "east" } as const;

describe("Riichi scoring", () => {
  it("riichi, tsumo and pinfu: 20 fu 3 han, paid 700/1300", () => {
    const s = scoreRiichi(tiles("23m456m234p678s99p"), [], one("4m"), { ...EAST, tsumo: true, riichi: true })!;
    expect(names(s)).toEqual(["Riichi", "Fully Concealed Hand", "Pinfu"]);
    expect([s.han, s.fu, s.basic]).toEqual([3, 20, 640]);
    expect(settleRiichi({ playerCount: 4, winner: 1, dealerSeat: 0, tsumo: true, basic: s.basic, honba: 0 }).map((p) => p.amount)).toEqual([1300, 700, 700]);
  });

  it("a kanchan wait is not pinfu", () => {
    const s = scoreRiichi(tiles("24m456m234p678s99p"), [], one("3m"), { ...EAST, tsumo: false, riichi: true })!;
    expect(names(s)).toEqual(["Riichi"]);
    expect(s.fu).toBe(40); // 20 + 10 closed ron + 2 kanchan, rounded up
  });

  it("seven pairs: 25 fu", () => {
    const s = scoreRiichi(tiles("1133m5577p22s66z4z"), [], one("4z"), { ...EAST, tsumo: false, riichi: true })!;
    expect(names(s)).toEqual(["Riichi", "Seven Pairs"]);
    expect([s.han, s.fu, s.basic]).toEqual([3, 25, 800]);
    expect(settleRiichi({ playerCount: 4, winner: 2, dealerSeat: 0, tsumo: false, chucker: 3, basic: s.basic, honba: 1 })).toEqual([{ from: 3, to: 2, amount: 3500 }]);
  });

  it("an open hand with no yaku cannot win", () => {
    const s = scoreRiichi(tiles("456p789s33z45s"), [meld("chow", "123m")], one("6s"), { ...EAST, tsumo: false })!;
    expect(s.hasYaku).toBe(false);
    expect(s.basic).toBe(0);
  });

  it("open all simples (kuitan) is a yaku, and open hands score at least 30 fu", () => {
    const s = scoreRiichi(tiles("456p678s33p45s"), [meld("chow", "234m")], one("6s"), { ...EAST, tsumo: false })!;
    expect(names(s)).toEqual(["All Simples"]);
    expect(s.fu).toBe(30);
    expect(s.basic).toBe(240);
  });

  it("triplets on a shanpon ron: the ron pung is open, mangan by fu", () => {
    const s = scoreRiichi(tiles("222m555p888s99s77z"), [], one("9s"), { ...EAST, tsumo: false })!;
    expect(names(s)).toEqual(["All Triplets", "Three Concealed Triplets"]);
    expect(s.fu).toBe(50);
    expect(s.limit).toBe("Mangan");
    expect(settleRiichi({ playerCount: 4, winner: 1, dealerSeat: 0, tsumo: false, chucker: 0, basic: s.basic, honba: 0 })[0]!.amount).toBe(8000);
  });

  it("the same hand on tsumo is four concealed triplets", () => {
    const s = scoreRiichi(tiles("222m555p888s99s77z"), [], one("9s"), { ...EAST, tsumo: true })!;
    expect(names(s)).toEqual(["Four Concealed Triplets"]);
    expect(s.limit).toBe("Yakuman");
  });

  it("dragon pungs, half flush and dora", () => {
    const s = scoreRiichi(tiles("555z123m11m66z"), [meld("pung", "777z")], one("6z"), { ...EAST, tsumo: false, doraIndicators: tiles("9m") })!;
    expect(names(s)).toEqual(["Big Three Dragons"]);
    expect(s.basic).toBe(8000);
  });

  it("half flush with a dragon, open, plus dora and a red five", () => {
    const s = scoreRiichi(tiles("123m406m55z78m"), [meld("pung", "777z")], one("9m"), { ...EAST, tsumo: false, doraIndicators: tiles("8m") })!;
    expect(names(s)).toEqual(["Red Dragon", "Pure Straight", "Half Flush", "Dora", "Red Five"]);
    expect(s.han).toBe(1 + 1 + 2 + 1 + 1);
    expect(s.limit).toBe("Haneman");
  });

  it("thirteen orphans and nine gates are yakuman", () => {
    expect(scoreRiichi(tiles("19m19p19s1234567z"), [], one("1m"), { ...EAST, tsumo: false })!.limit).toBe("Yakuman");
    const gates = scoreRiichi(tiles("1112345678999m"), [], one("5m"), { ...EAST, tsumo: false })!;
    expect(names(gates)).toEqual(["Nine Gates"]);
    expect(settleRiichi({ playerCount: 4, winner: 0, dealerSeat: 0, tsumo: false, chucker: 1, basic: gates.basic, honba: 0 })[0]!.amount).toBe(48000);
  });

  it("pure straight, mixed triple sequence, outside hands", () => {
    expect(names(scoreRiichi(tiles("123456789p11z23s"), [], one("1s"), { ...EAST, tsumo: false, riichi: true }))).toContain("Pure Straight");
    expect(names(scoreRiichi(tiles("123m123p123s99m45s"), [], one("6s"), { ...EAST, tsumo: false, riichi: true }))).toEqual(["Riichi", "Pinfu", "Mixed Triple Sequence"]);
    expect(names(scoreRiichi(tiles("123m789p123s99m78s"), [], one("9s"), { ...EAST, tsumo: false, riichi: true }))).toEqual(["Riichi", "Pinfu", "Fully Outside Hand"]);
  });

  it("not a complete hand", () => {
    expect(scoreRiichi(tiles("123m456p789s1357z"), [], one("2z"), { ...EAST, tsumo: true })).toBeNull();
  });

  it("limits", () => {
    expect(basicPoints(4, 30)).toEqual({ basic: 1920, limit: "" });
    expect(basicPoints(4, 40)).toEqual({ basic: 2000, limit: "Mangan" });
    expect(basicPoints(7, 30).limit).toBe("Haneman");
    expect(basicPoints(13, 30).limit).toBe("Counted Yakuman");
  });
});

describe("dora, waits and draws", () => {
  it("indicators point at the next tile, wrapping", () => {
    const idx = (t: string) => [9, 17, 27, 30, 33, 32, 31][["1m", "9m", "1z", "4z", "5z", "6z", "7z"].indexOf(t)]!;
    expect(doraOf(idx("9m"))).toBe(idx("1m"));
    expect(doraOf(idx("4z"))).toBe(idx("1z"));
    expect(doraOf(idx("5z"))).toBe(idx("6z")); // white → green
    expect(doraOf(idx("7z"))).toBe(idx("5z")); // red → white
    expect(countDora(tiles("222m3m"), tiles("1m"))).toBe(3);
  });

  it("waits", () => {
    expect(riichiWaits(tiles("23m456m234p678s99p"), 0)).toEqual([9, 12, 15]);
    expect(riichiWaits(tiles("1133m5577p22s66z4z"), 0)).toEqual([30]);
    expect(riichiWaits(tiles("19m19p19s1234567z"), 0)).toHaveLength(13);
    expect(riichiWaits(tiles("1234m"), 3)).toEqual([9, 12]);
    expect(riichiWaits(tiles("123m456p789s1357z"), 0)).toEqual([]);
  });

  it("noten payments split 3000", () => {
    expect(settleNoten(4, [1])).toEqual([0, 2, 3].map((from) => ({ from, to: 1, amount: 1000 })));
    expect(settleNoten(4, [0, 2]).map((p) => p.amount)).toEqual([750, 750, 750, 750]);
    expect(settleNoten(4, [0, 1, 2])).toEqual([0, 1, 2].map((to) => ({ from: 3, to, amount: 1000 })));
    expect(settleNoten(4, [])).toEqual([]);
  });
});
