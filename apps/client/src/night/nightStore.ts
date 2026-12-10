import { WORD_PACKS, defaultPackIds, parsePlayers } from "@ourjong/night";
import type { NightPlayer } from "@ourjong/night";
import type { KeyValueStore } from "../settings";

/**
 * What Game Night keeps on the device, and only by choice: the regular group (when "Save as a
 * regular group" is on) and which word packs are on. Tonight's scores and rounds stay in memory.
 */
export interface NightPrefs {
  readonly saveGroup: boolean;
  readonly groupName: string;
  readonly group: readonly NightPlayer[];
  readonly packIds: readonly string[];
}

export const NIGHT_KEY = "ourjong.night.v1";

export const DEFAULT_NIGHT: NightPrefs = {
  saveGroup: false,
  groupName: "",
  group: [],
  packIds: [...defaultPackIds()],
};

export function parseNightPrefs(raw: unknown): NightPrefs {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const known = new Set(WORD_PACKS.map((p) => p.id));
  const packIds = Array.isArray(o.packIds) ? o.packIds.filter((id): id is string => typeof id === "string" && known.has(id)) : DEFAULT_NIGHT.packIds;
  const saveGroup = o.saveGroup === true;
  return {
    saveGroup,
    groupName: typeof o.groupName === "string" ? o.groupName.slice(0, 24) : "",
    group: saveGroup ? parsePlayers(o.group) : [],
    packIds: [...new Set(packIds)],
  };
}

export function loadNightPrefs(store: KeyValueStore | null): NightPrefs {
  if (store === null) return DEFAULT_NIGHT;
  try {
    const text = store.getItem(NIGHT_KEY);
    return text === null ? DEFAULT_NIGHT : parseNightPrefs(JSON.parse(text));
  } catch {
    return DEFAULT_NIGHT;
  }
}

/** Saves the prefs; the group's names are written only while saving the group is switched on. */
export function saveNightPrefs(store: KeyValueStore | null, prefs: NightPrefs): void {
  if (store === null) return;
  try {
    const stored = prefs.saveGroup ? prefs : { ...prefs, group: [], groupName: "" };
    store.setItem(NIGHT_KEY, JSON.stringify(stored));
  } catch {
    /* blocked or full: tonight works the same */
  }
}

export function browserStore(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}
