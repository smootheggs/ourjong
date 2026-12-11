import { useSyncExternalStore } from "react";
import type { BotLevel } from "@ourjong/engine";

/**
 * Preferences that outlive the app: sound, haptics, the coach's default, the bot strength and
 * the mahjong rules you last picked, and the theme. They are the only things SlothLynx writes to storage; player
 * names, hands in progress and the ledger stay in memory, as before.
 *
 * Storage can be missing, blocked (a private window) or hold anything at all (an older build,
 * a hand edit), so every read is validated field by field and nothing here ever throws: a bad
 * value falls back to its default and the rest are kept.
 */

export type MahjongRules = "hk" | "tw" | "jp";
/** The room around the games: the green felt, OLED black or White. */
export type ThemeId = "felt" | "oled" | "white";
export const THEME_IDS: readonly ThemeId[] = ["felt", "oled", "white"];

export interface Settings {
  readonly sound: boolean;
  readonly haptics: boolean;
  /** Whether a new local game starts with the coach switched on. */
  readonly coachDefault: boolean;
  readonly botLevel: BotLevel;
  /** The rule set the mahjong menu starts on. */
  readonly mahjongRules: MahjongRules;
  /** The room around the games. */
  readonly theme: ThemeId;
  /** Follow the phone instead: White by day, OLED black when the phone is dark. */
  readonly matchPhone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  haptics: true,
  coachDefault: false,
  botLevel: 1,
  mahjongRules: "hk",
  theme: "felt",
  matchPhone: false,
};

export const SETTINGS_KEY = "ourjong.settings.v1";
/** Where 0.x builds kept the bot strength, read once so nobody loses their choice. */
export const LEGACY_DIFFICULTY_KEY = "ourjong.difficulty";

/** The part of the Web Storage API this module uses, so tests can hand in a plain object. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const isBotLevel = (v: unknown): v is BotLevel => v === 1 || v === 2 || v === 3;
const isRules = (v: unknown): v is MahjongRules => v === "hk" || v === "tw" || v === "jp";
const isTheme = (v: unknown): v is ThemeId => v === "felt" || v === "oled" || v === "white";

/** Any value in, valid settings out: unknown or malformed fields take their default. */
export function parseSettings(raw: unknown): Settings {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const bool = (key: keyof Settings) =>
    typeof o[key] === "boolean" ? (o[key] as boolean) : (DEFAULT_SETTINGS[key] as boolean);
  return {
    sound: bool("sound"),
    haptics: bool("haptics"),
    coachDefault: bool("coachDefault"),
    botLevel: isBotLevel(o.botLevel) ? o.botLevel : DEFAULT_SETTINGS.botLevel,
    mahjongRules: isRules(o.mahjongRules) ? o.mahjongRules : DEFAULT_SETTINGS.mahjongRules,
    theme: isTheme(o.theme) ? o.theme : DEFAULT_SETTINGS.theme,
    matchPhone: bool("matchPhone"),
  };
}

/** Reads the saved settings (or the older difficulty key) from `store`; never throws. */
export function loadSettings(store: KeyValueStore | null): Settings {
  if (store === null) return DEFAULT_SETTINGS;
  try {
    const text = store.getItem(SETTINGS_KEY);
    if (text !== null) return parseSettings(JSON.parse(text));
    const legacy = Number(store.getItem(LEGACY_DIFFICULTY_KEY));
    return isBotLevel(legacy) ? { ...DEFAULT_SETTINGS, botLevel: legacy } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Writes `settings`; a full or blocked store just means they last for this visit. */
export function saveSettings(store: KeyValueStore | null, settings: Settings): void {
  if (store === null) return;
  try {
    store.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* private window or quota: keep going with the in-memory copy */
  }
}

function browserStore(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/* ---------- The app-wide store ---------- */

let current: Settings | null = null;
const listeners = new Set<() => void>();

/** The live settings, for code outside React (sound, haptics). */
export function getSettings(): Settings {
  if (current === null) current = loadSettings(browserStore());
  return current;
}

/** Changes some settings, saves them and tells every subscriber. */
export function updateSettings(patch: Partial<Settings>): void {
  const next = parseSettings({ ...getSettings(), ...patch });
  current = next;
  saveSettings(browserStore(), next);
  listeners.forEach((listener) => listener());
}

/** Back to the defaults, and forgets what was saved. */
export function resetSettings(): void {
  current = DEFAULT_SETTINGS;
  const store = browserStore();
  try {
    store?.removeItem(SETTINGS_KEY);
    store?.removeItem(LEGACY_DIFFICULTY_KEY);
  } catch {
    /* nothing to forget */
  }
  listeners.forEach((listener) => listener());
}

/** Calls `listener` after every change; returns the way to stop. */
export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const subscribe = subscribeSettings;

/** The settings, re-rendering whenever any of them change. */
export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}
