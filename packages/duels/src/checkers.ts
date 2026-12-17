import { checkers as ck } from "@ourjong/boardgames";
import type { DuelAdapter, Side } from "./types.ts";

const end = (g: ck.CheckersGame, winner: Side | null, reason: string): ck.CheckersGame => (g.ending ? g : { ...g, ending: { winner, reason } });
const other = (s: Side): Side => (s === "b" ? "w" : "b");

/** American checkers: moves as on a scoresheet ("11-15", "22x15x8"). Black moves first. */
export const checkersDuel: DuelAdapter<ck.CheckersGame> = {
  kind: "checkers",
  first: "b",
  sideNames: { b: "Black", w: "Red" },
  options: () => ({}),
  newGame: () => ck.newGame(),
  toAct: (g) => (g.ending ? null : ck.current(g).turn),
  act: (g, side, action) => {
    const pos = ck.current(g);
    if (g.ending || pos.turn !== side) return null;
    const m = ck.legalMoves(pos).find((x) => ck.moveText(x) === action);
    return m ? ck.move(g, m) : null;
  },
  ending: (g) => g.ending,
  resign: (g, side) => end(g, other(side), "resignation"),
  agreeDraw: (g) => end(g, null, "agreement"),
  timeOut: (g, side) => end(g, other(side), "time"),
};
