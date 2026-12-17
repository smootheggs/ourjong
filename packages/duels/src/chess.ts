import { agreeDraw, current, fromUci, move, newGame, resign, timeOut } from "@ourjong/chess";
import type { Game } from "@ourjong/chess";
import type { DuelAdapter } from "./types.ts";

/** Chess: moves in UCI ("e2e4", "e7e8q"). */
export const chessDuel: DuelAdapter<Game> = {
  kind: "chess",
  first: "w",
  sideNames: { w: "White", b: "Black" },
  options: () => ({}),
  newGame: () => newGame(),
  toAct: (g) => (g.ending ? null : current(g).turn),
  act: (g, side, action) => {
    const pos = current(g);
    if (g.ending || pos.turn !== side) return null;
    const m = fromUci(pos, action);
    return m ? move(g, m) : null;
  },
  ending: (g) => (g.ending ? { winner: g.ending.result === "1-0" ? "w" : g.ending.result === "0-1" ? "b" : null, reason: g.ending.reason } : null),
  resign,
  agreeDraw,
  timeOut,
};
