import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

// One version for everything: the About screen, the PWA and the Android app (see
// android/app/build.gradle.kts) all read apps/client/package.json.
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

// Colours shared with the app's dark green glass look.
const THEME = "#0a241c"; // the browser / status bar colour
const BACKGROUND = "#12382d"; // the splash screen behind the icon while the app starts

// The online game server the build plays through by default: an https origin, or "self" when
// the site itself is the server (the Cloudflare deploy). Empty: no default; Settings can add one.
const ONLINE_SERVER = (process.env.SLOTHLYNX_ONLINE_URL ?? "").trim();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __ONLINE_SERVER__: JSON.stringify(ONLINE_SERVER),
  },
  plugins: [
    react(),
    VitePWA({
      // The Android app (android/) carries the game in its APK, so it needs no service worker:
      // build it with OURJONG_APK=1. The web build keeps the PWA as before.
      disable: process.env.OURJONG_APK === "1",

      // A new build downloads in the background and takes over on the next launch, with no prompt.
      registerType: "autoUpdate",

      // Files from /public that must be in the offline cache even though no code imports them.
      includeAssets: [
        "favicon.ico",
        "apple-touch-icon-180x180.png",
        "sloth-lynx.svg",
        "sounds/*.mp3",
        "sounds/*.wav",
      ],

      manifest: {
        id: "/",
        name: "SlothLynx",
        short_name: "SlothLynx",
        description: "Mahjong, chess, go, Rummy Tiles and Game Night. Play offline, alone or passing one device around.",
        lang: "en",
        start_url: "/",
        scope: "/",
        display: "standalone", // no browser bars: it opens like a native app
        orientation: "any",
        theme_color: THEME,
        background_color: BACKGROUND,
        categories: ["games"],
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          // The same artwork with extra margin, so Android can crop it to a circle or squircle.
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },

      workbox: {
        // Everything the build produces, plus everything in /public, is cached on first visit.
        // That is the whole game: after one online launch it runs with no connection at all.
        globPatterns: ["**/*.{js,css,html,ico,png,svg,mp3,wav,webmanifest,txt,woff2,woff}"],
        // Open any address while offline and get the app shell.
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Sound files can be bigger than the 2 MiB default.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
});
