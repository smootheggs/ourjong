import { useEffect, useState } from "react";

/**
 * Updates without Obtainium: the APK asks the project's GitHub releases, at most once a day, for
 * the newest version, and offers the download when it is newer than this one. The download
 * itself is the browser's (Android then asks to install it over this one; saved games stay,
 * since every release is signed with the same key). The website is always the newest version
 * already, so it never asks.
 */
export const DOWNLOAD_URL = "https://github.com/smootheggs/ourjong/releases/latest/download/SlothLynx.apk";
export const RELEASES_URL = "https://github.com/smootheggs/ourjong/releases";
const LATEST_API = "https://api.github.com/repos/smootheggs/ourjong/releases/latest";
const KEY = "ourjong.update.v1";
const DAY = 24 * 60 * 60 * 1000;

export interface UpdateInfo {
  /** The newest release's version ("2.16.0"). */
  readonly latest: string;
  readonly newer: boolean;
  readonly checkedAt: number;
}

/** Inside the Android app (its page bridge is there), where updates are this page's to offer. */
export const inApp = (): boolean => typeof (globalThis as { SlothLynxRoom?: unknown }).SlothLynxRoom === "object";

/** "ourjong-v2.16.0" or "v2.16" to [2, 16, 0]; null for anything else. */
export function parseVersion(text: string): number[] | null {
  const m = /(\d+)\.(\d+)(?:\.(\d+))?\s*$/.exec(text.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}

/** Whether version a is newer than b. */
export function isNewer(a: string, b: string): boolean {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!;
  return false;
}

function saved(): UpdateInfo | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as { latest?: unknown; checkedAt?: unknown } | null;
    if (!raw || typeof raw.latest !== "string" || typeof raw.checkedAt !== "number") return null;
    return { latest: raw.latest, checkedAt: raw.checkedAt, newer: isNewer(raw.latest, __APP_VERSION__) };
  } catch {
    return null;
  }
}

/** When the last check didn't get an answer (offline, GitHub down): the next waits an hour. */
const TRIED_KEY = "ourjong.update.tried.v1";
const RETRY = 60 * 60 * 1000;

function triedRecently(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(TRIED_KEY));
    return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at < RETRY;
  } catch {
    return false;
  }
}

function noteTried(now = Date.now()): void {
  try {
    localStorage.setItem(TRIED_KEY, String(now));
  } catch {
    /* private mode: just don't remember */
  }
}

/** Asks GitHub for the newest release. Null when it can't be reached (offline, no releases). */
export async function checkForUpdate(): Promise<UpdateInfo | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  // Noted before asking, so an answer that never comes (offline) still counts as a try.
  noteTried();
  try {
    const res = await fetch(LATEST_API, { headers: { Accept: "application/vnd.github+json" }, signal: stop.signal, cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { tag_name?: unknown };
    const tag = typeof body.tag_name === "string" ? body.tag_name : "";
    const v = parseVersion(tag);
    if (!v) return null;
    const info = { latest: v.join("."), newer: isNewer(v.join("."), __APP_VERSION__), checkedAt: Date.now() };
    try {
      localStorage.setItem(KEY, JSON.stringify({ latest: info.latest, checkedAt: info.checkedAt }));
    } catch {
      /* private mode: just don't remember */
    }
    return info;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The newest release as last seen, checking again (in the app) when a day has passed. */
export function useUpdate(): UpdateInfo | null {
  const [info, setInfo] = useState<UpdateInfo | null>(() => (inApp() ? saved() : null));
  useEffect(() => {
    if (!inApp()) return;
    const last = saved();
    if (last && Date.now() - last.checkedAt < DAY) return;
    if (triedRecently()) return;
    let live = true;
    void checkForUpdate().then((next) => {
      if (live && next) setInfo(next);
    });
    return () => {
      live = false;
    };
  }, []);
  return info;
}
