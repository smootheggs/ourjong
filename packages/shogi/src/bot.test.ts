import { describe, expect, it } from "vitest";
import { START_SFEN, botMove, coach, evaluate, fromSfen, legalMoves, play, seededRng, toUsi } from "./index.ts";

describe("the shogi bot", () => {
  it("finds a mate in one with a dropped gold at every level", () => {
    const pos = fromSfen("4k4/9/4G4/9/9/9/9/9/4K4 b G 1");
    for (const level of [1, 2, 3] as const) {
      const m = botMove(pos, level, seededRng(`m${level}`), 1500)!;
      expect(legalMoves(play(pos, m))).toHaveLength(0);
    }
  });
  it("takes a hanging rook", () => {
    const pos = fromSfen("4k4/9/9/9/4r4/4P4/9/9/4K4 b - 1");
    const m = botMove(pos, 3, seededRng("x"), 1500)!;
    expect(toUsi(m)).toBe("5f5e");
  });
  it("plays a legal opening move in good time at every level", () => {
    const pos = fromSfen(START_SFEN);
    for (const level of [1, 2, 3] as const) {
      const t = Date.now();
      const m = botMove(pos, level, seededRng(`o${level}`), 1200)!;
      expect(legalMoves(pos).some((x) => toUsi(x) === toUsi(m))).toBe(true);
      expect(Date.now() - t).toBeLessThan(4000);
    }
  });
  it("scores the start as level, and the coach has a reason", () => {
    expect(Math.abs(evaluate(fromSfen(START_SFEN)))).toBeLessThan(5);
    expect(coach(fromSfen(START_SFEN), 400)?.reason.length).toBeGreaterThan(5);
  });
});
