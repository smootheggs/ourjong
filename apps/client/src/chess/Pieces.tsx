import type { CSSProperties } from "react";

/**
 * Ourjong's chess pieces: simple silhouettes drawn for the app (no borrowed set), ivory for
 * white and ink for black, each with a fine outline so it reads on both square colours. Drawn
 * on a 45 × 45 grid.
 */

export type PieceKind = "p" | "n" | "b" | "r" | "q" | "k";

const BASE = "M10.5 38.5 h24 a1.5 1.5 0 0 1 1.5 1.5 v1 h-27 v-1 a1.5 1.5 0 0 1 1.5 -1.5 z";

const SHAPES: Record<PieceKind, string[]> = {
  p: ["M22.5 8.5 a5 5 0 0 1 3.1 8.9 c3.2 1.9 4.6 4.8 4.6 8.1 h-3.2 c0.4 4.3 2.9 8 5 11.5 h-19 c2.1 -3.5 4.6 -7.2 5 -11.5 h-3.2 c0 -3.3 1.4 -6.2 4.6 -8.1 a5 5 0 0 1 3.1 -8.9 z", BASE],
  r: ["M12 8.5 h4.2 v3.6 h3.7 v-3.6 h5.2 v3.6 h3.7 v-3.6 h4.2 v7.5 l-3 2.5 v12.5 l2.5 5.5 h-20 l2.5 -5.5 v-12.5 l-3 -2.5 z", BASE],
  b: ["M22.5 5.5 a2.4 2.4 0 1 1 0 4.8 a2.4 2.4 0 1 1 0 -4.8 z", "M22.5 10.8 c5.2 3.6 8 8.6 8 13 c0 3.4 -1.8 5.6 -4.2 6.6 l2.7 6.1 h-13 l2.7 -6.1 c-2.4 -1 -4.2 -3.2 -4.2 -6.6 c0 -4.4 2.8 -9.4 8 -13 z", BASE],
  n: [
    "M14.5 37 c0.4 -5.4 3.6 -8.8 7.2 -11.4 c-2.9 0.4 -5.6 1.6 -7.6 3.5 l-3.6 -2.9 c0.6 -3.6 2.6 -7.1 5.4 -10.2 l1.1 -4.4 l2.6 2.4 c1.3 -0.4 2.7 -0.6 4.2 -0.4 l2.9 -3.6 l1.2 4.5 c4.6 2.4 7.4 7.8 7.7 13.9 c0.2 3.8 -0.4 6.8 -1.1 8.6 z",
    BASE,
  ],
  q: [
    "M9 13 l4.5 15 l3.2 -11.5 l2.6 12.2 l3.2 -14 l3.2 14 l2.6 -12.2 l3.2 11.5 l4.5 -15 l-1.2 22.5 l2.2 3.5 h-25.8 l2.2 -3.5 z",
    "M9 9.6 a2.2 2.2 0 1 1 0 4.4 a2.2 2.2 0 1 1 0 -4.4 z",
    "M16.4 6.8 a2.2 2.2 0 1 1 0 4.4 a2.2 2.2 0 1 1 0 -4.4 z",
    "M22.5 5.6 a2.2 2.2 0 1 1 0 4.4 a2.2 2.2 0 1 1 0 -4.4 z",
    "M28.6 6.8 a2.2 2.2 0 1 1 0 4.4 a2.2 2.2 0 1 1 0 -4.4 z",
    "M36 9.6 a2.2 2.2 0 1 1 0 4.4 a2.2 2.2 0 1 1 0 -4.4 z",
    BASE,
  ],
  k: [
    "M21 4.5 h3 v3 h3 v3 h-3 v4 h-3 v-4 h-3 v-3 h3 z",
    "M22.5 14 c3.6 0 5.2 2.4 5.2 4.8 c2.4 -2.4 7.8 -2.6 9.3 1.6 c1.5 4.6 -2.7 9.2 -6 11.4 l1.5 6.7 h-20 l1.5 -6.7 c-3.3 -2.2 -7.5 -6.8 -6 -11.4 c1.5 -4.2 6.9 -4 9.3 -1.6 c0 -2.4 1.6 -4.8 5.2 -4.8 z",
    BASE,
  ],
};

/** Small details drawn in the other colour: the bishop's slit, the knight's eye and mane line. */
const DETAILS: Partial<Record<PieceKind, string>> = {
  b: "M20 19.5 l5 4.5",
  n: "M23.6 17.2 a1 1 0 1 1 0.01 0 M20.2 14.6 c3.6 1.6 5 5 4.6 9.2",
  r: "M14.5 18.5 h16",
  k: "M13 31 c6 -2 13 -2 19 0",
  q: "M13.5 34 c6 -1.6 12 -1.6 18 0",
};

export function PieceIcon({ kind, white, size = "100%", style }: { kind: PieceKind; white: boolean; size?: number | string; style?: CSSProperties }) {
  const fill = white ? "#fbf7ea" : "#1f2430";
  const stroke = white ? "#2a2418" : "#e9e1c8";
  return (
    <svg viewBox="0 0 45 45" width={size} height={size} aria-hidden="true" style={{ display: "block", filter: "drop-shadow(0 2px 1.5px rgba(0,0,0,0.35))", ...style }}>
      {SHAPES[kind].map((d, i) => (
        <path key={i} d={d} fill={fill} stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
      ))}
      {DETAILS[kind] && <path d={DETAILS[kind]} fill="none" stroke={stroke} strokeWidth={1.4} strokeLinecap="round" />}
    </svg>
  );
}

export const PIECE_NAMES: Record<PieceKind, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
