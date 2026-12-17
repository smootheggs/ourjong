import { describe, expect, it } from "vitest";
import {
  INITIAL_MELD,
  arrangeSet,
  TILE_COUNT,
  allTiles,
  botTurn,
  buildTileSet,
  checkTurn,
  commitTurn,
  drawTile,
  moveTile,
  moveTiles,
  newGame,
  nextRound,
  orderSet,
  planRack,
  rackPenalty,
  readSet,
  runBots,
  sortRack,
  startDraft,
} from "./index.ts";
import type { Colour, Draft, RummyState, SeatConfig, Tile } from "./index.ts";

let nextId = 500;
const n = (colour: Colour, value: number): Tile => ({ id: nextId++, kind: "number", colour, value });
const J = (): Tile => ({ id: nextId++, kind: "joker" });
const values = (tiles: readonly Tile[]) => tiles.map((t) => (t.kind === "joker" ? "J" : t.value));

const people: SeatConfig[] = [{ name: "Ava" }, { name: "Mum" }];
const bots: SeatConfig[] = [
  { name: "Novice", bot: 1 },
  { name: "Intermediate", bot: 2 },
  { name: "Expert", bot: 3 },
  { name: "Expert 2", bot: 3 },
];

/** A state with chosen racks and table, for rule tests. */
function rigged(racks: Tile[][], table: Tile[][] = [], melded = [false, false]): RummyState {
  const base = newGame(people, "rig");
  return {
    ...base,
    turn: 0,
    seats: base.seats.map((s, i) => ({ ...s, rack: racks[i] ?? [], melded: melded[i] ?? false })),
    table: table.map((tiles, i) => ({ id: `t${i}`, tiles })),
    pool: base.pool.slice(0, 5),
  };
}

/** Moves a list of rack tiles into one new set. */
function meld(state: RummyState, draft: Draft, tiles: Tile[]): Draft {
  const id = `s${draft.nextSetId}`;
  let d = moveTile(state, draft, tiles[0]!.id, { kind: "new" });
  for (const t of tiles.slice(1)) d = moveTile(state, d, t.id, { kind: "set", setId: id });
  return d;
}

describe("tiles", () => {
  it("has 106: two of 1-13 in four colours, and two jokers", () => {
    const tiles = buildTileSet();
    expect(tiles).toHaveLength(TILE_COUNT);
    expect(new Set(tiles.map((t) => t.id)).size).toBe(TILE_COUNT);
    expect(tiles.filter((t) => t.kind === "joker")).toHaveLength(2);
  });

  it("sorts a rack by runs or by groups, jokers last", () => {
    const rack = [n("blue", 3), J(), n("red", 7), n("red", 3)];
    expect(sortRack(rack, "runs").map((t) => (t.kind === "joker" ? "J" : `${t.colour}${t.value}`))).toEqual(["red3", "red7", "blue3", "J"]);
    expect(sortRack(rack, "groups").map((t) => (t.kind === "joker" ? "J" : `${t.colour}${t.value}`))).toEqual(["red3", "blue3", "red7", "J"]);
  });
});

describe("sets", () => {
  it("reads runs and groups", () => {
    expect(readSet([n("red", 5), n("red", 3), n("red", 4)])).toMatchObject({ ok: true, kind: "run", points: 12 });
    expect(readSet([n("red", 9), n("blue", 9), n("black", 9)])).toMatchObject({ ok: true, kind: "group", points: 27 });
    expect(readSet([n("red", 9), n("blue", 9), n("black", 9), n("orange", 9)]).ok).toBe(true);
  });

  it("refuses what isn't a set, and says why", () => {
    expect(readSet([n("red", 7), n("red", 8)])).toEqual({ ok: false, reason: "Not a set yet: add a third tile" });
    expect(readSet([n("red", 7), n("blue", 8), n("red", 9)]).ok).toBe(false);
    expect(readSet([n("red", 9), n("red", 9), n("blue", 9)]).ok).toBe(false);
    expect(readSet([n("red", 12), n("red", 13), n("red", 1)]).ok).toBe(false); // no wrapping
    expect(readSet([n("red", 1), n("red", 2), n("red", 4)])).toEqual({ ok: false, reason: "There's a gap in this run" });
  });

  it("lets jokers fill gaps and ends, valued as what they stand for", () => {
    const run = readSet([n("blue", 4), J(), n("blue", 6)]);
    expect(run).toMatchObject({ ok: true, kind: "run", points: 15 });
    expect(values(orderSet([n("blue", 6), J(), n("blue", 4)]))).toEqual([4, "J", 6]);
    // A spare joker goes on the high end while there is room, then below.
    expect(readSet([n("red", 12), n("red", 13), J()])).toMatchObject({ ok: true, start: 11, points: 36 });
    expect(readSet([n("red", 8), J(), J()])).toMatchObject({ ok: true, points: 27 }); // 8 9 10 (27) beats 8 8 8 (24)
    expect(readSet([n("red", 9), n("blue", 9), J()])).toMatchObject({ ok: true, kind: "group", points: 27 });
  });

  it("never lets a run pass 13", () => {
    const thirteen = Array.from({ length: 13 }, (_, i) => n("black", i + 1));
    expect(readSet(thirteen).ok).toBe(true);
    expect(readSet([...thirteen, J()]).ok).toBe(false);
  });
});

