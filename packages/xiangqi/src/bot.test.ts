import { describe, expect, it } from "vitest";
import { START_FEN, botMove, coach, evaluate, fromFen, legalMoves, play, seededRng, toIccs } from "./index.ts";

describe("the xiangqi bot", () => {
  it("takes a mate in one at every level", () => {
    // Red to move: a chariot to d9 or along rank 9 mates the boxed general.
    const pos = fromFen("3k5/8R/9/9/9/9/9/9/9/R3K4 w - - 0 1");
    for (const level of [1, 2, 3] as const) {
      const m = botMove(pos, level, seededRng(`m${level}`), 1500)!;
      const after = play(pos, m);
      expect(legalMoves(after)).toHaveLength(0);
    }
  });
  it("wins material that is simply hanging", () => {
    // A black chariot sits undefended in front of a red cannon with a screen.
    const pos = fromFen("3k5/9/9/9/9/9/1r7/9/1P7/1C2K4 w - - 0 1");
    const m = botMove(pos, 3, seededRng("x"), 1500)!;
    expect(toIccs(m)).toBe("b0b3");
  });
  it("plays a legal opening move quickly at every level", () => {
    const pos = fromFen(START_FEN);
    for (const level of [1, 2, 3] as const) {
      const t = Date.now();
      const m = botMove(pos, level, seededRng(`o${level}`), 1200);
      expect(legalMoves(pos).some((x) => x.from === m!.from && x.to === m!.to)).toBe(true);
      expect(Date.now() - t).toBeLessThan(4000);
    }
  });
  it("scores the start as level and gives the coach a reason", () => {
    expect(Math.abs(evaluate(fromFen(START_FEN)))).toBeLessThan(5);
    const tip = coach(fromFen(START_FEN), 400);
    expect(tip?.reason.length).toBeGreaterThan(5);
  });
});
