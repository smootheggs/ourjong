import { describe, expect, it } from "vitest";
import type { Tile } from "@ourjong/rummy";
import { arrangeRack, clock, defaultSetup, peopleIn, seatConfigs, sortedOrder, withPlayerCount, withSeat } from "./model";

const t = (id: number, colour: "red" | "blue", value: number): Tile => ({ id, kind: "number", colour, value });

describe("Rummy Tiles setup", () => {
  it("names people and numbers bots", () => {
    let setup = withPlayerCount(defaultSetup(2), 3);
    setup = withSeat(setup, 0, { name: "  Ava  " });
    expect(seatConfigs(setup)).toEqual([
      { name: "Ava" },
      { name: "Bot 1 · Intermediate", bot: 2 },
      { name: "Bot 2 · Intermediate", bot: 2 },
    ]);
  });

  it("keeps the first seat a person and tells same-named people apart", () => {
    let setup = withPlayerCount(defaultSetup(1), 2);
    setup = withSeat(setup, 0, { kind: "bot", name: "Sam" });
    setup = withSeat(setup, 1, { kind: "person", name: "sam" });
    const seats = seatConfigs(setup);
    expect(seats.map((s) => s.name)).toEqual(["Sam", "sam 2"]);
    expect(peopleIn(seats)).toEqual([0, 1]);
  });

  it("keeps two to four seats", () => {
    expect(withPlayerCount(defaultSetup(1), 9).seats).toHaveLength(4);
    expect(withPlayerCount(defaultSetup(1), 1).seats).toHaveLength(2);
  });
});

describe("the rack's order", () => {
  it("follows the player's order, with new tiles at the end", () => {
    const rack = [t(1, "red", 5), t(2, "blue", 5), t(3, "red", 4)];
    expect(arrangeRack(rack, [3, 1]).map((x) => x.id)).toEqual([3, 1, 2]);
    expect(sortedOrder(rack, "runs")).toEqual([3, 1, 2]);
    expect(sortedOrder(rack, "groups")).toEqual([3, 1, 2]);
  });

  it("shows the clock as m:ss", () => {
    expect(clock(42_000)).toBe("0:42");
    expect(clock(120_000)).toBe("2:00");
    expect(clock(-5)).toBe("0:00");
  });
});
