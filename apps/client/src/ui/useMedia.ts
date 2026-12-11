import { useSyncExternalStore } from "react";

/** A media query, live: re-renders when it starts or stops matching. False where there is no window. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches,
    () => false,
  );
}

/** A phone held upright, or any screen too short for the full menus: the compact layouts. */
export const COMPACT_QUERY = "(max-width: 599px), (max-height: 820px)";
