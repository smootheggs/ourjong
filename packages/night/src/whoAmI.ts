import type { Rng } from "./random.ts";
import { shuffled } from "./random.ts";
import type { Word } from "./packs.ts";

/**
 * Who Am I?: one player holds the device to their forehead, screen out. The others describe the
 * word on it; tilt down for a right answer, up to pass, until the time runs out.
 *
 * Scoring: one point per word guessed.
 */

export interface WhoAmIRound {
  readonly guesser: string;
  readonly durationMs: number;
  readonly deck: readonly Word[];
  /** The card on the forehead (index into `deck`). */
  readonly index: number;
  readonly results: readonly { readonly word: string; readonly got: boolean }[];
  readonly over: boolean;
}

export function newWhoAmIRound(guesser: string, words: readonly Word[], usedWords: ReadonlySet<string>, durationMs: number, rng: Rng): WhoAmIRound {
  if (words.length === 0) throw new Error("Pick at least one word pack");
  const fresh = words.filter((w) => !usedWords.has(w.text));
  // Fresh words first, then the rest, so a long night only repeats once everything has come up.
  const deck = [...shuffled(rng, fresh.length > 0 ? fresh : words), ...shuffled(rng, fresh.length > 0 ? words.filter((w) => usedWords.has(w.text)) : [])];
  return { guesser, durationMs, deck, index: 0, results: [], over: false };
}

export const currentWord = (r: WhoAmIRound): Word | null => (r.over ? null : r.deck[r.index] ?? null);

/** Right (true) or passed (false); the round ends when the deck runs out. */
export function answer(r: WhoAmIRound, got: boolean): WhoAmIRound {
  const word = currentWord(r);
  if (word === null) return r;
  const index = r.index + 1;
  return { ...r, index, results: [...r.results, { word: word.text, got }], over: index >= r.deck.length };
}

/** Time's up. */
export function endRound(r: WhoAmIRound): WhoAmIRound {
  return r.over ? r : { ...r, over: true };
}

export const scoreOf = (r: WhoAmIRound): number => r.results.filter((x) => x.got).length;

/* ---------- Reading the tilt ---------- */

/**
 * Turns the device's gravity reading into answers. `z` is gravity along the axis out of the
 * screen, as a share of g: about 0 with the device upright on a forehead, near +1 with the screen
 * facing the ceiling (head tipped back: pass) and near -1 facing the floor (head down: got it).
 * This holds whichever way the device is turned, unlike the orientation angles, which jump
 * around exactly at upright.
 *
 * An answer counts once per tilt: the reader re-arms only after the device comes back upright.
 */
export interface TiltState {
  readonly armed: boolean;
}

export const TILT_START: TiltState = { armed: false };
/** Past this share of g counts as a tilt. */
export const TILT_THRESHOLD = 0.6;
/** Within this, the device is upright again. */
export const UPRIGHT_BAND = 0.35;

export function readTilt(state: TiltState, z: number): { state: TiltState; event: "got" | "pass" | null } {
  if (!Number.isFinite(z)) return { state, event: null };
  if (Math.abs(z) <= UPRIGHT_BAND) return { state: { armed: true }, event: null };
  if (!state.armed) return { state, event: null };
  if (z <= -TILT_THRESHOLD) return { state: { armed: false }, event: "got" };
  if (z >= TILT_THRESHOLD) return { state: { armed: false }, event: "pass" };
  return { state, event: null };
}

/** Gravity along the screen's axis as a share of g, from a devicemotion reading. */
export function screenAxisG(x: number | null, y: number | null, z: number | null): number {
  if (z === null || !Number.isFinite(z)) return Number.NaN;
  const g = Math.hypot(x ?? 0, y ?? 0, z);
  return g < 4 ? Number.NaN : z / g; // under 4 m/s² of gravity the reading is noise (or free fall)
}

/* ---------- A night of rounds ---------- */

export interface WhoAmIMatch {
  readonly scores: Readonly<Record<string, number>>;
  readonly rounds: readonly { readonly guesser: string; readonly score: number; readonly words: readonly string[] }[];
}

export const EMPTY_WHO_AM_I: WhoAmIMatch = { scores: {}, rounds: [] };

export function recordWhoAmI(match: WhoAmIMatch, r: WhoAmIRound): WhoAmIMatch {
  if (!r.over) return match;
  const score = scoreOf(r);
  return {
    scores: { ...match.scores, [r.guesser]: (match.scores[r.guesser] ?? 0) + score },
    rounds: [...match.rounds, { guesser: r.guesser, score, words: r.results.map((x) => x.word) }],
  };
}

export function wordsSeen(match: WhoAmIMatch): Set<string> {
  return new Set(match.rounds.flatMap((r) => r.words));
}
