export * from "./types.ts";
export { big2Seats, finishBig2, BIG2_DEALS } from "./big2.ts";
export type { Big2Game } from "./big2.ts";
export { spadesSeats, settleSpades, SPADES_TARGETS } from "./spades.ts";
export type { SpadesGame } from "./spades.ts";
export { ddzSeats, settleDdz, DDZ_DEALS } from "./doudizhu.ts";
export type { DdzGame } from "./doudizhu.ts";
export { euchreSeats, settleEuchre, EUCHRE_TARGETS } from "./euchre.ts";
export type { EuchreGame } from "./euchre.ts";
export { bridgeSeats, settleBridge, callAction } from "./bridge.ts";
export type { BridgeGame } from "./bridge.ts";
export { skatSeats, settleSkat, gameAction, SKAT_DEALS } from "./skat.ts";
export type { SkatGameState } from "./skat.ts";
export { doppelSeats, settleDoppel, DOPPEL_DEALS } from "./doppelkopf.ts";
export type { DoppelGame } from "./doppelkopf.ts";
export { ginSeats, countGin, GIN_TARGETS } from "./gin.ts";
export type { GinGame } from "./gin.ts";
export { pokerSeats, pokerAction, POKER_STACK, POKER_START_BB } from "./poker.ts";
export type { PokerGame } from "./poker.ts";
export { baccaratSeats, BACCARAT_BANKROLL } from "./baccarat.ts";
export type { BaccaratGame, BaccaratSeat } from "./baccarat.ts";
export { tienGowSeats, TIENGOW_HANDS } from "./tiengow.ts";
export type { TienGowGame } from "./tiengow.ts";
export { yachtSeats } from "./yacht.ts";
export { chineseSeats } from "./chinese.ts";
export { rummySeats, encodeTurn } from "./rummy.ts";
export { trainSeats, fivesSeats, TRAIN_ROUNDS, FIVES_TARGETS } from "./dominoes.ts";
export type { TrainGame, FivesGame } from "./dominoes.ts";
export { offiziersSeats, settleOffiziers, OFFIZIERS_DEALS } from "./offiziers.ts";
export type { OffiziersGame } from "./offiziers.ts";
export { blackjackSeats, BJ_BANKROLL } from "./blackjack.ts";
export type { BlackjackGame, BjSeat } from "./blackjack.ts";

import type { SeatAdapter, SeatKind } from "./types.ts";
import { big2Seats } from "./big2.ts";
import { spadesSeats } from "./spades.ts";
import { ddzSeats } from "./doudizhu.ts";
import { euchreSeats } from "./euchre.ts";
import { bridgeSeats } from "./bridge.ts";
import { skatSeats } from "./skat.ts";
import { doppelSeats } from "./doppelkopf.ts";
import { ginSeats } from "./gin.ts";
import { pokerSeats } from "./poker.ts";
import { baccaratSeats } from "./baccarat.ts";
import { tienGowSeats } from "./tiengow.ts";
import { yachtSeats } from "./yacht.ts";
import { chineseSeats } from "./chinese.ts";
import { rummySeats } from "./rummy.ts";
import { fivesSeats, trainSeats } from "./dominoes.ts";
import { offiziersSeats } from "./offiziers.ts";
import { blackjackSeats } from "./blackjack.ts";

/** Every hidden-hand table, for a host that serves them all (the online server). */
export const ALL_SEATS: Readonly<Record<SeatKind, SeatAdapter<unknown>>> = {
  big2: big2Seats as SeatAdapter<unknown>,
  spades: spadesSeats as SeatAdapter<unknown>,
  doudizhu: ddzSeats as SeatAdapter<unknown>,
  euchre: euchreSeats as SeatAdapter<unknown>,
  bridge: bridgeSeats as SeatAdapter<unknown>,
  skat: skatSeats as SeatAdapter<unknown>,
  doppelkopf: doppelSeats as SeatAdapter<unknown>,
  gin: ginSeats as SeatAdapter<unknown>,
  poker: pokerSeats as SeatAdapter<unknown>,
  baccarat: baccaratSeats as SeatAdapter<unknown>,
  tiengow: tienGowSeats as SeatAdapter<unknown>,
  yacht: yachtSeats as SeatAdapter<unknown>,
  chinese: chineseSeats as SeatAdapter<unknown>,
  rummy: rummySeats as SeatAdapter<unknown>,
  train: trainSeats as SeatAdapter<unknown>,
  fives: fivesSeats as SeatAdapter<unknown>,
  offiziers: offiziersSeats as SeatAdapter<unknown>,
  blackjack: blackjackSeats as SeatAdapter<unknown>,
};
