# SlothLynx client

The game: React 19 + Vite, plain inline styles, no UI framework.

- `src/App.tsx` routes between the mahjong menu, the tables and the other screens.
- `src/components/` the mahjong table and its pieces (`GameTable`, `TileView`, `Dice`, …).
- `src/ui/` the shared look: `theme.ts` (felts, gold, glass, type) and `kit.tsx` (coin, buttons,
  glass panels, switches, segmented controls, ivory pieces). New screens build from these.
- `src/screens/` screens outside the table (Settings, …).
- `src/settings.ts` the only thing saved on the device: preferences, validated on every read.

`npm test` runs the unit tests (Vitest); `npm run build` type-checks and builds.