describe("a turn", () => {
  it("needs a first meld of 30 from your own tiles", () => {
    const low = [n("red", 1), n("red", 2), n("red", 3)];
    const high = [n("blue", 10), n("blue", 11), n("blue", 12)];
    const state = rigged([[...low, ...high, n("black", 5)], [n("red", 9)]]);
    let draft = meld(state, startDraft(state), low);
    expect(checkTurn(state, draft)).toMatchObject({ ok: false, meldPoints: 6, message: `First meld: 6 of ${INITIAL_MELD}` });
    draft = meld(state, draft, high);
    expect(checkTurn(state, draft)).toMatchObject({ ok: true, meldPoints: 39 });
    const after = commitTurn(state, draft);
    expect(after.seats[0]!.melded).toBe(true);
    expect(after.seats[0]!.rack).toHaveLength(1);
    expect(after.turn).toBe(1);
  });

  it("keeps the table off limits until you have melded", () => {
    const onTable = [n("orange", 5), n("orange", 6), n("orange", 7)];
    const mine = [n("orange", 8), n("blue", 10), n("blue", 11), n("blue", 12)];
    const state = rigged([mine, [n("red", 9)]], [onTable]);
    let draft = moveTile(state, startDraft(state), mine[0]!.id, { kind: "set", setId: "t0" });
    draft = meld(state, draft, mine.slice(1));
    expect(checkTurn(state, draft).ok).toBe(false);
    expect(checkTurn(state, draft).message).toMatch(/first meld/i);
  });

  it("lets a melded player rearrange the table, as long as every set is whole at the end", () => {
    const run = [n("black", 7), n("black", 8), n("black", 9), n("black", 10)];
    const mine = [n("red", 10), n("blue", 10)];
    const state = rigged([mine, [n("red", 1)]], [run], [true, false]);
    // Take the black 10 off the run and make 10 10 10.
    let draft = moveTile(state, startDraft(state), run[3]!.id, { kind: "new" });
    expect(checkTurn(state, draft).ok).toBe(false); // the 10 alone isn't a set, and nothing played
    draft = moveTile(state, draft, mine[0]!.id, { kind: "set", setId: "s1" });
    expect(checkTurn(state, draft).problems.get("s1")).toBe("Not a set yet: add a third tile");
    draft = moveTile(state, draft, mine[1]!.id, { kind: "set", setId: "s1" });
    const check = checkTurn(state, draft);
    expect(check.ok).toBe(true);
    const after = commitTurn(state, draft);
    expect(after.table).toHaveLength(2);
    expect(after.end).toEqual({ reason: "out", winner: 0 });
  });

  it("moves several tiles at once, into one new set", () => {
    const mine = [n("blue", 10), n("blue", 11), n("blue", 12), n("red", 1)];
    const state = rigged([mine, [n("red", 2)]]);
    const draft = moveTiles(
      state,
      startDraft(state),
      mine.slice(0, 3).map((t) => t.id),
      { kind: "new" },
    );
    expect(draft.table).toHaveLength(1);
    expect(values(draft.table[0]!.tiles)).toEqual([10, 11, 12]);
    expect(checkTurn(state, draft)).toMatchObject({ ok: true, meldPoints: 33 });
    const back = moveTiles(state, draft, [mine[0]!.id, mine[1]!.id], { kind: "rack" });
    expect(back.rack).toHaveLength(3);
  });

  it("never lets a table tile into a rack", () => {
    const run = [n("black", 7), n("black", 8), n("black", 9)];
    const state = rigged([[n("red", 1)], [n("red", 2)]], [run], [true, true]);
    const start = startDraft(state);
    expect(moveTile(state, start, run[0]!.id, { kind: "rack" })).toBe(start);
    // A hand-built draft that does it anyway is refused.
    const forged: Draft = { table: [{ id: "t0", tiles: run.slice(1) }], rack: [...state.seats[0]!.rack, run[0]!], nextSetId: 1 };
    expect(checkTurn(state, forged).ok).toBe(false);
    expect(() => commitTurn(state, forged)).toThrow();
  });

  it("draws a tile, passes on an empty pool, and ends a blocked round with the lowest rack", () => {
    let state = rigged([[n("red", 13)], [n("blue", 2)]]);
    state = drawTile(state);
    expect(state.seats[0]!.rack).toHaveLength(2);
    state = { ...state, pool: [] };
    state = drawTile(state); // seat 1 passes
    expect(state.end).toBeNull();
    state = drawTile(state); // seat 0 passes: everyone has
    expect(state.end).toEqual({ reason: "blocked", winner: 1 });
    expect(state.roundScores!.reduce((a, b) => a + b, 0)).toBe(0);
    expect(state.roundScores![1]).toBe(rackPenalty(state.seats[0]!.rack) - 2);
  });

  it("charges 30 for a joker left on the rack", () => {
    expect(rackPenalty([J(), n("red", 4)])).toBe(34);
  });
});

