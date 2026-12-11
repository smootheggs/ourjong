import { describe, expect, it } from "vitest";
import { rummySizes } from "./sizing";

describe("rummySizes", () => {
  it("a phone held upright: rack tiles big enough to tap, about eight to a row", () => {
    const s = rummySizes(412, 915);
    expect(s.wide).toBe(false);
    expect(s.rack).toBeGreaterThanOrEqual(36);
    expect(s.rack * 8 + 7 * 6).toBeLessThanOrEqual(412 - 64);
  });
  it("a big tablet held upright gets big tiles, not a sea of felt", () => {
    const s = rummySizes(1134, 1814);
    expect(s).toMatchObject({ wide: false, rack: 80 });
    expect(s.table).toBeGreaterThanOrEqual(48);
  });
  it("a tablet on its side puts the buttons beside the rack", () => {
    const s = rummySizes(1280, 800);
    expect(s.wide).toBe(true);
    expect(s.rack).toBeGreaterThanOrEqual(50);
    expect(s.table).toBeLessThan(s.rack);
  });
  it("a phone on its side keeps two rack rows within the screen", () => {
    const s = rummySizes(915, 412);
    expect(s.rack * 1.35 * 2).toBeLessThan(412 * 0.25);
  });
  it("never below the smallest tappable tile, whole pixels", () => {
    const s = rummySizes(300, 300);
    expect(s.rack).toBe(30);
    expect(s.table).toBe(24);
    expect(Number.isInteger(rummySizes(733.3, 1201.7).rack)).toBe(true);
  });
});
