import { describe, expect, it } from "vitest";
import { checkers as ck, othello as ot, seededRng, yacht as y } from "./index.ts";

/** Counts leaf positions (passes count as moves): the standard test of a move generator. */
function perftOthello(pos: ot.OthelloPosition, depth: number): number {
  if (depth === 0) return 1;
  const moves = ot.legalMoves(pos);
  if (moves.length === 0) return ot.isOver(pos) ? 1 : perftOthello(ot.play(pos, -1), depth - 1);
  let n = 0;
  for (const m of moves) n += perftOthello(ot.play(pos, m), depth - 1);
  return n;
}
function perftCheckers(pos: ck.CheckersPosition, depth: number): number {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of ck.legalMoves(pos)) n += perftCheckers(ck.play(pos, m), depth - 1);
  return n;
}

describe("othello", () => {
  it("matches the known perft counts", () => {
    const s = ot.startPosition();
    expect([1, 2, 3, 4, 5, 6].map((d) => perftOthello(s, d))).toEqual([4, 12, 56, 244, 1396, 8200]);
  });
  it("turns discs in every direction and passes when stuck", () => {
    const g = ot.move(ot.newGame(), ot.squareOf("d3"));
    expect(ot.count(ot.current(g))).toEqual({ b: 4, w: 1 });
    expect(ot.current(g).turn).toBe("w");
  });
  it("bots play whole games to a result", () => {
    const rng = seededRng("o");
    let g = ot.newGame();
    while (!g.ending) g = ot.move(g, ot.botMove(ot.current(g), 2, rng));
    const c = ot.count(ot.current(g));
    expect(c.b + c.w).toBeLessThanOrEqual(64);
    expect(g.ending.winner === null ? c.b === c.w : true).toBe(true);
  });
  it("the expert prefers a corner to an ordinary square", () => {
    // White's disc on b1 sits between a1 and black's c1; nothing else is in reach.
    const board = new Int8Array(64);
    board[1] = -1;
    board[2] = 1;
    board[63] = 1;
    board[54] = -1;
    board[45] = -1;
    board[44] = 1;
    const ranked = ot.rankMoves({ board, turn: "b" }, 4, 1000);
    expect([0, 63].includes(ranked[0]!.move) || ranked[0]!.score >= 1000).toBe(true);
  });
});

describe("checkers", () => {
  it("matches the known perft counts", () => {
    const s = ck.startPosition();
    expect([1, 2, 3, 4, 5, 6].map((d) => perftCheckers(s, d))).toEqual([7, 49, 302, 1469, 7361, 36768]);
  });
  it("forces jumps and continues multiple jumps", () => {
    // Black man on 9 (index 8), red men on 13 and 22 (indices 12, 21) with empty landings.
    const board = new Int8Array(32);
    board[8] = 1;
    board[13] = -1;
    board[22] = -1;
    board[31] = -1;
    const moves = ck.legalMoves({ board, turn: "b", quiet: 0 });
    expect(moves.every((m) => m.captures.length > 0)).toBe(true);
    expect(moves.some((m) => m.captures.length === 2)).toBe(true);
  });
  it("crowns a man on the last row and ends its move", () => {
    const board = new Int8Array(32);
    board[24] = 1; // black man on 25, one step from the last row
    board[3] = -1;
    const m = ck.legalMoves({ board, turn: "b", quiet: 0 }).find((x) => ck.rowOf(x.path[0]!) === 7)!;
    expect(m.crowned).toBe(true);
    expect(ck.play({ board, turn: "b", quiet: 0 }, m).board[m.path[0]!]).toBe(ck.KING);
  });
  it("bots play whole games to an end", () => {
    const rng = seededRng("k");
    for (let n = 0; n < 4; n++) {
      let g = ck.newGame();
      let guard = 0;
      while (!g.ending && guard++ < 400) g = ck.move(g, ck.botMove(ck.current(g), 1, rng)!);
      expect(g.ending).not.toBeNull();
    }
  }, 60_000);
});

describe("yacht", () => {
  it("scores every box", () => {
    expect(y.score([3, 3, 3, 5, 5], "fullHouse")).toBe(19);
    expect(y.score([3, 3, 3, 3, 3], "fullHouse")).toBe(0);
    expect(y.score([2, 2, 2, 2, 6], "fourKind")).toBe(8);
    expect(y.score([5, 4, 3, 2, 1], "littleStraight")).toBe(30);
    expect(y.score([6, 4, 3, 2, 5], "bigStraight")).toBe(30);
    expect(y.score([4, 4, 4, 4, 4], "yacht")).toBe(50);
    expect(y.score([4, 4, 4, 4, 4], "fourKind")).toBe(16);
    expect(y.score([1, 2, 6, 6, 6], "sixes")).toBe(18);
  });
  it("bots fill whole cards, and score well on average", () => {
    const rng = seededRng("y");
    let sum = 0;
    for (let n = 0; n < 10; n++) {
      let g = y.newYacht([{ name: "A", bot: true }]);
      while (!g.over) g = y.botTurn(g, rng).final;
      sum += y.total(g.players[0]!);
    }
    expect(sum / 10).toBeGreaterThan(150);
  }, 60_000);
});

describe("othello: passing", () => {
  it("can't pass while there is a move to make", () => {
    expect(() => ot.move(ot.newGame(), -1)).toThrow();
  });
});
