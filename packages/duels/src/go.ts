import { BLACK, PASS, WHITE, agreeCount, currentPosition, isCounting, loseOnTime, newGoGame, playMove, resign, resumePlay, toggleDead, DEFAULT_KOMI } from "@ourjong/go";
import type { GoGame, Stone } from "@ourjong/go";
import type { DuelAdapter, Side } from "./types.ts";

/**
 * Go over a network. Besides the game itself the players share the counting: after two passes
 * either may mark groups dead ("dead 40" toggles the group on point 40), and the count stands
 * when both have pressed Agree on the same marks ("agree"). Either may "resume" play instead.
 *
 * Moves: a point index ("40") or "pass". Black is "b" and plays first.
 */
export interface GoDuel {
  readonly go: GoGame;
  /** Points marked dead while counting, sorted. */
  readonly dead: readonly number[];
  /** Who has agreed to these marks. */
  readonly agreed: readonly Side[];
}

const stone = (s: Side): Stone => (s === "b" ? BLACK : WHITE);
const sideOf = (c: Stone): Side => (c === BLACK ? "b" : "w");
export const GO_SIZES = [9, 13, 19] as const;

export const goDuel: DuelAdapter<GoDuel> = {
  kind: "go",
  noDraws: true,
  first: "b",
  sideNames: { b: "Black", w: "White" },
  options: (raw) => {
    const size = typeof raw === "object" && raw !== null ? (raw as { size?: unknown }).size : undefined;
    return { size: GO_SIZES.includes(size as 9) ? (size as number) : 9 };
  },
  newGame: (options) => ({ go: newGoGame(GO_SIZES.includes(options.size as 9) ? options.size! : 9, DEFAULT_KOMI), dead: [], agreed: [] }),
  toAct: (g) => (g.go.ending ? null : isCounting(g.go) ? "both" : sideOf(currentPosition(g.go).turn)),
  act: (g, side, action) => {
    if (g.go.ending) return null;
    const pos = currentPosition(g.go);
    if (isCounting(g.go)) {
      if (action === "resume") return { go: resumePlay(g.go), dead: [], agreed: [] };
      if (action === "agree") {
        const agreed = g.agreed.includes(side) ? g.agreed : [...g.agreed, side];
        return agreed.length === 2 ? { go: agreeCount(g.go, new Set(g.dead)), dead: g.dead, agreed } : { ...g, agreed };
      }
      const m = /^dead (\d{1,3})$/.exec(action);
      if (!m) return null;
      const p = Number(m[1]);
      if (p >= pos.board.length || pos.board[p] === 0) return null;
      return { go: g.go, dead: [...toggleDead(pos, new Set(g.dead), p)].sort((a, b) => a - b), agreed: [] };
    }
    if (sideOf(pos.turn) !== side) return null;
    const point = action === "pass" ? PASS : /^\d{1,3}$/.test(action) ? Number(action) : NaN;
    if (Number.isNaN(point) || (point !== PASS && point >= pos.board.length)) return null;
    const next = playMove(g.go, point);
    return next ? { go: next, dead: [], agreed: [] } : null;
  },
  ending: (g) => (g.go.ending ? { winner: g.go.ending.winner === null ? null : sideOf(g.go.ending.winner), reason: g.go.ending.reason } : null),
  resign: (g, side) => ({ ...g, go: resign(g.go, stone(side)) }),
  // Go has no draw offers in this app; an agreed draw is not one of its endings.
  agreeDraw: (g) => g,
  timeOut: (g, side) => ({ ...g, go: loseOnTime(g.go, stone(side)) }),
};
