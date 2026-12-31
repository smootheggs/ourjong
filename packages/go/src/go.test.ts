import { describe, expect, it } from "vitest";
import { BLACK, PASS, WHITE, fromDiagram, groupAt, isLegal, legalMoves, newPosition, play, pointName, pointOf, starPoints, tryPlay } from "./board.ts";
import { agreeCount, currentPosition, isCounting, newGoGame, playMove, resign, resultText, resumePlay, superkoBanned, toSgf, undoMoves } from "./game.ts";
import { botMove, explainMove, search } from "./mcts.ts";
import { estimateDead, scoreArea, toggleDead } from "./scoring.ts";
import { Sim } from "./sim.ts";
import { seededRng } from "./random.ts";

const at = (size: number, name: string) => pointOf(size, name);

describe("the board", () => {
  it("names points like a real board (no I column)", () => {
    expect(pointName(9, at(9, "A9"))).toBe("A9");
    expect(at(9, "A9")).toBe(0);
    expect(at(19, "T1")).toBe(360);
    expect(pointName(19, at(19, "J10"))).toBe("J10");
    expect(starPoints(9)).toHaveLength(5);
    expect(starPoints(19)).toHaveLength(9);
  });

  it("captures a stone with no liberties", () => {
    let pos = fromDiagram([".X.......", "XO.......", ".X.......", ".........", ".........", ".........", ".........", ".........", "........."]);
    const r = tryPlay(pos, at(9, "C8"))!;
    expect(r.captured).toEqual([at(9, "B8")]);
    pos = r.position;
    expect(pos.board[at(9, "B8")]).toBe(0);
    expect(pos.captures[BLACK]).toBe(1);
    expect(pos.turn).toBe(WHITE);
  });

  it("refuses suicide but allows a move that captures", () => {
    const pos = fromDiagram([".X.", "X..", "..."], WHITE);
    expect(isLegal(pos, 0)).toBe(false); // A3 for White: no liberties, captures nothing
    const capture = fromDiagram([".XO", "XO.", "O.."], WHITE);
    expect(isLegal(capture, 0)).toBe(true); // A3 takes the last liberty of both black stones
  });

  it("simple ko: no immediate recapture", () => {
    let pos = fromDiagram([".XO..", "XO.O.", ".XO..", ".....", "....."], BLACK);
    pos = play(pos, at(5, "C4")); // Black takes B4
    expect(pos.ko).toBe(at(5, "B4"));
    expect(isLegal(pos, at(5, "B4"))).toBe(false);
    pos = play(pos, at(5, "E1")); // a ko threat elsewhere
    pos = play(pos, at(5, "E2"));
    expect(isLegal(pos, at(5, "B4"))).toBe(true);
  });

  it("finds groups and liberties", () => {
    const pos = fromDiagram(["XX.", "X..", "..."]);
    const g = groupAt(pos.board, 3, 0)!;
    expect(g.stones.sort()).toEqual([0, 1, 3]);
    expect(g.liberties.sort()).toEqual([2, 4, 6]);
  });

  it("the fast board agrees with the rules on random games", () => {
    const rng = seededRng("sim");
    for (let game = 0; game < 20; game++) {
      let pos = newPosition(9);
      const sim = new Sim(9).load(pos);
      for (let i = 0; i < 120 && pos.passes < 2; i++) {
        const legal = legalMoves(pos);
        for (let p = 0; p < 81; p++) expect(sim.isLegal(p)).toBe(legal.includes(p));
        const move = legal.length ? legal[Math.floor(rng() * legal.length)]! : PASS;
        pos = play(pos, move);
        sim.play(move);
        expect([...sim.board]).toEqual([...pos.board]);
        expect(sim.ko).toBe(pos.ko);
      }
    }
  });
});

describe("counting", () => {
  const split = fromDiagram([
    "....XO...",
    "....XO...",
    "....XO...",
    "....XO...",
    "....XO...",
    "....XO...",
    "....XO...",
    "....XO...",
    "....XO...",
  ]);

  it("area scoring: stones plus surrounded points, komi to White", () => {
    const s = scoreArea(split, new Set(), 7.5);
    expect([s.blackStones, s.blackTerritory, s.whiteStones, s.whiteTerritory]).toEqual([9, 36, 9, 27]);
    expect(s.black).toBe(45);
    expect(s.white).toBe(43.5);
    expect(s.winner).toBe(BLACK);
    expect(s.margin).toBe(1.5);
  });

  it("dead stones come off and their points go to the other side", () => {
    const board = fromDiagram(["....XO...", "....XO...", "....XO.X.", "....XO...", "....XO...", "....XO...", "....XO...", "....XO...", "....XO..."]);
    const dead = toggleDead(board, new Set(), at(9, "H7"));
    expect([...dead]).toEqual([at(9, "H7")]);
    const s = scoreArea(board, dead, 7.5);
    expect(s.whiteTerritory).toBe(27);
    expect(s.blackStones).toBe(9);
    expect(toggleDead(board, dead, at(9, "H7")).size).toBe(0);
  });

  it("the estimate finds a lone stone in the other side's area dead", () => {
    const board = fromDiagram(["....XO.O.", "....XOOOO", "....XO.X.", "....XOOOO", "....XO.O.", "....XO...", "....XOOOO", "....XO.O.", "....XO.O."]);
    expect(estimateDead(board, seededRng("dead")).has(at(9, "H7"))).toBe(true);
    expect(estimateDead(split, seededRng("alive")).size).toBe(0);
  });
});

