import type { GoPosition, Stone } from "@ourjong/go";

/** A position as plain data, to send to the bot's worker. */
export interface WirePosition {
  readonly size: number;
  readonly board: readonly number[];
  readonly turn: Stone;
  readonly ko: number;
  readonly passes: number;
  readonly captures: readonly [number, number, number];
}

export const toWire = (p: GoPosition): WirePosition => ({ size: p.size, board: [...p.board], turn: p.turn, ko: p.ko, passes: p.passes, captures: p.captures });
