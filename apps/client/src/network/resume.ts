import type { DuelAdapter } from "@ourjong/duels";
import type { NetTarget } from "./useMultiplayer";
import { insideApp, lanHost } from "./lanHost";

/**
 * Coming back to a Play Together table after Android closed the app in the background.
 *
 * While a device sits at a table, it notes which table (mahjong or the board game) and where the
 * link went; its seat's token is kept too (see `sessionStore`). When the page starts again within
 * half an hour, the app goes straight back to that table and takes the seat back. A host tablet
 * also brings its rooms back (lanHost.resume), so everyone else simply reconnects.
 */
export interface TableMark {
  /** "mahjong", or the board game ("chess", "go"…). */
  readonly game: string;
  readonly target: NetTarget;
  readonly savedAt: number;
}

const KEY = "ourjong.table.v1";
export const RESUME_WITHIN_MS = 30 * 60 * 1000;

const store = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** Notes that this device sits at a table (refreshed with each update from the host). */
export function markTable(game: string, target: NetTarget, now = Date.now()): void {
  try {
    store()?.setItem(KEY, JSON.stringify({ game, target, savedAt: now }));
  } catch {
    /* no coming back after a restart, then */
  }
}

/** The table was left on purpose: don't come back to it. */
export function clearTable(game?: string): void {
  try {
    const s = store();
    if (!s) return;
    if (game === undefined || pendingTable(Number.MAX_SAFE_INTEGER)?.game === game) s.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

const validTarget = (t: unknown): t is NetTarget => {
  if (typeof t !== "object" || t === null) return false;
  const { kind, url } = t as { kind?: unknown; url?: unknown };
  if (kind === "lan-host") return true;
  return (kind === "online" || kind === "lan-guest") && typeof url === "string" && url.length < 200;
};

/** The table to go back to, if the note is recent enough. */
export function pendingTable(within = RESUME_WITHIN_MS, now = Date.now()): TableMark | null {
  try {
    const raw = store()?.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<TableMark>;
    if (typeof v.game !== "string" || !/^[a-z0-9]{2,12}$/.test(v.game) || !validTarget(v.target) || typeof v.savedAt !== "number") return null;
    if (now - v.savedAt > within) return null;
    return { game: v.game, target: v.target, savedAt: v.savedAt };
  } catch {
    return null;
  }
}

/**
 * Where a seat's token is kept: the browser tab's own storage on the web (two tabs are two
 * players), but the app's lasting storage inside the app, so it outlives a restart.
 */
export function sessionStore(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return insideApp() ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

/** A seat at a table: its code, the name used, and (once seated) the secret token. */
export interface SeatSession {
  code: string;
  name: string;
  token?: string;
}

/** The seat saved under `key`, if it is recent enough to come back to. */
export function loadSeat(key: string, now = Date.now()): SeatSession | null {
  try {
    const raw = sessionStore()?.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { code, name, token, savedAt } = parsed as Record<string, unknown>;
    if (typeof code !== "string" || typeof name !== "string") return null;
    // An old seat is a table long gone: rejoining its code would open an empty room.
    if (typeof savedAt === "number" && now - savedAt > RESUME_WITHIN_MS) return null;
    return typeof token === "string" ? { code, name, token } : { code, name };
  } catch {
    return null;
  }
}

export function saveSeat(key: string, session: SeatSession | null, now = Date.now()): void {
  try {
    const s = sessionStore();
    if (!s) return;
    if (session) s.setItem(key, JSON.stringify({ ...session, savedAt: now }));
    else s.removeItem(key);
  } catch {
    // Storage blocked: play still works, you just can't come back after a restart.
  }
}

/**
 * Where `game`'s table should reconnect when the page starts, if this device was seated there a
 * moment ago: the same link (a host tablet first brings its rooms back). Null otherwise.
 */
export function resumeTarget(game: string, duel?: DuelAdapter<unknown>): NetTarget | null {
  const mark = pendingTable();
  if (!mark || mark.game !== game) return null;
  if (mark.target.kind === "lan-host" && !lanHost.resume(duel)) {
    clearTable(game);
    return null;
  }
  return mark.target;
}
