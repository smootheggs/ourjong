/** The app's version, from apps/client/package.json (vite.config.ts defines it at build time). */
declare const __APP_VERSION__: string;

/**
 * The online game server this build plays through by default (vite.config.ts, from the
 * SLOTHLYNX_ONLINE_URL environment variable): an https origin, "self" for the site the page is
 * served from, or "" for none. Settings › Game server overrides it.
 */
declare const __ONLINE_SERVER__: string;
