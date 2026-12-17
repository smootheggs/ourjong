import { agreeDraw, current, fromUsi, move, newGame, resign, timeOut } from "@ourjong/shogi";
import type { Game } from "@ourjong/shogi";
import type { DuelAdapter } from "./types.ts";

/** Shogi: moves in USI ("7g7f", "P*5e", "8h2b+"). Sente is "b" and moves first. */
export const shogiDuel: DuelAdapter<Game> = {
  kind: "shogi",
  first: "b",
  sideNames: { b: "Sente", w: "Gote" },
  options: () => ({}),
  newGame: () => newGame(),
  toAct: (g) => (g.ending ? null : current(g).turn),
  act: (g, side, action) => {
    const pos = current(g);
    if (g.ending || pos.turn !== side) return null;
    const m = fromUsi(pos, action);
    return m ? move(g, m) : null;
  },
  ending: (g) => g.ending,
  resign,
  agreeDraw,
  timeOut,
};
