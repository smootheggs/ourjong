/**
 * Where a square board game (Chess, Go) puts its board, from the space it has. Two shapes:
 *
 *  - portrait: the board as wide as the screen, with the players and the panel under it. Room is
 *    kept below for `reserve` pixels of bars, moves and buttons; the board gets the rest.
 *  - landscape: the board as tall as the screen, with a side panel (between `sideMin` and
 *    `sideMax` wide) to its right holding the players, the moves and the buttons.
 *
 * Whichever gives the bigger board wins; portrait wins a near tie, because it reads more easily.
 * The result is whole pixels, so the board's grid never lands on half pixels.
 */
export interface BoardLayout {
  readonly mode: "portrait" | "landscape";
  /** The board's side, in CSS pixels. */
  readonly board: number;
  /** The side panel's width (landscape), or the column's width (portrait: the board's). */
  readonly panel: number;
  /** Portrait on a short screen: the panel is squeezed to one line of moves and one row of buttons. */
  readonly compact: boolean;
}

export interface BoardLayoutOptions {
  /** Portrait: height kept under (and over) the board for everything else. */
  readonly reserve: number;
  readonly sideMin: number;
  readonly sideMax: number;
  readonly gap: number;
  /** The smallest board worth drawing; below it the other layout is used if it is any better. */
  readonly minBoard?: number;
  /**
   * Portrait on a short screen: the height the squeezed panel needs. Used when the full panel
   * would shrink the board below nine tenths of the width.
   */
  readonly compactReserve?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function boardLayout(width: number, height: number, o: BoardLayoutOptions): BoardLayout {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const fullBoard = Math.floor(Math.max(0, Math.min(w, h - o.reserve)));
  const compact = o.compactReserve !== undefined && fullBoard < w * 0.9 && o.compactReserve < o.reserve;
  const portraitBoard = compact ? Math.floor(Math.max(0, Math.min(w, h - o.compactReserve!))) : fullBoard;
  const side = Math.floor(clamp(w - h - o.gap, o.sideMin, o.sideMax));
  const landscapeBoard = Math.floor(Math.max(0, Math.min(h, w - side - o.gap)));
  const min = o.minBoard ?? 0;
  const portraitFits = portraitBoard >= min;
  if (portraitFits && portraitBoard >= landscapeBoard * 0.96) return { mode: "portrait", board: portraitBoard, panel: portraitBoard, compact };
  if (!portraitFits && landscapeBoard < min && portraitBoard >= landscapeBoard) return { mode: "portrait", board: portraitBoard, panel: portraitBoard, compact };
  return { mode: "landscape", board: landscapeBoard, panel: Math.floor(Math.min(o.sideMax, w - landscapeBoard - o.gap)), compact: false };
}