describe("bots", () => {
  it("make a legal first meld when they can, and draw when they can't", () => {
    const rack = [n("red", 10), n("blue", 10), n("black", 10), n("orange", 2), n("orange", 3)];
    const state = rigged([rack, [n("red", 1)]]);
    for (const level of [1, 2, 3] as const) {
      const draft = botTurn(state, level)!;
      expect(checkTurn(state, draft).ok).toBe(true);
      expect(draft.rack).toHaveLength(2);
    }
    const poor = rigged([[n("red", 1), n("red", 2), n("red", 3), n("blue", 9)], [n("red", 1)]]);
    expect(botTurn(poor, 3)).toBeNull();
  });

  it("add to the table once melded (intermediate and up), novices don't", () => {
    const run = [n("black", 7), n("black", 8), n("black", 9)];
    const state = rigged([[n("black", 10), n("red", 1)], [n("red", 2)]], [run], [true, true]);
    expect(botTurn(state, 1)).toBeNull();
    const draft = botTurn(state, 2)!;
    expect(draft.rack.map((t) => t.id)).toEqual([state.seats[0]!.rack[1]!.id]);
  });

  it("rearranges the table to finish a pair (intermediate and up)", () => {
    const four = [n("black", 7), n("black", 8), n("black", 9), n("black", 10)];
    const pair = [n("red", 10), n("blue", 10)];
    const state = rigged([[...pair, n("orange", 1)], [n("red", 2)]], [four], [true, true]);
    expect(botTurn(state, 1)).toBeNull();
    for (const level of [2, 3] as const) {
      const draft = botTurn(state, level)!;
      expect(checkTurn(state, draft).ok).toBe(true);
      expect(draft.rack).toHaveLength(1);
    }
  });

  it("play whole rounds to the end, keeping every tile and every point", { timeout: 60_000 }, () => {
    for (let game = 0; game < 10; game++) {
      const seats = bots.slice(0, 2 + (game % 3));
      let state = newGame(seats, `sim-${game}`);
      state = runBots(state);
      expect(state.end).not.toBeNull();
      expect(allTiles(state)).toHaveLength(TILE_COUNT);
      expect(new Set(allTiles(state).map((t) => t.id)).size).toBe(TILE_COUNT);
      expect(state.table.every((s) => readSet(s.tiles).ok)).toBe(true);
      expect(state.scores.reduce((a, b) => a + b, 0)).toBe(0);
      const again = runBots(nextRound(state, `sim-${game}-2`));
      expect(again.round).toBe(2);
      expect(again.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it("deals the same game from the same seed", () => {
    const a = newGame(bots.slice(0, 3), "same");
    const b = newGame(bots.slice(0, 3), "same");
    expect(a).toEqual(b);
    expect(a.seats.every((s) => s.rack.length === 14)).toBe(true);
    expect(a.pool).toHaveLength(TILE_COUNT - 42);
  });
});

describe("the rack's sort buttons", () => {
  it("gathers groups (7 7 7): sets of three or four colours, then pairs, then the rest", () => {
    const rack = [n("red", 7), n("blue", 7), n("black", 7), n("red", 7), n("red", 3), n("blue", 3), n("orange", 9), J()];
    const plan = readyPlan(planRack(rack, "groups"));
    expect(plan.sets).toEqual([["red7", "blue7", "black7"]]);
    expect(plan.pairs).toEqual([["red3", "blue3"]]);
    expect(plan.rest).toEqual(["red7", "orange9", "J"]);
  });

  it("finds runs (7 8 9) in each colour, using a second copy for a second run", () => {
    const rack = [n("blue", 5), n("blue", 4), n("blue", 6), n("blue", 9), n("blue", 10), n("blue", 5), n("red", 1)];
    const plan = readyPlan(planRack(rack, "runs"));
    expect(plan.sets).toEqual([["blue4", "blue5", "blue6"]]);
    expect(plan.pairs).toEqual([["blue9", "blue10"]]);
    expect(plan.rest).toEqual(["red1", "blue5"]);
  });

  it("keeps every tile exactly once", () => {
    const rack = newGame(people, "plan").seats[0]!.rack;
    for (const by of ["runs", "groups"] as const) {
      const plan = planRack(rack, by);
      const all = [...plan.sets.flat(), ...plan.pairs.flat(), ...plan.rest].map((t) => t.id).sort((a, b) => a - b);
      expect(all).toEqual(rack.map((t) => t.id).sort((a, b) => a - b));
      expect(plan.sets.every((s) => readSet(s).ok)).toBe(true);
    }
  });
});

function readyPlan(plan: ReturnType<typeof planRack>) {
  const name = (t: Tile) => (t.kind === "joker" ? "J" : `${t.colour}${t.value}`);
  return { sets: plan.sets.map((s) => s.map(name)), pairs: plan.pairs.map((s) => s.map(name)), rest: plan.rest.map(name) };
}

describe("sets tidy themselves while you build them", () => {
  it("a run in the making reads low to high, a joker in the gap it fills", () => {
    expect(values(arrangeSet([n("red", 9), n("red", 7)]))).toEqual([7, 9]);
    expect(values(arrangeSet([J(), n("red", 9), n("red", 7)]))).toEqual([7, "J", 9]);
    // A gap wider than the jokers: they fill what they can, from the bottom.
    expect(values(arrangeSet([n("blue", 10), J(), n("blue", 6)]))).toEqual([6, "J", 10]);
  });
  it("a group in the making sorts by colour, jokers last", () => {
    const out = arrangeSet([n("black", 5), J(), n("red", 5)]);
    expect(out.map((t) => (t.kind === "joker" ? "J" : t.colour))).toEqual(["red", "black", "J"]);
  });
  it("a mix sorts by number, then colour; a valid set keeps its proper order", () => {
    expect(values(arrangeSet([n("red", 8), n("blue", 3), n("red", 3)]))).toEqual([3, 3, 8]);
    expect(values(arrangeSet([n("red", 12), J(), n("red", 11)]))).toEqual([11, 12, "J"]);
  });
  it("moving tiles keeps every set on the table in order", () => {
    const a = n("orange", 4);
    const b = n("orange", 6);
    const c = n("orange", 5);
    const state = rigged([[a, b, c], []]);
    let draft = startDraft(state);
    draft = moveTile(state, draft, b.id, { kind: "new" });
    draft = moveTile(state, draft, a.id, { kind: "set", setId: draft.table[0]!.id });
    expect(values(draft.table[0]!.tiles)).toEqual([4, 6]);
    draft = moveTile(state, draft, c.id, { kind: "set", setId: draft.table[0]!.id });
    expect(values(draft.table[0]!.tiles)).toEqual([4, 5, 6]);
  });
});
