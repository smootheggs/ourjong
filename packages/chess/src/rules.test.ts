import { describe, expect, it } from "vitest";
import { START_FEN, fromFen, fromSan, legalMoves, perft, play, toFen, toSan } from "./rules.ts";

// The standard perft positions (chessprogramming.org): any move-generation slip shows up here.
describe("move generation (perft)", () => {
  it("counts the start position", () => {
    const pos = fromFen(START_FEN);
    expect([1, 2, 3].map((d) => perft(pos, d))).toEqual([20, 400, 8902]);
  });
  it("counts 'Kiwipete' (castling, en passant, promotions, pins)", () => {
    const pos = fromFen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
    expect([1, 2, 3].map((d) => perft(pos, d))).toEqual([48, 2039, 97862]);
  });
  it("counts position 3 (en passant pins and checks)", () => {
    const pos = fromFen("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1");
    expect([1, 2, 3, 4].map((d) => perft(pos, d))).toEqual([14, 191, 2812, 43238]);
  });
  it("counts position 4 (promotions and castling under check)", () => {
    const pos = fromFen("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1");
    expect([1, 2, 3].map((d) => perft(pos, d))).toEqual([6, 264, 9467]);
  });
  it("counts position 5", () => {
    const pos = fromFen("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8");
    expect([1, 2, 3].map((d) => perft(pos, d))).toEqual([44, 1486, 62379]);
  });
});

describe("notation", () => {
  it("reads and writes FEN", () => {
    for (const fen of [START_FEN, "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", "8/8/8/4p3/8/8/8/4K2k b - e3 0 40"]) {
      expect(toFen(fromFen(fen))).toBe(fen);
    }
  });

  it("plays a game in SAN, with checks, captures, castling and mate", () => {
    let pos = fromFen(START_FEN);
    const sans = ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"];
    const written: string[] = [];
    for (const s of sans) {
      const m = fromSan(pos, s)!;
      expect(m).not.toBeNull();
      written.push(toSan(pos, m));
      pos = play(pos, m);
    }
    expect(written).toEqual(sans);
    expect(legalMoves(pos)).toHaveLength(0);
  });

  it("disambiguates and promotes", () => {
    const pos = fromFen("4k3/1P6/8/8/8/8/8/R3K2R w KQ - 0 1");
    const legal = legalMoves(pos);
    expect(legal.map((m) => toSan(pos, m, legal))).toEqual(expect.arrayContaining(["b8=Q+", "b8=N", "O-O", "O-O-O", "Rd1", "Rf1"]));
    const rooks = fromFen("4k3/8/8/8/8/8/8/R3K2R w - - 0 1");
    // Only one rook can reach d1 (the king is in the way of the h-rook).
    expect(toSan(rooks, fromSan(rooks, "Rd1")!)).toBe("Rd1");
    const twin = fromFen("4k3/8/8/8/8/8/8/R4RK1 w - - 0 1");
    expect(legalMoves(twin).map((m) => toSan(twin, m))).toEqual(expect.arrayContaining(["Rac1", "Rfc1", "Rae1+", "Rfe1+"]));
  });

  it("takes en passant and loses castling rights", () => {
    let pos = fromFen(START_FEN);
    for (const s of ["e4", "a6", "e5", "d5"]) pos = play(pos, fromSan(pos, s)!);
    const ep = fromSan(pos, "exd6")!;
    expect(ep.enPassant).toBe(true);
    pos = play(pos, ep);
    expect(toFen(pos)).toBe("rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3");
    pos = play(pos, fromSan(pos, "Ra7")!);
    expect(pos.castling).toBe("KQk");
  });
});
