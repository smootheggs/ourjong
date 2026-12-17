/**
 * Tile sizes for Rummy Tiles, from the space the screen gives (CSS pixels, inside the safe areas).
 *
 * Three layouts:
 *  - "column": a phone or tablet held upright. The table, then the rack with its buttons under it.
 *  - "wide": a tablet on its side. The rack's buttons stand in a column beside the rack.
 *  - "side": a phone on its side. Height is precious, so the buttons move to a slim column down
 *    the right edge and the table and rack share the rest.
 *
 * The rack's tiles are what you handle, so they get the room. The table's tiles are sized to fill
 * the table (`fitTable`): big while it's empty, smaller as it fills, never below a readable size.
 */
export type RummyLayout = "column" | "wide" | "side";

export interface RummySizes {
  /** A rack tile's width. */
  readonly rack: number;
  readonly layout: RummyLayout;
  /** The buttons beside the rack (wide) or down the side (side), rather than under it. */
  readonly wide: boolean;
  /** The table tiles' largest and smallest widths. */
  readonly tableMax: number;
  readonly tableMin: number;
}

/** The rack's buttons column, beside the rack on a wide screen. */
export const RACK_CONTROLS = 320;
/** The buttons column down the right edge of a phone on its side. */
export const SIDE_CONTROLS = 138;
const PAD = 32; // the screen's side padding, both sides
const RACK_PAD = 32; // the rack card's inner padding, both sides
const GAP = 6; // between rack tiles

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function rummySizes(width: number, height: number): RummySizes {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const layout: RummyLayout = w > h && h < 560 ? "side" : w >= 880 && w >= h ? "wide" : "column";
  const beside = layout === "wide" ? RACK_CONTROLS + 16 : layout === "side" ? SIDE_CONTROLS + 10 : 0;
  const rackWidth = w - PAD - (layout === "side" ? 20 : RACK_PAD) - beside;
  // On its side a phone shows one row that scrolls, so its tiles can be a little bigger.
  const perRow = layout === "column" ? (rackWidth < 560 ? 8 : 11) : layout === "side" ? 12 : 14;
  const byWidth = (rackWidth + GAP) / perRow - GAP;
  // Two rows of rack tiles stay within about a sixth (upright) or a fifth (on its side) of the height.
  const byHeight = h * (layout === "column" ? 0.065 : layout === "wide" ? 0.085 : 0.11);
  const rack = Math.floor(clamp(Math.min(byWidth, byHeight), 30, 80));
  const tableMax = Math.floor(clamp(Math.min(rack * 1.05, layout === "side" ? 46 : 72), 28, 72));
  const tableMin = layout === "side" ? 22 : w < 600 ? 24 : 30;
  return { rack, layout, wide: layout !== "column", tableMax, tableMin };
}

/** The table's box spacing, which must match RummyTable's styles. */
export const TABLE_SPACING = {
  padX: 18,
  padY: 16,
  /** Between sets on a line, and between lines. */
  gapX: 22,
  gapY: 14,
  /** Inside a set: its padding and the gap between tiles. */
  setPad: 6,
  tileGap: 3,
} as const;

/**
 * The largest table tile width (whole pixels, between min and max) at which every set — plus the
 * "New set" box when it's your turn — fits the table without scrolling. `sets` is each set's tile
 * count; `notes` the number of sets showing a problem line under them.
 */
export function fitTable(sets: readonly number[], width: number, height: number, min: number, max: number, withNewSet: boolean, notes = 0): number {
  const S = TABLE_SPACING;
  const innerW = width - S.padX * 2;
  const innerH = height - S.padY * 2;
  const fits = (t: number) => {
    const boxes = sets.map((n) => n * t + (n - 1) * S.tileGap + S.setPad * 2);
    if (withNewSet) boxes.push(t * 3 + S.setPad * 2);
    let lines = 1;
    let x = 0;
    for (const b of boxes) {
      if (b > innerW) return false;
      const next = x === 0 ? b : x + S.gapX + b;
      if (next > innerW) {
        lines++;
        x = b;
      } else x = next;
    }
    const lineH = t * 1.35 + t * 0.075 + S.setPad * 2;
    // Problem notes add a line of text under their set; allow for one per line at most.
    return lines * lineH + (lines - 1) * S.gapY + Math.min(notes, lines) * 20 <= innerH;
  };
  for (let t = Math.floor(max); t > min; t--) if (fits(t)) return t;
  return Math.floor(min);
}

/**
 * The largest rack tile width (whole pixels, between min and max) at which the rack's contents —
 * single tiles and framed clusters from the sort buttons — wrap into rows no taller than
 * `maxHeight`. `items` lists each item's tile count and whether it's framed (a framed set carries
 * a Play badge above it).
 */
export function fitRack(items: readonly { tiles: number; framed: boolean; badge: boolean }[], width: number, maxHeight: number, min: number, max: number): number {
  const fits = (t: number) => {
    let rows = 0;
    let x = 0;
    let rowBadge = false;
    let height = 0;
    const endRow = () => {
      if (rows > 0) height += t * 1.35 + t * 0.075 + (rowBadge ? 14 : 0) + 10 + (rows > 1 ? 10 : 0);
    };
    for (const it of items) {
      const w = it.tiles * t + (it.tiles - 1) * 3 + (it.framed ? 10 : 0);
      if (rows === 0 || x + 6 + w > width) {
        endRow();
        rows++;
        x = w;
        rowBadge = it.badge;
      } else {
        x += 6 + w;
        rowBadge = rowBadge || it.badge;
      }
    }
    endRow();
    return height <= maxHeight;
  };
  for (let t = Math.floor(max); t > min; t--) if (fits(t)) return t;
  return Math.floor(min);
}
