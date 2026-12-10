import type { BotLevel } from "@ourjong/engine";
import { getSettings, updateSettings } from "./settings";

/** The three bot strengths the menu offers, weakest first. The numbers are the engine's levels. */
export const DIFFICULTIES: readonly { level: BotLevel; label: string; hint: string }[] = [
  { level: 1, label: "Novice", hint: "Plays toward a complete hand and takes any claim" },
  { level: 2, label: "Intermediate", hint: "Plays for 3+ fan and claims with a plan" },
  { level: 3, label: "Expert", hint: "Plays for 3+ fan and folds when the table turns dangerous" },
];

export const DEFAULT_DIFFICULTY: BotLevel = 1;

/** The saved choice, or the default (see settings.ts: it never throws). */
export function loadDifficulty(): BotLevel {
  return getSettings().botLevel;
}

export function saveDifficulty(level: BotLevel): void {
  updateSettings({ botLevel: level });
}
