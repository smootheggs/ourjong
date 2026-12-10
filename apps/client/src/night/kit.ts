import { addRound, newCountdown, newScorePad } from "@ourjong/night";
import type { Countdown, DiceRoll, DiceSet, ScorePad } from "@ourjong/night";

/** The Night kit's state: kept by Game Night, so leaving the kit never loses the pad. */
export interface KitState {
  readonly pad: ScorePad;
  readonly dice: DiceSet;
  readonly roll: DiceRoll | null;
  /** Changes with every roll so the dice animate even when the faces repeat. */
  readonly rollId: number;
  readonly timer: Countdown;
  /** Whose turn the timer is on (index into tonight's players). */
  readonly turn: number;
  /** The first-player wheel: who it landed on, and how many full turns it has made. */
  readonly wheel: { readonly target: number | null; readonly turns: number };
}

export const TIMER_CHOICES = [30_000, 60_000, 120_000, 180_000] as const;

export function newKit(playerIds: readonly string[], dice: DiceSet = [6, 6]): KitState {
  return {
    pad: addRound(newScorePad(playerIds)),
    dice,
    roll: null,
    rollId: 0,
    timer: newCountdown(60_000),
    turn: 0,
    wheel: { target: null, turns: 0 },
  };
}
