import { agreeDraw, current, fromIccs, move, newGame, resign, timeOut } from "@ourjong/xiangqi";
import type { Game } from "@ourjong/xiangqi";
import type { DuelAdapter } from "./types.ts";

/** Xiangqi: moves in ICCS ("h2e2"). Red is "w" and moves first. */
export const xiangqiDuel: DuelAdapter<Game> = {
  kind: "xiangqi",
  first: "w",
  sideNames: { w: "Red", b: "Black" },
  options: () => ({}),
  newGame: () => newGame(),
  toAct: (g) => (g.ending ? null : current(g).turn),
  act: (g, side, action) => {
    const pos = current(g);
    if (g.ending || pos.turn !== side) return null;
    const m = fromIccs(pos, action);
    return m ? move(g, m) : null;
  },
  ending: (g) => (g.ending ? { winner: g.ending.result === "1-0" ? "w" : g.ending.result === "0-1" ? "b" : null, reason: g.ending.reason } : null),
  resign,
  agreeDraw,
  timeOut,
};
