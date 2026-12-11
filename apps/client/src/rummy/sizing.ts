/**
 * Tile sizes for Rummy Tiles, from the space the screen gives (CSS pixels, inside the safe areas).
 * The rack's tiles are what you handle, so they get the room: about eight to a row on a phone,
 * eleven on a tablet held upright, fourteen when the buttons sit beside the rack. The table's tiles
 * are a little smaller, so a busy table still fits. `wide` puts the rack's buttons beside it.
 */
export interface RummySizes {
  /** A table tile's width. */
  readonly table: number;
  /** A rack tile's width. */
  readonly rack: number;
  /** The buttons beside the rack (a landscape screen) rather than under it. */
  readonly wide: boolean;
}

/** The rack's buttons column, beside the rack on a wide screen. */
export const RACK_CONTROLS = 300;
const PAD = 32; // the screen's side padding, both sides
const RACK_PAD = 32; // the rack card's inner padding, both sides
const GAP = 6; // between rack tiles

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function rummySizes(width: number, height: number): RummySizes {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const wide = w >= 880 && w >= h;
  const rackWidth = w - PAD - RACK_PAD - (wide ? RACK_CONTROLS + 16 : 0);
  const perRow = wide ? 14 : rackWidth < 560 ? 8 : 11;
  const byWidth = (rackWidth + GAP) / perRow - GAP;
  // Two rows of rack tiles stay within about a sixth (upright) or a fifth (on its side) of the height.
  const byHeight = h * (wide ? 0.085 : 0.065);
  const rack = Math.floor(clamp(Math.min(byWidth, byHeight), 30, 80));
  const table = Math.floor(clamp(Math.min(w / 22, h / 20, rack * 0.8), 24, 60));
  return { table, rack, wide };
}
