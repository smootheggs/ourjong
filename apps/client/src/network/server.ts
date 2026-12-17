import { cleanServerUrl } from "../settings";
import { insideApp } from "./lanHost";

/**
 * Where "Online" plays: the server in Settings if one is set, otherwise the one this build was
 * made with (see __ONLINE_SERVER__). "self" means the site that served this page, which is how
 * the website is deployed (the Cloudflare Worker serves the game and runs the rooms). Returns an
 * origin like https://slothlynx.example.workers.dev, or "" when there is no server.
 */
export function onlineServer(setting: string, built: string = __ONLINE_SERVER__, page: { protocol: string; origin: string } | null = pageLocation()): string {
  if (setting) return setting;
  if (built === "self") return page && page.protocol === "https:" ? page.origin : "";
  return cleanServerUrl(built);
}

const pageLocation = (): { protocol: string; origin: string } | null => {
  if (typeof window === "undefined" || insideApp()) return null;
  return { protocol: window.location.protocol, origin: window.location.origin };
};

/** The room socket on a server: https://host → wss://host/room (http → ws, for local testing). */
export const roomSocketUrl = (origin: string): string => `${origin.replace(/^http/, "ws").replace(/\/+$/, "")}/room`;
