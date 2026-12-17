import { describe, expect, it } from "vitest";
import { ALL_DUELS, applyAction, chessDuel, checkersDuel, goDuel, othelloDuel, replay, shogiDuel, xiangqiDuel } from "./index.ts";
import type { DuelAction } from "./index.ts";

const run = <G>(adapter: { newGame: (o: Record<string, number>) => G } & Parameters<typeof replay<G>>[0], actions: DuelAction[], options = {}) => replay(adapter, options, actions);

describe("duel adapters", () => {
  it("chess: legal moves in turn, the rest refused, mate ends it", () => {
    const g0 = chessDuel.newGame({});
    expect(chessDuel.toAct(g0)).toBe("w");
    expect(chessDuel.act(g0, "b", "e7e5")).toBeNull();
    expect(chessDuel.act(g0, "w", "e2e5")).toBeNull();
    const mate: DuelAction[] = [
      { side: "w", action: "f2f3" },
      { side: "b", action: "e7e5" },
      { side: "w", action: "g2g4" },
      { side: "b", action: "d8h4" },
    ];
    const g = run(chessDuel, mate);
    expect(chessDuel.ending(g)).toEqual({ winner: "b", reason: "checkmate" });
    expect(chessDuel.toAct(g)).toBeNull();
    expect(applyAction(chessDuel, g, "w", "!resign")).toBeNull();
  });

  it("the room's own actions: resign, draw, time", () => {
    const g = chessDuel.newGame({});
    expect(chessDuel.ending(applyAction(chessDuel, g, "w", "!resign")!)).toEqual({ winner: "b", reason: "resignation" });
    expect(chessDuel.ending(applyAction(chessDuel, g, "w", "!draw")!)?.winner).toBeNull();
    expect(chessDuel.ending(applyAction(chessDuel, g, "b", "!time")!)?.winner).toBe("w");
    expect(applyAction(chessDuel, g, "w", "!nonsense")).toBeNull();
  });

  it("replay picks up from an earlier replay and stops at a bad action", () => {
    const list: DuelAction[] = [
      { side: "w", action: "e2e4" },
      { side: "b", action: "e7e5" },
    ];
    const half = replay(chessDuel, {}, list.slice(0, 1));
    const full = replay(chessDuel, {}, list, { game: half, count: 1 });
    expect(full.moves.map((m) => m.san)).toEqual(["e4", "e5"]);
    const broken = replay(chessDuel, {}, [...list, { side: "b", action: "a7a5" }, { side: "w", action: "d2d4" }]);
    expect(broken.moves).toHaveLength(2);
  });

  it("xiangqi, shogi and checkers take their own notations", () => {
    expect(xiangqiDuel.act(xiangqiDuel.newGame({}), "w", "h2e2")).not.toBeNull();
    expect(xiangqiDuel.act(xiangqiDuel.newGame({}), "b", "h7e7")).toBeNull();
    expect(shogiDuel.toAct(shogiDuel.newGame({}))).toBe("b");
    expect(shogiDuel.act(shogiDuel.newGame({}), "b", "7g7f")).not.toBeNull();
    expect(checkersDuel.act(checkersDuel.newGame({}), "b", "11-15")).not.toBeNull();
    expect(checkersDuel.act(checkersDuel.newGame({}), "b", "11-19")).toBeNull();
  });

  it("othello takes squares and refuses passes", () => {
    const g = othelloDuel.newGame({});
    expect(othelloDuel.act(g, "b", "d3")).not.toBeNull();
    expect(othelloDuel.act(g, "b", "a1")).toBeNull();
    expect(othelloDuel.act(g, "b", "pass")).toBeNull();
    expect(othelloDuel.act(g, "w", "d3")).toBeNull();
  });

  it("go: sizes, moves, and counting both players agree to", () => {
    expect(goDuel.options({ size: 13 })).toEqual({ size: 13 });
    expect(goDuel.options({ size: 12 })).toEqual({ size: 9 });
    let g = goDuel.newGame({ size: 9 });
    expect(goDuel.act(g, "w", "40")).toBeNull();
    g = goDuel.act(g, "b", "40")!;
    expect(goDuel.act(g, "w", "40")).toBeNull(); // occupied
    g = goDuel.act(g, "w", "pass")!;
    g = goDuel.act(g, "b", "pass")!;
    expect(goDuel.toAct(g)).toBe("both");
    g = goDuel.act(g, "w", "dead 40")!;
    expect(g.dead).toEqual([40]);
    g = goDuel.act(g, "b", "agree")!;
    expect(goDuel.ending(g)).toBeNull();
    g = goDuel.act(g, "w", "dead 40")!; // changing the marks clears the agreement
    expect(g.agreed).toEqual([]);
    g = goDuel.act(g, "w", "agree")!;
    g = goDuel.act(g, "b", "agree")!;
    expect(goDuel.ending(g)).toEqual({ winner: "b", reason: "count" });
  });

  it("go: resume goes back to play", () => {
    let g = replay(goDuel, { size: 9 }, [
      { side: "b", action: "pass" },
      { side: "w", action: "pass" },
      { side: "w", action: "resume" },
    ]);
    expect(goDuel.toAct(g)).toBe("b");
    g = goDuel.act(g, "b", "10")!;
    expect(goDuel.toAct(g)).toBe("w");
  });

  it("every game is registered", () => {
    expect(Object.keys(ALL_DUELS).sort()).toEqual(["checkers", "chess", "go", "othello", "shogi", "xiangqi"]);
  });
});
