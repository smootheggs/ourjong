export * from "./types.ts";
export { chessDuel } from "./chess.ts";
export { goDuel, GO_SIZES } from "./go.ts";
export type { GoDuel } from "./go.ts";
export { xiangqiDuel } from "./xiangqi.ts";
export { shogiDuel } from "./shogi.ts";
export { othelloDuel } from "./othello.ts";
export { checkersDuel } from "./checkers.ts";
export { backgammonDuel, encodeSteps, BACKGAMMON_LENGTHS } from "./backgammon.ts";
export type { BackgammonDuel } from "./backgammon.ts";

import type { DuelAdapter, DuelKind } from "./types.ts";
import { chessDuel } from "./chess.ts";
import { goDuel } from "./go.ts";
import { xiangqiDuel } from "./xiangqi.ts";
import { shogiDuel } from "./shogi.ts";
import { othelloDuel } from "./othello.ts";
import { checkersDuel } from "./checkers.ts";
import { backgammonDuel } from "./backgammon.ts";

/** Every game, for a host that serves them all (the online server). */
export const ALL_DUELS: Readonly<Record<DuelKind, DuelAdapter<unknown>>> = {
  chess: chessDuel,
  go: goDuel,
  xiangqi: xiangqiDuel,
  shogi: shogiDuel,
  othello: othelloDuel,
  checkers: checkersDuel,
  backgammon: backgammonDuel,
};
