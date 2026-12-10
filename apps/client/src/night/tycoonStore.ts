import { BAY_EDITION, DEFAULT_RULES, parseEdition } from "@ourjong/night";
import type { BankRules, Edition } from "@ourjong/night";
import type { KeyValueStore } from "../settings";

/**
 * What the Property Tycoon bank keeps on the device: your edition's names and prices, and the
 * house rules. No players and no money: a game in progress lives in memory, like the rest of
 * Game Night.
 */
export const TYCOON_KEY = "ourjong.tycoon.v1";

export interface TycoonPrefs {
  readonly edition: Edition;
  readonly rules: BankRules;
}

export const DEFAULT_TYCOON: TycoonPrefs = { edition: BAY_EDITION, rules: DEFAULT_RULES };

const whole = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : fallback);

export function parseTycoonPrefs(raw: unknown): TycoonPrefs {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const r = typeof o.rules === "object" && o.rules !== null ? (o.rules as Record<string, unknown>) : {};
  return {
    edition: parseEdition(o.edition),
    rules: {
      startingCash: whole(r.startingCash, 0, 100000, DEFAULT_RULES.startingCash),
      salary: whole(r.salary, 0, 10000, DEFAULT_RULES.salary),
      pot: typeof r.pot === "boolean" ? r.pot : DEFAULT_RULES.pot,
    },
  };
}

export function loadTycoonPrefs(store: KeyValueStore | null): TycoonPrefs {
  try {
    const text = store?.getItem(TYCOON_KEY);
    return text ? parseTycoonPrefs(JSON.parse(text)) : DEFAULT_TYCOON;
  } catch {
    return DEFAULT_TYCOON;
  }
}

export function saveTycoonPrefs(store: KeyValueStore | null, prefs: TycoonPrefs): void {
  try {
    store?.setItem(TYCOON_KEY, JSON.stringify(prefs));
  } catch {
    /* full or blocked: the bank works the same */
  }
}
