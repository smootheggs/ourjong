import { describe, expect, it } from "vitest";
import { RIICHI_RULES, initializeGame } from "./game.ts";
import { nextRoundInfo, processAction } from "./moves.ts";
import { runBots } from "./ai/bot.ts";
import { isFuriten, mayDeclareKong, riichiCanRon, riichiDiscards, riichiStateOf, tableCounters, waitsOf } from "./riichi-game.ts";
import type { GameAction, GameState, SeatIndex, SuitName, Tile, TileFace } from "./types.ts";

const IDS: [string, string, string, string] = ["a", "b", "c", "d"];
const start = (seed: string) => initializeGame(RIICHI_RULES, "jp", IDS, seed);
const handStart = (s: GameState) => processAction(s, { type: "system", seq: s.history.length, event: "hand-start" });
const advance = (s: GameState) => processAction(s, { type: "system", seq: s.history.length, event: "round-advance" });
const total = (s: GameState) => s.round.scores.reduce((a, b) => a + b, 0) + tableCounters(s.round).sticks * 1000;

// Hand-built hands, in Tenhou notation, with ids that do not clash with the wall's.
let nextId = 5000;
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
      out.push({ id: nextId++, face: suit === "z" ? HONORS[n - 1]! : { kind: "suit", suit: SUITS[suit!]!, rank: n as 1 }, copy: 0 });
    }
  }
  return out;
}
const withHand = (s: GameState, seat: SeatIndex, hand: string, drawn?: string): GameState => ({
  ...s,
  players: s.players.map((p) => (p.seat === seat ? { ...p, hand: tiles(hand), drawnTile: drawn ? tiles(drawn)[0]! : null } : p)),
});

describe("a Riichi deal", () => {
  it("has a 14-tile dead wall, 70 to draw, three red fives and one indicator up", () => {
    const s = start("deal");
    expect(s.wall.deadWall).toHaveLength(14);
    expect(s.wall.liveTiles).toHaveLength(70);
    const all = [...s.wall.liveTiles, ...s.wall.deadWall, ...s.players.flatMap((p) => p.hand)];
    expect(all.filter((t) => t.attributes?.red === true)).toHaveLength(3);
    expect(riichiStateOf(s).revealed).toBe(1);
  });
});

describe("riichi, furiten and the draw", () => {
  it("declares riichi: the stick goes down and the hand is locked", () => {
    let s = handStart(start("riichi"));
    s = withHand(s, 0, "23m456m234p678s99p", "1z");
    expect(riichiDiscards(s, 0).map((t) => t.face)).toEqual([{ kind: "wind", wind: "east" }]);
    const east = s.players[0]!.drawnTile!;
    s = processAction(s, { type: "declare", seq: s.history.length, seat: 0, declaration: "riichi", payload: { tileId: east.id } });
    expect(riichiStateOf(s).riichi[0]).toBe(true);
    expect(riichiStateOf(s).doubleRiichi[0]).toBe(true); // first discard, no calls
    expect(s.round.scores[0]).toBe(-1000);
    expect(tableCounters(s.round).sticks).toBe(1);
    expect(s.players[0]!.discards[0]!.flags?.riichi).toBe(true);
    expect(total(s)).toBe(0);

    // Later, a riichi hand may only throw the tile it drew.
    s = runBots(s, (seat) => seat !== 0, 1).state;
    if (s.phase.type === "action" && s.phase.seat === 0) {
      const other = s.players[0]!.hand[0]!;
      expect(() => processAction(s, { type: "discard", seq: s.history.length, seat: 0, tile: other, fromDraw: false })).toThrow(/must discard the tile it drew/);
    }
  });

  it("riichi is refused when the discard leaves no wait", () => {
    let s = handStart(start("no-riichi"));
    s = withHand(s, 0, "13m469p2588s1357z", "9m");
    expect(riichiDiscards(s, 0)).toEqual([]);
    expect(() => processAction(s, { type: "declare", seq: s.history.length, seat: 0, declaration: "riichi", payload: { tileId: s.players[0]!.drawnTile!.id } })).toThrow();
  });

  it("a wait in your own river is furiten: no ron on any wait", () => {
    let s = handStart(start("furiten"));
    s = withHand(s, 1, "23m456m234p678s99p");
    expect(waitsOf(s.players[1]!)).toEqual([9, 12, 15]);
    const ron = tiles("4m")[0]!;
    expect(riichiCanRon(s, 1, ron)).toBe(true); // pinfu
    s = { ...s, players: s.players.map((p) => (p.seat === 1 ? { ...p, discards: [{ tile: tiles("1m")[0]!, order: 0 }] } : p)) };
    expect(isFuriten(s, 1)).toBe(true);
    expect(riichiCanRon(s, 1, ron)).toBe(false);
  });

  it("no yaku, no ron: a closed hand that is not riichi and has no yaku of its own", () => {
    let s = handStart(start("yakuless"));
    s = withHand(s, 1, "24m456m234p678s99p");
    expect(riichiCanRon(s, 1, tiles("3m")[0]!)).toBe(false);
  });

  it("an exhaustive draw pays the ready seats and keeps a ready dealer", () => {
    let s = handStart(start("draw"));
    s = withHand(s, 0, "23m456m234p678s99p", "9z".replace("9", "1"));
    s = { ...s, wall: { ...s.wall, liveTiles: [] } };
    s = processAction(s, { type: "discard", seq: s.history.length, seat: 0, tile: s.players[0]!.drawnTile!, fromDraw: true });
    // Nobody can call the last discard, so the hand is drawn.
    if (s.phase.type === "claim-window") {
      for (const seat of new Set(s.phase.availableClaims.map((c) => c.seat))) s = processAction(s, { type: "pass", seq: s.history.length, seat });
    }
    expect(s.phase.type).toBe("hand-end");
    if (s.phase.type !== "hand-end") return;
    expect(s.phase.reason).toBe("exhaustive-draw");
    const ready = s.phase.riichi?.tenpai ?? [];
    expect(ready).toContain(0);
    expect(s.round.scores[0]).toBe(ready.length === 4 ? 0 : 3000 / ready.length);
    const next = nextRoundInfo(s)!;
    expect(next.dealerSeat).toBe(0);
    expect(next.carryOver).toEqual({ honba: 1, sticks: 0 });
  });
});

