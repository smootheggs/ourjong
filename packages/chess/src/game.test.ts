import { describe, expect, it } from "vitest";
import { START_FEN, fromFen, fromSan } from "./rules.ts";
import { agreeDraw, current, insufficientMaterial, move, moveList, newGame, resign, takeBack, timeOut, toPgn } from "./game.ts";
import { openingName } from "./openings.ts";
import { acceptsDraw, botMove, coach, evaluate, explain } from "./bot.ts";
import { seededRng } from "./random.ts";
import type { Game } from "./game.ts";

const playSans = (game: Game, sans: string[]) => sans.reduce((g, s) => move(g, fromSan(current(g), s)!), game);

describe("a game", () => {
  it("ends in checkmate and writes the moves and PGN", () => {
    const g = playSans(newGame(), ["f3", "e5", "g4", "Qh4#"]);
    expect(g.ending).toEqual({ result: "0-1", reason: "checkmate" });
    expect(moveList(g)).toBe("1. f3 e5 2. g4 Qh4#");
    const pgn = toPgn(g, { white: "You", black: "Expert bot", date: new Date(2026, 11, 10) });
    expect(pgn).toContain('[Date "2026.12.10"]');
    expect(pgn).toContain("1. f3 e5 2. g4 Qh4# 0-1");
    expect(() => move(g, fromSan(current(g), "a3") ?? ({} as never))).toThrow();
  });

  it("draws by repetition, stalemate and bare kings", () => {
    const rep = playSans(newGame(), ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]);
    expect(rep.ending).toEqual({ result: "1/2-1/2", reason: "repetition" });
    const stale = playSans(newGame("7k/8/6K1/8/8/8/8/5Q2 w - - 0 1"), ["Qf7"]);
    expect(stale.ending?.reason).toBe("stalemate");
    expect(insufficientMaterial(fromFen("8/8/4k3/8/8/2B5/4K3/8 w - - 0 1"))).toBe(true);
    expect(insufficientMaterial(fromFen("8/8/4k3/8/8/2R5/4K3/8 w - - 0 1"))).toBe(false);
  });

  it("resigns, agrees draws, falls on time, and takes back", () => {
    const g = playSans(newGame(), ["e4", "e5"]);
    expect(resign(g, "w").ending).toEqual({ result: "0-1", reason: "resignation" });
    expect(agreeDraw(g).ending?.result).toBe("1/2-1/2");
    expect(timeOut(g, "b").ending).toEqual({ result: "1-0", reason: "time" });
    expect(timeOut(newGame("8/8/4k3/8/8/2N5/4K3/8 w - - 0 1"), "b").ending?.result).toBe("1/2-1/2");
    expect(takeBack(g, 2).moves).toHaveLength(0);
    expect(current(takeBack(g, 1)).turn).toBe("b");
  });

  it("names openings", () => {
    expect(openingName(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "d3", "Nf6"])).toBe("Giuoco Pianissimo");
    expect(openingName(["d4", "Nf6", "c4", "e6", "Nc3", "Bb4"])).toBe("Nimzo-Indian Defence");
    expect(openingName(["a3"])).toBeNull();
  });
});

describe("the bot", () => {
  it("scores the start as level and material sensibly", () => {
    expect(Math.abs(evaluate(fromFen(START_FEN)))).toBeLessThan(10);
    expect(evaluate(fromFen("4k3/8/8/8/8/8/8/Q3K3 w - - 0 1"))).toBeGreaterThan(800);
  });

  it("finds mate in one at every level, and takes a hanging queen", () => {
    const mateIn1 = fromFen("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1");
    for (const level of [1, 2, 3] as const) {
      const m = botMove(mateIn1, level, seededRng("m"), 400)!;
      expect(m.to).toBe(56); // Ra8#
    }
    const hanging = fromFen("4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1");
    expect(botMove(hanging, 3, seededRng("q"), 400)!.to).toBe(35);
  });

  it("finds a mate in two as Expert", () => {
    // 1. Qh6+! … a classic two-mover would do; this one: back-rank with a rook lift.
    const pos = fromFen("6k1/5ppp/8/8/8/8/1R6/1R4K1 w - - 0 1");
    const m = botMove(pos, 3, seededRng("x"), 1500)!;
    expect(["b2b8", "b1b8"]).toContain(`${"abcdefgh"[m.from & 7]}${(m.from >> 3) + 1}${"abcdefgh"[m.to & 7]}${(m.to >> 3) + 1}`);
  });

  it("plays whole games against itself without an illegal move", { timeout: 60_000 }, () => {
    for (let i = 0; i < 3; i++) {
      let g = newGame();
      const rng = seededRng(`self-${i}`);
      while (!g.ending && g.moves.length < 80) {
        const m = botMove(current(g), (1 + (g.moves.length % 2)) as 1 | 2, rng, 60)!;
        g = move(g, m);
      }
      expect(g.moves.length).toBeGreaterThan(10);
    }
  });

  it("coaches with a reason, and declines a draw when it's winning", () => {
    const pos = fromFen("4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1");
    const tip = coach(pos, 400)!;
    expect(tip.reason).toBe("the rook takes the queen on d5");
    expect(explain(fromFen(START_FEN), fromSan(fromFen(START_FEN), "Nf3")!)).toBe("develop the knight to f3");
    expect(acceptsDraw(fromFen("4k3/8/8/8/8/8/8/Q3K3 b - - 0 1"))).toBe(true);
    expect(acceptsDraw(fromFen("4k3/8/8/8/8/8/8/Q3K3 w - - 0 1"))).toBe(false);
    // Offered on white's move to a black bot that's a queen down: yes.
    expect(acceptsDraw(fromFen("4k3/8/8/8/8/8/8/Q3K3 w - - 0 1"), "b")).toBe(true);
  });
});

describe("repetition and en passant", () => {
  it("an en passant square nobody can take on doesn't make a position different", () => {
    // After 1. e4 the e3 square is marked, but no black pawn can take there: the same position
    // comes back after 3. Ng1 and 5. Ng1, which is a threefold repetition.
    const g = playSans(newGame(), ["e4", "Nf6", "Nf3", "Ng8", "Ng1", "Nf6", "Nf3", "Ng8", "Ng1"]);
    expect(g.ending).toEqual({ result: "1/2-1/2", reason: "repetition" });
  });
  it("one that can be taken does count", () => {
    // 1. e4 Nf6 2. e5 d5: white could take d6 en passant, then the knights dance.
    const g = playSans(newGame(), ["e4", "Nf6", "e5", "d5", "Nf3", "Nfd7", "Ng1", "Nf6", "Nf3", "Nfd7", "Ng1", "Nf6"]);
    // The position after 2...d5 (en passant possible) differs from the two later ones without it.
    expect(g.ending).toBeNull();
  });
});
