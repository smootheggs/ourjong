import { describe, expect, it } from "vitest";
import { bestCover, checkTurn, isValidSet, newGame, partitionTiles, splitIfPossible, startDraft, tidyTable } from "./index.ts";
import type { Colour, Draft, RummyState, Tile } from "./index.ts";

let nextId = 900;
const n = (colour: Colour, value: number): Tile => ({ id: nextId++, kind: "number", colour, value });
const J = (): Tile => ({ id: nextId++, kind: "joker" });
const show = (sets: readonly (readonly Tile[])[]) => sets.map((s) => s.map((t) => (t.kind === "joker" ? "J" : `${t.colour[0]}${t.value}`)).join(" ")).sort();

function state(table: Tile[][], melded = true, rack: Tile[] = [n("red", 13)]): RummyState {
  const base = newGame([{ name: "A" }, { name: "B" }], "tidy");
  return { ...base, turn: 0, seats: base.seats.map((s, i) => ({ ...s, rack: i === 0 ? rack : [], melded })), table: table.map((tiles, i) => ({ id: `t${i}`, tiles })) };
}
const draftOf = (s: RummyState, table: Tile[][]): Draft => ({ ...startDraft(s), table: table.map((tiles, i) => ({ id: `d${i}`, tiles })), nextSetId: 50 });

describe("partitioning tiles into sets", () => {
  it("splits a run with a tile dropped in the middle", () => {
    const parts = partitionTiles([n("blue", 4), n("blue", 5), n("blue", 6), n("blue", 6), n("blue", 7), n("blue", 8)]);
    expect(show(parts!)).toEqual(["b4 b5 b6", "b6 b7 b8"]);
  });
  it("makes groups and runs together, with a joker", () => {
    const parts = partitionTiles([n("red", 7), n("blue", 7), J(), n("orange", 3), n("orange", 4), n("orange", 5)]);
    expect(parts).not.toBeNull();
    expect(parts!.every(isValidSet)).toBe(true);
  });
  it("says no when the tiles can't all be placed", () => {
    expect(partitionTiles([n("red", 1), n("blue", 5), n("black", 9)])).toBeNull();
  });
  it("covers as much as it can", () => {
    const { sets, rest } = bestCover([n("red", 7), n("blue", 7), n("black", 7), n("orange", 2)]);
    expect(sets).toHaveLength(1);
    expect(rest).toHaveLength(1);
  });
});

describe("the Tidy button", () => {
  it("brings loose sevens together", () => {
    const table = [[n("red", 7), n("blue", 7)], [n("black", 7)], [n("orange", 1), n("orange", 2), n("orange", 3)]];
    const s = state([]);
    const r = tidyTable(s, draftOf(s, table));
    expect(r.outcome).toBe("tidied");
    expect(r.draft.table.every((x) => isValidSet(x.tiles))).toBe(true);
    expect(r.draft.table).toHaveLength(2);
  });
  it("adds a loose tile to the run it continues", () => {
    const table = [[n("red", 6), n("red", 7), n("red", 8)], [n("red", 9)]];
    const s = state([]);
    const r = tidyTable(s, draftOf(s, table));
    expect(show(r.draft.table.map((x) => x.tiles))).toEqual(["r6 r7 r8 r9"]);
    // The run keeps its place and id.
    expect(r.draft.table[0]!.id).toBe("d0");
  });
  it("brings together what it can and leaves the rest", () => {
    const table = [
      [n("red", 3), n("blue", 3)],
      [n("black", 3), n("orange", 11)],
    ];
    const s = state([]);
    const r = tidyTable(s, draftOf(s, table));
    expect(r.outcome).toBe("partial");
    expect(r.loose).toBe(1);
  });
  it("says when there's nothing to do", () => {
    const s = state([]);
    expect(tidyTable(s, draftOf(s, [[n("red", 1), n("red", 2), n("red", 3)]])).outcome).toBe("nothing");
  });
  it("leaves the old sets alone before the first meld", () => {
    const old = [n("red", 6), n("red", 7), n("red", 8)];
    const nine = n("red", 9);
    const s = state([old], false, [nine]);
    const d: Draft = {
      ...startDraft(s),
      table: [
        { id: "t0", tiles: old },
        { id: "s9", tiles: [nine] },
      ],
      rack: [],
    };
    const r = tidyTable(s, d);
    expect(r.outcome).toBe("stuck");
    expect(r.draft.table[0]!.tiles).toBe(old);
  });
  it("keeps the turn legal", () => {
    const run = [n("blue", 4), n("blue", 5), n("blue", 6), n("blue", 7), n("blue", 8)];
    const six = n("blue", 6);
    const s = state([run], true, [six, n("red", 1)]);
    const d: Draft = { ...startDraft(s), table: [{ id: "t0", tiles: [...run, six] }], rack: s.seats[0]!.rack.filter((t) => t.id !== six.id) };
    const r = tidyTable(s, d);
    expect(r.outcome).toBe("tidied");
    expect(checkTurn(s, r.draft).ok).toBe(true);
  });
});

describe("dropping a tile into a run", () => {
  it("splits 4 5 6 7 8 + 6 into 4 5 6 and 6 7 8", () => {
    const s = state([]);
    const d = draftOf(s, [[n("blue", 4), n("blue", 5), n("blue", 6), n("blue", 6), n("blue", 7), n("blue", 8)]]);
    const after = splitIfPossible(d, "d0");
    expect(show(after.table.map((x) => x.tiles))).toEqual(["b4 b5 b6", "b6 b7 b8"]);
  });
  it("leaves a set being built alone", () => {
    const s = state([]);
    const d = draftOf(s, [[n("blue", 4), n("blue", 5), n("red", 9)]]);
    expect(splitIfPossible(d, "d0")).toBe(d);
  });
});
