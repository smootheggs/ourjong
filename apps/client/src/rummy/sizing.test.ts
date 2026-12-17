import { describe, expect, it } from "vitest";
import { fitTable, rummySizes } from "./sizing";

describe("rummySizes", () => {
  it("a phone held upright: rack tiles big enough to tap, about eight to a row", () => {
    const s = rummySizes(412, 915);
    expect(s.layout).toBe("column");
    expect(s.rack).toBeGreaterThanOrEqual(36);
    expect(s.rack * 8 + 7 * 6).toBeLessThanOrEqual(412 - 64);
  });
  it("a big tablet held upright gets big tiles, not a sea of felt", () => {
    const s = rummySizes(1134, 1814);
    expect(s).toMatchObject({ layout: "column", rack: 80 });
    expect(s.tableMax).toBeGreaterThanOrEqual(64);
  });
  it("a tablet on its side puts the buttons beside the rack", () => {
    const s = rummySizes(1216, 760);
    expect(s.layout).toBe("wide");
    expect(s.rack).toBeGreaterThanOrEqual(50);
    expect(s.tableMax).toBeGreaterThanOrEqual(s.rack);
  });
  it("a phone on its side moves the buttons down the side and keeps the rack low", () => {
    for (const [w, h] of [
      [915, 412],
      [800, 370],
      [732, 360],
    ] as const) {
      const s = rummySizes(w, h);
      expect(s.layout).toBe("side");
      expect(s.rack).toBeGreaterThanOrEqual(30);
      expect(s.rack * 1.35 * 2).toBeLessThan(h * 0.34);
    }
  });
  it("never below the smallest tappable tile, whole pixels", () => {
    const s = rummySizes(300, 300);
    expect(s.rack).toBe(30);
    expect(Number.isInteger(rummySizes(733.3, 1201.7).rack)).toBe(true);
  });
});

describe("fitTable", () => {
  it("an empty table gets the biggest tiles", () => {
    expect(fitTable([], 900, 400, 30, 64, true)).toBe(64);
  });
  it("tiles shrink as the table fills, and stop at the smallest size", () => {
    const few = fitTable([3, 3, 4], 900, 400, 30, 64, true);
    const many = fitTable(
      Array.from({ length: 16 }, () => 4),
      900,
      400,
      30,
      64,
      true,
    );
    expect(many).toBeLessThan(few);
    expect(
      fitTable(
        Array.from({ length: 60 }, () => 5),
        600,
        200,
        24,
        64,
        true,
      ),
    ).toBe(24);
  });
  it("what it picks really fits", () => {
    const sets = [3, 4, 5, 3, 3, 6, 3, 4];
    const t = fitTable(sets, 760, 300, 22, 46, true);
    expect(t).toBeGreaterThan(22);
    expect(fitTable(sets, 760, 300, 22, t, true)).toBe(t);
  });
});
