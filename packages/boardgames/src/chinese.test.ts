import { describe, expect, it } from "vitest";
import { chinese as cc, seededRng } from "./index.ts";

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: 0 as const }));

describe("chinese checkers", () => {
  it("has a 121-hole star with six points of ten", () => {
    expect(cc.HOLES).toHaveLength(121);
    expect(cc.CAMP_HOLES.map((c) => c.length)).toEqual([10, 10, 10, 10, 10, 10]);
    expect(cc.HOLES.filter((h) => h.camp === null)).toHaveLength(61);
    // Every neighbour relation goes both ways.
    cc.NEIGHBOURS.forEach((ns, i) => ns.forEach((n) => expect(cc.NEIGHBOURS[n]).toContain(i)));
  });
  it("seats 2, 3, 4 and 6 players on their points", () => {
    for (const n of [2, 3, 4, 6]) {
      const g = cc.newGame(people(n));
      expect(g.board.filter((p) => p >= 0)).toHaveLength(10 * n);
    }
    expect(() => cc.newGame(people(5))).toThrow();
  });
  it("steps and chain hops; a hop needs a marble to jump", () => {
    const g = cc.newGame(people(2));
    const moves = cc.legalMoves(g);
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) expect(cc.isLegal(g, m)).toBe(true);
    // A hop over a marble from the back row exists at the start (over the front row).
    expect(moves.some((m) => m.length >= 2 && !cc.NEIGHBOURS[m[0]!]!.includes(m[m.length - 1]!))).toBe(true);
    // Not a legal move: jumping over nothing.
    const empty = cc.HOLES.findIndex((h, i) => h.camp === null && g.board[i] === -1);
    expect(cc.isLegal(g, [empty, empty + 2])).toBe(false);
  });
  it("long hops jump a marble from afar", () => {
    const base = cc.newGame(people(2), true);
    const plain = cc.newGame(people(2), false);
    const count = (g: cc.CCGame) => cc.legalMoves(g).length;
    expect(count(base)).toBeGreaterThanOrEqual(count(plain));
  });
  it("wins by filling the far point, and a spoiler at home can't block", () => {
    const g = cc.newGame(people(2));
    // Put player 0's marbles in the top point, except one hole the top player never left.
    const board = g.board.map(() => -1);
    const top = cc.CAMP_HOLES[0]!;
    top.forEach((h, i) => (board[h] = i === 0 ? 1 : 0));
    const win = { ...g, board };
    expect(cc.hasWon(win, 0)).toBe(true);
  });
  for (const n of [2, 3, 4, 6]) {
    it(`bots finish a ${n}-player game`, () => {
      const rng = seededRng(`cc${n}`);
      let g = cc.newGame(Array.from({ length: n }, (_, i) => ({ name: `B${i}`, bot: ((i % 3) + 1) as 1 | 2 | 3 })));
      while (!g.over) {
        const m = cc.botMove(g, rng, g.players[g.turn]!.bot as 1 | 2 | 3)!;
        expect(cc.isLegal(g, m)).toBe(true);
        g = cc.play(g, m);
      }
      expect(g.winner).not.toBeNull();
      expect(g.moves).toBeLessThan(cc.MOVE_LIMIT_PER_PLAYER * n);
    }, 60_000);
  }
});
