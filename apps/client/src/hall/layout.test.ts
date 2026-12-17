import { describe, expect, it } from "vitest";
import { planGrid } from "./layout";

describe("the hall's grid", () => {
  it("shows full cards on a roomy tablet with four tables", () => {
    expect(planGrid(4, 720, 600, 16, true).style).toBe("card");
  });
  it("uses coin-over-name tiles on a phone", () => {
    const p = planGrid(11, 376, 560, 10, false, 11);
    expect(p.style).toBe("stack");
    expect(p.columns).toBe(3);
  });
  it("lays a phone on its side out in wide rows", () => {
    const p = planGrid(11, 760, 200, 8, false, 11);
    expect(["row", "mini"]).toContain(p.style);
    expect(p.rows * p.cellHeight + (p.rows - 1) * 8).toBeLessThanOrEqual(200);
  });
  it("never cuts a long name short when another layout fits it", () => {
    const p = planGrid(8, 328, 300, 10, false, 10);
    expect(p.cellWidth).toBeGreaterThanOrEqual(10 * 13 * 0.56);
  });
  it("keeps cells from growing past a comfortable height", () => {
    expect(planGrid(4, 700, 2000, 16, false).cellHeight).toBeLessThanOrEqual(180);
  });
});
