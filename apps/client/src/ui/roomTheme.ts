import { getSettings, subscribeSettings } from "../settings";
import type { Settings, ThemeId } from "../settings";

/**
 * Puts the chosen theme on the page: `data-theme` on <html> (index.css holds each theme's
 * --th-* colours; the felt theme sets none), the browser's theme colour, and, inside the
 * Android app, the window behind the page and the colour of the system bar icons.
 *
 * "Match the phone" reads night mode from the Android app when there is one (its WebView would
 * otherwise report the app's own dark theme), and from prefers-color-scheme in a browser.
 */

/** The Android app's bridge (MainActivity.RoomBridge), when the page runs inside it. */
interface RoomBridge {
  isNight(): boolean;
  setRoom(theme: string): void;
}

/** The colour of the browser bar and the Android window behind each theme. */
export const ROOM_COLOUR: Record<ThemeId, string> = {
  felt: "#0a241c",
  oled: "#000000",
  white: "#ffffff",
};

/** Which theme to show for these settings, given whether the phone is in night mode. */
export function resolveTheme(settings: Pick<Settings, "theme" | "matchPhone">, phoneIsDark: boolean): ThemeId {
  if (settings.matchPhone) return phoneIsDark ? "oled" : "white";
  return settings.theme;
}

function bridge(): RoomBridge | null {
  const b = (globalThis as { SlothLynxRoom?: RoomBridge }).SlothLynxRoom;
  return b && typeof b.isNight === "function" && typeof b.setRoom === "function" ? b : null;
}

/** Whether the phone (or the browser) is in dark mode right now. */
export function phoneIsDark(): boolean {
  try {
    const b = bridge();
    if (b) return b.isNight();
    return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

/** Shows `theme` on the page and tells the Android app, if there is one. */
export function applyTheme(theme: ThemeId): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "felt") delete root.dataset.theme;
  else root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ROOM_COLOUR[theme]);
  try {
    bridge()?.setRoom(theme);
  } catch {
    /* an older app without the bridge: the page still shows the theme */
  }
}

let started = false;

/** Applies the theme now and whenever the settings or the phone's night mode change. Once. */
export function startRoomTheme(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  let shown: ThemeId | null = null;
  const update = () => {
    const next = resolveTheme(getSettings(), phoneIsDark());
    if (next === shown) return;
    shown = next;
    applyTheme(next);
  };
  update();
  subscribeSettings(update);
  // The Android app sends this when night mode changes (MainActivity.onConfigurationChanged).
  window.addEventListener("oj-uimode", update);
  try {
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", update);
  } catch {
    /* no matchMedia: the Android event still works */
  }
}
