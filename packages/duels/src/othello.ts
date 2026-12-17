import { othello as ot } from "@ourjong/boardgames";
import type { DuelAdapter, Side } from "./types.ts";

const end = (g: ot.OthelloGame, winner: Side | null, reason: string): ot.OthelloGame => (g.ending ? g : { ...g, ending: { winner, reason } });
const other = (s: Side): Side => (s === "b" ? "w" : "b");

/** Othello: a square ("d3"). Passes happen by themselves, so a player never sends one. */
export const othelloDuel: DuelAdapter<ot.OthelloGame> = {
  kind: "othello",
  first: "b",
  sideNames: { b: "Black", w: "White" },
  options: () => ({}),
  newGame: () => ot.newGame(),
  toAct: (g) => (g.ending ? null : ot.current(g).turn),
  act: (g, side, action) => {
    const pos = ot.current(g);
    if (g.ending || pos.turn !== side) return null;
    const sq = ot.squareOf(action);
    if (typeof sq !== "number" || sq < 0 || !ot.legalMoves(pos).includes(sq)) return null;
    return ot.move(g, sq);
  },
  ending: (g) => g.ending,
  resign: (g, side) => end(g, other(side), "resignation"),
  agreeDraw: (g) => end(g, null, "agreement"),
  timeOut: (g, side) => end(g, other(side), "time"),
};
