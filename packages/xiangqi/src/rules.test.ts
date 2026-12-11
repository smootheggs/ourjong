import { describe, expect, it } from "vitest";
import { START_FEN, fromFen, fromIccs, inCheck, legalMoves, perft, play, toChinese, toFen, toIccs, toWxf } from "./rules.ts";
import { boardEnding, move, newGame } from "./game.ts";
import type { Game } from "./game.ts";

const playAll = (game: Game, moves: string[]) =>
  moves.reduce((g, t) => {
    const m = fromIccs(g.positions[g.positions.length - 1]!, t);
    if (!m) throw new Error(`illegal ${t}`);
    return move(g, m);
  }, game);

describe("move generation", () => {
  it("matches the known perft counts from the start", () => {
    const start = fromFen(START_FEN);
    expect(perft(start, 1)).toBe(44);
    expect(perft(start, 2)).toBe(1920);
    expect(perft(start, 3)).toBe(79666);
  });
  it("FEN round-trips", () => {
    expect(toFen(fromFen(START_FEN))).toBe(START_FEN);
  });
  it("blocks a horse by its leg and an elephant by its eye", () => {
    // Red horse b0 with a piece on b1 cannot jump to a2/c2.
    const pos = fromFen("3k5/9/9/9/9/9/9/9/1P7/1N2K4 w - - 0 1");
    expect(
      legalMoves(pos)
        .filter((m) => toIccs(m).startsWith("b0"))
        .map(toIccs),
    ).toEqual(["b0d1"]);
    const eye = fromFen("3k5/9/9/9/9/9/9/9/3P5/2B1K4 w - - 0 1");
    expect(
      legalMoves(eye)
        .filter((m) => toIccs(m).startsWith("c0"))
        .map(toIccs),
    ).toEqual(["c0a2"]);
  });
  it("keeps elephants home and lets soldiers turn only past the river", () => {
    const e = fromFen("3k5/9/9/9/9/9/9/2B6/9/4K4 w - - 0 1");
    // From c2 an elephant reaches a0, e0? (own general), a4 and e4 — never across the river.
    expect(
      legalMoves(e)
        .filter((m) => toIccs(m).startsWith("c2"))
        .map(toIccs)
        .sort(),
    ).toEqual(["c2a0", "c2a4", "c2e4"]);
    const home = fromFen("3k5/9/9/9/9/9/4P4/9/9/5K3 w - - 0 1");
    expect(
      legalMoves(home)
        .filter((m) => toIccs(m).startsWith("e3"))
        .map(toIccs),
    ).toEqual(["e3e4"]);
    const over = fromFen("3k5/9/9/9/4P4/9/9/9/9/5K3 w - - 0 1");
    expect(
      legalMoves(over)
        .filter((m) => toIccs(m).startsWith("e5"))
        .map(toIccs)
        .sort(),
    ).toEqual(["e5d5", "e5e6", "e5f5"]);
  });
  it("cannons jump exactly one screen to capture", () => {
    const pos = fromFen("3k5/9/9/9/9/9/9/1p7/9/1C2K4 w - - 0 1");
    expect(legalMoves(pos).map(toIccs)).not.toContain("b0b2");
    const screened = fromFen("1r1k5/9/9/9/9/9/9/1p7/9/1C2K4 w - - 0 1");
    const moves = legalMoves(screened).map(toIccs);
    expect(moves).toContain("b0b9");
    expect(moves).not.toContain("b0b8");
  });
  it("forbids the generals facing each other", () => {
    // Moving the only piece between them off the file is illegal.
    const pos = fromFen("4k4/9/9/9/9/4R4/9/9/9/4K4 w - - 0 1");
    expect(legalMoves(pos).filter((m) => toIccs(m).startsWith("e4") && !toIccs(m).startsWith("e4e")).length).toBe(0);
    // And the general can't step onto an open file facing the other.
    const step = fromFen("3k5/9/9/9/9/9/9/9/9/4K4 w - - 0 1");
    expect(legalMoves(step).map(toIccs)).not.toContain("e0d0");
  });
});

describe("notation", () => {
  it("writes the classic opening moves in WXF and Chinese", () => {
    const start = fromFen(START_FEN);
    const central = fromIccs(start, "h2e2")!;
    expect(toWxf(start, central)).toBe("C2=5");
    expect(toChinese(start, central)).toBe("炮二平五");
    const after = play(start, central);
    const horse = fromIccs(after, "h9g7")!;
    expect(toWxf(after, horse)).toBe("H8+7");
    expect(toChinese(after, horse)).toBe("馬８進７");
    const chariot = fromIccs(start, "a0a1")!;
    expect(toWxf(start, chariot)).toBe("R9+1");
    expect(toChinese(start, chariot)).toBe("俥九進一");
  });
  it("tells two pieces on one file apart as front and back", () => {
    const pos = fromFen("4k4/9/9/9/9/9/9/4R4/9/4RK3 w - - 0 1".replace("4RK3", "3KR4"));
    const front = legalMoves(pos).find((m) => toIccs(m) === "e2e5")!;
    expect(toWxf(pos, front)).toBe("+R+3");
    expect(toChinese(pos, front)).toBe("前俥進三");
  });
});

describe("endings", () => {
  it("checkmate: two chariots on the top ranks", () => {
    const game = newGame("R2k5/8R/9/9/9/9/9/9/9/4K4 b - - 0 1");
    expect(inCheck(game.positions[0]!)).toBe(true);
    expect(boardEnding(game)).toEqual({ result: "1-0", reason: "checkmate" });
  });
  it("no legal move without check also loses (no stalemate draw)", () => {
    const game = newGame("3k5/8R/9/9/9/9/9/9/9/4K4 b - - 0 1");
    expect(inCheck(game.positions[0]!)).toBe(false);
    expect(boardEnding(game)).toEqual({ result: "1-0", reason: "stalemate" });
  });
  it("perpetual check loses for the side giving it", () => {
    const game = playAll(newGame("3k5/9/9/9/9/9/9/9/R8/5K3 w - - 0 1"), ["a1d1", "d9e9", "d1e1", "e9d9", "e1d1", "d9e9", "d1e1", "e9d9", "e1d1"]);
    expect(game.moves.filter((m) => m.check)).toHaveLength(5);
    expect(game.ending).toEqual({ result: "0-1", reason: "perpetual check" });
  });
  it("a quiet repetition is a draw", () => {
    const game = playAll(newGame("3k5/9/9/9/9/9/9/9/R8/5K3 w - - 0 1"), ["a1a2", "d9d8", "a2a1", "d8d9", "a1a2", "d9d8", "a2a1", "d8d9"]);
    expect(game.ending).toEqual({ result: "1/2-1/2", reason: "repetition" });
  });
});