describe("bots play whole Riichi matches", () => {
  it("points are conserved and the match ends", () => {
    let wins = 0;
    let riichis = 0;
    let yaku = new Set<string>();
    for (let g = 0; g < 6; g++) {
      let s = start(`match-${g}`);
      let hands = 0;
      while (s.phase.type !== "game-end" && hands < 40) {
        s = handStart(s);
        s = runBots(s, () => true, ((g % 3) + 1) as 1 | 2 | 3, 5000).state;
        expect(s.phase.type).toBe("hand-end");
        if (s.phase.type !== "hand-end") break;
        expect(total(s)).toBe(0);
        if (s.phase.winners?.length) {
          wins++;
          expect(s.phase.riichi?.yaku?.length).toBeGreaterThan(0);
          s.phase.riichi?.yaku?.forEach((y) => yaku.add(y.name));
        }
        riichis += s.history.filter((a: GameAction) => a.type === "declare").length;
        hands++;
        s = advance(s);
      }
      expect(s.phase.type).toBe("game-end");
    }
    expect(wins).toBeGreaterThan(10);
    expect(riichis).toBeGreaterThan(5);
    expect(yaku.has("Riichi")).toBe(true);
  });
});

describe("kongs in Riichi", () => {
  const kongMeld = (text: string) => ({ type: "kong" as const, tiles: tiles(text), isOpen: false, kongVariant: "concealed" as const });
  const ready = (seed: string) => {
    const s = withHand(handStart(start(seed)), 0, "1111m23456p789s1z", "2z");
    expect(s.phase).toMatchObject({ type: "action", seat: 0 });
    return s;
  };
  const kong = (s: GameState): GameAction => ({ type: "kong", seq: s.history.length, seat: 0, variant: "concealed", tiles: s.players[0]!.hand.slice(0, 4) });

  it("may declare a concealed kong while the wall lasts", () => {
    const s = ready("kong-ok");
    expect(mayDeclareKong(s)).toBe(true);
    expect(() => processAction(s, kong(s))).not.toThrow();
  });
  it("no fifth kong: four is the most a hand has", () => {
    let s = ready("kong-five");
    s = { ...s, players: s.players.map((p) => (p.seat === 0 ? p : { ...p, melds: p.seat === 1 ? [kongMeld("2222m"), kongMeld("3333m")] : p.seat === 2 ? [kongMeld("4444m")] : [kongMeld("5555m")] })) };
    expect(mayDeclareKong(s)).toBe(false);
    expect(() => processAction(s, kong(s))).toThrow(/kong/i);
  });
  it("no kong once the live wall is empty (nothing to replace from)", () => {
    let s = ready("kong-last");
    s = { ...s, wall: { ...s.wall, liveTiles: [] } };
    expect(mayDeclareKong(s)).toBe(false);
    expect(() => processAction(s, kong(s))).toThrow(/kong/i);
  });
});
