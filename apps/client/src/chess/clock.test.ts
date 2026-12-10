import { describe, expect, it } from "vitest";
import { formatClock, newClock, press, remaining, resume, stop } from "./clock";

describe("the chess clock", () => {
  it("runs the side to move, adds the increment, and stops", () => {
    let c = newClock(10, 5);
    c = press(c, "b", 0); // the game starts: white's clock runs
    expect(c.running).toBe("w");
    expect(remaining(c, "w", 30_000)).toBe(570_000);
    c = press(c, "w", 30_000);
    expect(c.left.w).toBe(575_000);
    expect(remaining(c, "b", 40_000)).toBe(590_000);
    c = stop(c, 40_000);
    expect(remaining(c, "b", 99_000)).toBe(590_000);
    c = resume(c, "b", 100_000);
    expect(remaining(c, "b", 101_000)).toBe(589_000);
    expect(remaining(c, "b", 10_000_000)).toBe(0);
  });

  it("shows tenths in the last ten seconds", () => {
    expect(formatClock(588_000)).toBe("9:48");
    expect(formatClock(7_350)).toBe("0:07.3");
  });
});
