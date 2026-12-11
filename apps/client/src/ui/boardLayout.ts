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
  /** The board's width, in CSS pixels (its side, for a square board). */
  readonly board: number;
  /** The board's height: `board` for a square board, more for a tall one (see `aspect`). */
  readonly boardHeight: number;
  /** The side panel's width (landscape), or the column's width (portrait: the board's, or wider for a tall board). */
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
  /** The board's width over its height (1, square, when left out; xiangqi and shogi are taller). */
  readonly aspect?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function boardLayout(width: number, height: number, o: BoardLayoutOptions): BoardLayout {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const a = o.aspect ?? 1;
  const tall = (board: number) => (a === 1 ? board : Math.floor(board / a));
  const fullBoard = Math.floor(Math.max(0, Math.min(w, (h - o.reserve) * a)));
  const compact = o.compactReserve !== undefined && fullBoard < w * 0.9 && o.compactReserve < o.reserve;
  const portraitBoard = compact ? Math.floor(Math.max(0, Math.min(w, (h - o.compactReserve!) * a))) : fullBoard;
  const side = Math.floor(clamp(w - h * a - o.gap, o.sideMin, o.sideMax));
  const landscapeBoard = Math.floor(Math.max(0, Math.min(h * a, w - side - o.gap)));
  const min = o.minBoard ?? 0;
  const portraitFits = portraitBoard >= min;
  // A tall board leaves the column wider than itself: the panel under it may use that width.
  const panel = a === 1 ? portraitBoard : Math.floor(Math.min(w, Math.max(portraitBoard, 560)));
  const portrait = { mode: "portrait" as const, board: portraitBoard, boardHeight: tall(portraitBoard), panel, compact };
  if (portraitFits && portraitBoard >= landscapeBoard * 0.96) return portrait;
  if (!portraitFits && landscapeBoard < min && portraitBoard >= landscapeBoard) return portrait;
  return { mode: "landscape", board: landscapeBoard, boardHeight: Math.min(Math.floor(h), tall(landscapeBoard)), panel: Math.floor(Math.min(o.sideMax, w - landscapeBoard - o.gap)), compact: false };
}
