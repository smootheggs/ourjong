/**
 * SlothLynx's look, as values: the felt, the frosted glass, the gold, the ivory pieces and the
 * type. Every screen outside the mahjong table builds from these, so a new table or a Game
 * Night screen keeps the same bones (see the mockups: "Ourjong — Game Hall" and "Game Night").
 *
 * The room colours are CSS variables (--th-*) with the felt look as their fallback: the felt
 * theme defines none of them, and OLED black and White set them in index.css. Tiles, boards,
 * pieces and the gold coin keep one look in every theme. In SVG, set a themed colour through
 * style={{ fill }} rather than the fill attribute.
 */

export const SERIF = '"Noto Serif TC", "Noto Serif CJK TC", "PingFang TC", "Hiragino Mincho ProN", "Noto Serif", serif';
export const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
/** Pencil-on-a-pad notes and scores in Game Night. Bundled (OFL) so it works offline. */
export const HAND = '"Caveat", "Segoe Print", "Bradley Hand", cursive';

export const INK = "var(--th-ink, #f4efe0)";
export const INK_DIM = "var(--th-ink-dim, rgba(244,239,224,0.74))";
export const INK_FAINT = "var(--th-ink-faint, rgba(244,239,224,0.5))";
export const CREAM = "var(--th-cream, #fff3c4)";
export const GOLD = "var(--th-gold, #ffd978)";
export const GOLD_SOFT = "var(--th-gold-soft, #ffe3a1)";
export const GOLD_DEEP = "var(--th-gold-deep, #f2b134)";
export const LINE = "var(--th-line, rgba(255,255,255,0.10))";

/** The felt behind each kind of screen. */
export const FELT = {
  /** The mahjong table and the hall: green that glows in the middle. */
  table: "var(--th-room, radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%))",
  /** Game Night: midnight teal. */
  night: "var(--th-room, radial-gradient(ellipse at 50% 28%, #1f5f5a 0%, #143e4c 42%, #0a1828 100%))",
  /** Imposter. */
  rose: "var(--th-room, radial-gradient(ellipse at 50% 34%, #6b2f45 0%, #33203c 45%, #0a1828 100%))",
  /** Who Am I? */
  violet: "var(--th-room, radial-gradient(ellipse at 50% 45%, #4a3480 0%, #2a2350 45%, #0a1828 100%))",
  /** Mind Meld. */
  teal: "var(--th-room, radial-gradient(ellipse at 50% 40%, #1d6b66 0%, #12404a 45%, #0a1828 100%))",
  /** Fishbowl. */
  lagoon: "var(--th-room, radial-gradient(ellipse at 50% 36%, #1f5a8a 0%, #163a5e 45%, #0a1828 100%))",
} as const;

export type Felt = keyof typeof FELT;

/** The solid colour under each felt: the page behind it and the Android splash. */
export const FELT_BASE: Record<Felt, string> = {
  table: "var(--th-room-base, #12382d)",
  night: "var(--th-room-base, #0f2a3a)",
  rose: "var(--th-room-base, #2a1a30)",
  violet: "var(--th-room-base, #1c1a3c)",
  teal: "var(--th-room-base, #0f3036)",
  lagoon: "var(--th-room-base, #12304e)",
};

export const GLASS_BG = "var(--th-card, linear-gradient(180deg, rgba(18,40,40,0.84), rgba(8,18,22,0.84)))";
export const GOLD_GRADIENT = "linear-gradient(180deg, #ffe08a 0%, #f6b73c 48%, #de8a14 100%)";
export const COIN_GRADIENT = "radial-gradient(circle at 35% 30%, #fff3c4 0%, #ffd978 35%, #e09a1d 75%, #9a6410 100%)";
export const IVORY = "#fbf7ea";
export const IVORY_EDGE = "#c9bd98";

/** Each party game's own colour: rose for Imposter, violet for Who Am I?. */
export const ACCENT = {
  rose: "#e86a7a",
  violet: "#b48cff",
  sky: "#7ec8f2",
  mint: "#7ee2a1",
  amber: "#ffb37a",
} as const;

/** Player colours, in seat order: told apart by lightness as well as hue. */
export const PLAYER_COLOURS = ["#f2b134", "#e86a7a", "#7ec8f2", "#b48cff", "#7ee2a1", "#ffb37a", "#f4efe0", "#9fb8ad"] as const;
