import { describe, expect, it } from "vitest";
import { START_SFEN, fromSfen, fromUsi, legalMoves, perft, play, toJapanese, toSfen, toUsi, toWestern } from "./rules.ts";
import { boardEnding, move, newGame } from "./game.ts";
import type { Game } from "./game.ts";

const playAll = (game: Game, moves: string[]) =>
  moves.reduce((g, t) => {
    const m = fromUsi(g.positions[g.positions.length - 1]!, t);
    if (!m) throw new Error(`illegal ${t}`);
    return move(g, m);
  }, game);
const usis = (sfen: string) => legalMoves(fromSfen(sfen)).map(toUsi);

describe("move generation", () => {
  it("matches the known perft counts from the start", () => {
    const start = fromSfen(START_SFEN);
    expect(perft(start, 1)).toBe(30);
    expect(perft(start, 2)).toBe(900);
    expect(perft(start, 3)).toBe(25470);
  });
  it("SFEN round-trips, hands included", () => {
    expect(toSfen(fromSfen(START_SFEN))).toBe(START_SFEN);
    const s = "lnsgk2nl/1r4gs1/p1pppp1pp/1p4p2/7P1/2P6/PP1PPPP1P/1SG4R1/LN2KGSNL b Bb 1";
    expect(toSfen(fromSfen(s))).toBe(s);
  });
  it("promotes in the zone, and forces it where a piece could never move again", () => {
    // A sente pawn on 5d moving to 5c may promote or not; on 5b to 5a it must.
    const moves = usis("4k4/9/9/4P4/9/9/9/9/4K4 b - 1");
    expect(moves).toContain("5d5c+");
    expect(moves).toContain("5d5c");
    const last = usis("k8/4P4/9/9/9/9/9/9/4K4 b - 1");
    expect(last).toContain("5b5a+");
    expect(last).not.toContain("5b5a");
  });
  it("drops: never two pawns on a file, never where the piece is stuck", () => {
    const moves = usis("4k4/9/9/9/9/9/4P4/9/4K4 b P 1");
    expect(moves.some((m) => m.startsWith("P*5"))).toBe(false); // nifu
    expect(moves).toContain("P*4e");
    expect(moves.some((m) => m.endsWith("a") && m.startsWith("P*"))).toBe(false);
    const knight = usis("4k4/9/9/9/9/9/9/9/4K4 b N 1");
    expect(knight.some((m) => m.startsWith("N*") && /[ab]$/.test(m))).toBe(false);
  });
  it("forbids mating with a pawn drop (uchifuzume)", () => {
    // Gote's king on 1a, hemmed in by its own knight and silver; a sente gold on 1c guards 1b.
    const sfen = "7nk/7s1/8G/9/9/9/9/9/4K4 b P 1";
    const moves = usis(sfen);
    expect(moves).not.toContain("P*1b");
    // Without the gold the same drop is only a check, and legal.
    expect(usis("7nk/7s1/9/9/9/9/9/9/4K4 b P 1")).toContain("P*1b");
  });
});

describe("notation", () => {
  it("writes moves in Western and Japanese", () => {
    const start = fromSfen(START_SFEN);
    const m = fromUsi(start, "7g7f")!;
    expect(toWestern(start, m)).toBe("P-7f");
    expect(toJapanese(start, m)).toBe("▲７六歩");
    const g = playAll(newGame(), ["7g7f", "3c3d", "8h2b+"]);
    expect(g.moves[2]!.western).toBe("Bx2b+");
    expect(g.moves[2]!.japanese).toBe("▲２二角成");
    const g2 = playAll(g, ["3a2b"]);
    expect(g2.moves[3]!.japanese).toBe("△同　銀");
    // Sente now has a bishop in hand to drop.
    const pos = g2.positions[g2.positions.length - 1]!;
    const drop = fromUsi(pos, "B*4e")!;
    expect(toWestern(pos, drop)).toBe("B*4e");
  });
});

describe("endings", () => {
  it("checkmate with a gold", () => {
    const g = newGame("4k4/9/4G4/9/9/9/9/9/4K4 b G 1");
    const after = playAll(g, ["G*5b"]);
    expect(after.ending).toEqual({ winner: "b", reason: "checkmate" });
  });
  it("four repetitions draw; perpetual check loses", () => {
    const quiet = playAll(newGame(), ["2h3h", "8b7b", "3h2h", "7b8b", "2h3h", "8b7b", "3h2h", "7b8b", "2h3h", "8b7b", "3h2h", "7b8b"]);
    expect(quiet.ending).toEqual({ winner: null, reason: "repetition" });
    // A rook checking a lone king back and forth.
    const check = playAll(newGame("4k4/9/9/9/9/9/9/9/R3K4 b - 1"), ["9i9a", "5a5b", "9a9b", "5b5a", "9b9a", "5a5b", "9a9b", "5b5a", "9b9a", "5a5b", "9a9b", "5b5a", "9b9a"]);
    expect(check.ending).toEqual({ winner: "w", reason: "perpetual check" });
    expect(boardEnding(check)).toEqual(check.ending);
  });
  it("captures go to hand and come back as drops", () => {
    const g = playAll(newGame(), ["7g7f", "3c3d", "8h2b+"]);
    const pos = g.positions[3]!;
    expect(pos.hands.b[6]).toBe(1);
    const p = play(pos, fromUsi(pos, "3a2b")!);
    expect(p.hands.w[6]).toBe(1);
  });
});