describe("a game", () => {
  it("two passes count, agreement ends it, and it can be undone or resumed", () => {
    let g = newGoGame(9);
    g = playMove(g, at(9, "E5"))!;
    g = playMove(g, at(9, "C3"))!;
    expect(playMove(g, at(9, "E5"))).toBeNull();
    g = playMove(g, PASS)!;
    g = playMove(g, PASS)!;
    expect(isCounting(g)).toBe(true);
    expect(playMove(g, at(9, "D4"))).toBeNull();
    expect(isCounting(resumePlay(g))).toBe(false);
    const done = agreeCount(g, new Set());
    expect(done.ending?.reason).toBe("count");
    expect(resultText(done.ending!)).toBe("W+7.5");
    expect(undoMoves(done, 2).ending).toBeNull();
    expect(currentPosition(undoMoves(done, 2)).passes).toBe(0);
    expect(resultText(resign(g, WHITE).ending!)).toBe("B+R");
    expect(toSgf(done)).toContain(";B[ee];W[cg];B[];W[]");
  });
});

describe("the bot", () => {
  it("explains captures, rescues and ataris", () => {
    // White's two stones at E5-E4 have one liberty at E3.
    const capture = fromDiagram([".........", ".........", ".........", "....X....", "...XOX...", "...XOX...", ".........", ".........", "........."], BLACK);
    expect(explainMove(capture, at(9, "E3"), 0.9)).toBe("E3 captures 2 stones");
    expect(explainMove({ ...capture, turn: WHITE }, at(9, "E3"), 0.2)).toBe("E3 saves your 2 stones in atari");
    expect(explainMove(capture, at(9, "A1"), 0.61)).toBe("A1 looks best: about 61% for you");
    const r = search(capture, { maxPlayouts: 1500, timeMs: 5000, captureFirst: true }, seededRng("cap"));
    expect(r.winRate).toBeGreaterThan(0.7);
  });

  it("answers in a playable way and passes when it has won", () => {
    const rng = seededRng("bot");
    const opening = botMove(newPosition(9), 2, rng, { timeMs: 300 });
    expect(opening.kind).toBe("move");
    const split = fromDiagram(["...XO....", "...XO....", "...XO....", "...XO....", "...XO....", "...XO....", "...XO....", "...XO....", "...XO...."], WHITE);
    const won = { ...split, passes: 1 };
    expect(botMove(won, 3, rng, { timeMs: 300 }).kind).toBe("pass");
  });

  it("Expert beats Novice on 9×9", () => {
    for (const seed of ["match-1", "match-2"]) {
    const rng = seededRng(seed);
    let g = newGoGame(9);
    let moves = 0;
    while (!g.ending && moves < 160) {
      const pos = currentPosition(g);
      if (isCounting(g)) {
        g = agreeCount(g, estimateDead(pos, rng));
        break;
      }
      const level = pos.turn === BLACK ? 3 : 1;
      const d = botMove(pos, level, rng, { moveNumber: moves, timeMs: 60_000, maxPlayouts: level === 3 ? 2000 : 200 });
      if (d.kind === "resign") g = resign(g, pos.turn);
      else g = playMove(g, d.kind === "pass" ? PASS : d.point) ?? playMove(g, PASS)!;
      moves++;
    }
    expect(g.ending?.winner).toBe(BLACK);
    }
  }, 120000);
});

describe("positional superko", () => {
  // Black to play at c4 takes the white stone at b4. Made to repeat a board from earlier in the
  // game, which simple ko alone (no ko point here) wouldn't stop.
  const y = fromDiagram([".XO..", "XO.O.", ".XO..", ".....", "....."], BLACK);
  const p = 1 * 5 + 2;
  const repeat = tryPlay(y, p)!.position;
  const game = { ...newGoGame(5), positions: [newPosition(5), { ...repeat, turn: WHITE }, y], moves: [0, 0] };

  it("a move that brings back an earlier board is illegal", () => {
    expect(tryPlay(y, p)).not.toBeNull();
    expect(playMove(game, p)).toBeNull();
    expect(superkoBanned(game)).toEqual([p]);
  });
  it("every other move and passing are still fine", () => {
    expect(playMove(game, PASS)).not.toBeNull();
    expect(playMove(game, 4 * 5 + 4)).not.toBeNull();
  });
  it("the bot and the coach leave a banned point alone", () => {
    for (let i = 0; i < 5; i++) {
      const r = search(y, { maxPlayouts: 300, timeMs: 1000, captureFirst: true, banned: [p] }, seededRng(`sk-${i}`));
      expect(r.ranked.some((m) => m.move === p)).toBe(false);
    }
  });
});
