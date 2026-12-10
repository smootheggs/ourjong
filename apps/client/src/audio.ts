import { getSettings } from "./settings";
import { clack } from "./sfx";
import type { Clack } from "./sfx";

/**
 * Central sound hook for the table. Game code calls `playSound("discard")` (and friends) at the
 * moment something happens. Tile sounds are synthesized clacks (sfx.ts); the dice still look for
 * a file, and the synthesized dice ticks in Dice.tsx cover for it. A missing file, a blocked autoplay or no
 * audio support at all is ignored: the game plays on silently.
 */
export const SOUND_FILES = {
  /** Your own or anyone's tile hitting the table. */
  discard: "/sounds/clack.mp3",
  /** A tile drawn from the wall. */
  draw: "/sounds/clack.mp3",
  /** Chow, pong or kong claimed. */
  claim: "/sounds/claim.mp3",
  /** Declining a claim. */
  pass: "/sounds/clack.mp3",
  /** A hand won. */
  win: "/sounds/claim.mp3",
  /** The dice, from the instant they are thrown. Add public/sounds/dice-roll.mp3. */
  dice: "/sounds/dice-roll.mp3",
} as const;

export type SoundName = keyof typeof SOUND_FILES;

const VOLUME: Partial<Record<SoundName, number>> = { pass: 0.35, draw: 0.5, dice: 0.6 };

/** The tile sounds are synthesized (sfx.ts), so they play with no files shipped. */
const SYNTH: Partial<Record<SoundName, Clack>> = { discard: "place", draw: "soft", pass: "soft", claim: "double", win: "shuffle" };

/** Fire-and-forget sound effect. */
export function playSound(name: SoundName): void {
  if (!getSettings().sound) return;
  const synth = SYNTH[name];
  if (synth) {
    clack(synth);
    return;
  }
  try {
    const audio = new Audio(SOUND_FILES[name]);
    audio.volume = VOLUME[name] ?? 0.8;
    void audio.play().catch(() => undefined);
  } catch {
    // No audio support.
  }
}
