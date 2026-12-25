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
  /** A short screen (portrait, or a phone on its side): the panel is squeezed to one line of moves and one row of buttons. */
  readonly compact: boolean;
  /**
   * Portrait on a near-square screen (a foldable's inner screen, a bubble, a tablet window): both
   * players share one row above the board and the links fold into a "More" button, so the board
   * gets nearly all the height (see `tightReserve`).
   */
  readonly tight?: boolean;
  /** Landscape with the board on the right (the player's choice in Settings); portrait ignores it. */
  readonly boardRight?: boolean;
}

export interface BoardLayoutOptions {
  /** Portrait: height kept under (and over) the board for everything else. */
  readonly reserve: number;
  readonly sideMin: number;
  /** Landscape on a near-square screen: the narrowest the side panel may get (squeezed) to give the board more. */
  readonly sideTight?: number;
  readonly sideMax: number;
  readonly gap: number;
  /** The smallest board worth drawing; below it the other layout is used if it is any better. */
  readonly minBoard?: number;
  /**
   * Portrait on a short screen: the height the squeezed panel needs. Used when the full panel
   * would shrink the board below nine tenths of the width.
   */
  readonly compactReserve?: number;
  /** Portrait, tight: the height the slimmest panel needs (one row of players, status, buttons). */
  readonly tightReserve?: number;
  /**
   * The board's width over its height (1, square, when left out; xiangqi and shogi are taller). A
   * board that lays out differently when the screen is sideways gives one for each.
   */
  readonly aspect?: number | { readonly portrait: number; readonly landscape: number };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function boardLayout(width: number, height: number, o: BoardLayoutOptions): BoardLayout {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const ap = typeof o.aspect === "object" ? o.aspect.portrait : (o.aspect ?? 1);
  const al = typeof o.aspect === "object" ? o.aspect.landscape : (o.aspect ?? 1);
  const tall = (board: number, a: number) => (a === 1 ? board : Math.floor(board / a));
  const fullBoard = Math.floor(Math.max(0, Math.min(w, (h - o.reserve) * ap)));
  const compact = o.compactReserve !== undefined && fullBoard < w * 0.9 && o.compactReserve < o.reserve;
  const squeezed = compact ? Math.floor(Math.max(0, Math.min(w, (h - o.compactReserve!) * ap))) : fullBoard;
  // Still well short of the width (a near-square screen): the slimmest panel, if there is one.
  const tightBoard = o.tightReserve !== undefined ? Math.floor(Math.max(0, Math.min(w, (h - o.tightReserve) * ap))) : 0;
  const tight = o.tightReserve !== undefined && squeezed < w * 0.94 && tightBoard > squeezed;
  const portraitBoard = tight ? tightBoard : squeezed;
  let side = Math.floor(clamp(w - h * al - o.gap, o.sideMin, o.sideMax));
  // The width, not the height, limits the board: a squeezed panel, down to sideTight, gives it more.
  if (o.sideTight !== undefined && w - side - o.gap < h * al) side = Math.floor(clamp(w - h * al - o.gap, o.sideTight, side));
  const landscapeBoard = Math.floor(Math.max(0, Math.min(h * al, w - side - o.gap)));
  const min = o.minBoard ?? 0;
  const portraitFits = portraitBoard >= min;
  // A tall board leaves the column wider than itself: the panel under it may use that width.
  const panel = ap === 1 ? portraitBoard : Math.floor(Math.min(w, Math.max(portraitBoard, 560)));
  const portrait = { mode: "portrait" as const, board: portraitBoard, boardHeight: tall(portraitBoard, ap), panel, compact: compact || tight, ...(tight ? { tight: true } : {}) };
  // Which way shows the bigger board: compare the areas (for a square board, the sides).
  const portraitArea = portraitBoard * tall(portraitBoard, ap);
  const landscapeArea = landscapeBoard * tall(landscapeBoard, al);
  const minSide = (board: number, a: number) => Math.min(board, tall(board, a));
  if (portraitFits && portraitArea >= landscapeArea * 0.92) return portrait;
  if (!portraitFits && minSide(landscapeBoard, al) < min && portraitArea >= landscapeArea) return portrait;
  return {
    mode: "landscape",
    board: landscapeBoard,
    boardHeight: Math.min(Math.floor(h), tall(landscapeBoard, al)),
    panel: Math.floor(Math.min(o.sideMax, w - landscapeBoard - o.gap)),
    // A phone on its side, or a narrow panel: it squeezes the same way.
    compact: h < 480 || Math.min(o.sideMax, w - landscapeBoard - o.gap) < 280,
  };
}
