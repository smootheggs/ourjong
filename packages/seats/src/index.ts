export * from "./types.ts";
export { big2Seats, finishBig2, BIG2_DEALS } from "./big2.ts";
export type { Big2Game } from "./big2.ts";

import type { SeatAdapter, SeatKind } from "./types.ts";
import { big2Seats } from "./big2.ts";

/** Every hidden-hand table, for a host that serves them all (the online server). */
export const ALL_SEATS: Readonly<Record<SeatKind, SeatAdapter<unknown>>> = {
  big2: big2Seats,
};
