import type { Suit } from "@ourjong/cards";

/**
 * The four suit marks, drawn in a 100 × 100 box so every size comes out crisp (fonts draw ♣ and ♠
 * differently on every phone). Classic proportions: a full heart, a tall diamond with slightly
 * curved sides, a spade with a flared foot, a three-leaf club.
 */
export const INK_RED = "#b8202b";
export const INK_BLACK = "#16161a";

export const suitInk = (suit: Suit): string => (suit === "hearts" || suit === "diamonds" ? INK_RED : INK_BLACK);

const HEART = "M50 94 C 30 76 0 56 0 30 C 0 13 12 2 27 2 C 38 2 46 9 50 19 C 54 9 62 2 73 2 C 88 2 100 13 100 30 C 100 56 70 76 50 94 Z";
const DIAMOND = "M50 0 Q 68 28 86 50 Q 68 72 50 100 Q 32 72 14 50 Q 32 28 50 0 Z";
/** The spade's outline, also traced inside the ace of spades. */
export const SPADE_OUTLINE =
  "M50 2 C 44 20 0 40 0 64 C 0 79 12 88 26 88 C 35 88 42 84 46 77 C 45 88 39 95 28 100 L 72 100 C 61 95 55 88 54 77 C 58 84 65 88 74 88 C 88 88 100 79 100 64 C 100 40 56 20 50 2 Z";
const CLUB_STEM = "M45 58 C 45 80 39 92 28 100 L 72 100 C 61 92 55 80 55 58 Z";

/** One suit mark at (x, y) — its centre — `size` units wide, optionally turned upside down. */
export function SuitMark({ suit, x, y, size, flip = false, fill }: { suit: Suit; x: number; y: number; size: number; flip?: boolean; fill?: string }) {
  const s = size / 100;
  const color = fill ?? suitInk(suit);
  const turn = flip ? ` rotate(180 50 50)` : "";
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${s})${turn}`} style={{ fill: color }}>
      {suit === "hearts" && <path d={HEART} />}
      {suit === "diamonds" && <path d={DIAMOND} />}
      {suit === "spades" && <path d={SPADE_OUTLINE} />}
      {suit === "clubs" && (
        <>
          <circle cx={50} cy={25} r={23} />
          <circle cx={25} cy={58} r={23} />
          <circle cx={75} cy={58} r={23} />
          <circle cx={50} cy={52} r={12} />
          <path d={CLUB_STEM} />
        </>
      )}
    </g>
  );
}
