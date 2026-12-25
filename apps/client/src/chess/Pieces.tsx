import type { CSSProperties } from "react";
import { useSettings } from "../settings";
import type { ChessPiecesId } from "../settings";

/**
 * SlothLynx's chess pieces, all drawn for the app (no borrowed set), on a 45 × 45 grid. Four sets:
 * Classic (ivory and ink silhouettes), Boxwood (the same shapes in boxwood and rosewood), Modern
 * (plain geometric shapes) and Tokens (flat discs with the piece's letter, easiest to read small).
 *
 * Each piece's parts are drawn twice: first all of them with a wide outline, then all of them
 * filled on top, so the outline runs round the whole piece once and never crosses its inside
 * (the queen's balls and points join cleanly).
 */

export type PieceKind = "p" | "n" | "b" | "r" | "q" | "k";

const BASE = "M10.5 38.5 h24 a1.5 1.5 0 0 1 1.5 1.5 v1 h-27 v-1 a1.5 1.5 0 0 1 1.5 -1.5 z";
const ball = (x: number, y: number, r = 2.4) => `M${x - r} ${y} a${r} ${r} 0 1 1 ${2 * r} 0 a${r} ${r} 0 1 1 ${-2 * r} 0 z`;

const CLASSIC: Record<PieceKind, string[]> = {
  p: ["M22.5 8.5 a5 5 0 0 1 3.1 8.9 c3.2 1.9 4.6 4.8 4.6 8.1 h-3.2 c0.4 4.3 2.9 8 5 11.5 h-19 c2.1 -3.5 4.6 -7.2 5 -11.5 h-3.2 c0 -3.3 1.4 -6.2 4.6 -8.1 a5 5 0 0 1 3.1 -8.9 z", BASE],
  r: ["M12 8.5 h4.2 v3.6 h3.7 v-3.6 h5.2 v3.6 h3.7 v-3.6 h4.2 v7.5 l-3 2.5 v12.5 l2.5 5.5 h-20 l2.5 -5.5 v-12.5 l-3 -2.5 z", BASE],
  b: [ball(22.5, 7.9), "M22.5 10.8 c5.2 3.6 8 8.6 8 13 c0 3.4 -1.8 5.6 -4.2 6.6 l2.7 6.1 h-13 l2.7 -6.1 c-2.4 -1 -4.2 -3.2 -4.2 -6.6 c0 -4.4 2.8 -9.4 8 -13 z", BASE],
  n: [
    "M14.5 37 c0.4 -5.4 3.6 -8.8 7.2 -11.4 c-2.9 0.4 -5.6 1.6 -7.6 3.5 l-3.6 -2.9 c0.6 -3.6 2.6 -7.1 5.4 -10.2 l1.1 -4.4 l2.6 2.4 c1.3 -0.4 2.7 -0.6 4.2 -0.4 l2.9 -3.6 l1.2 4.5 c4.6 2.4 7.4 7.8 7.7 13.9 c0.2 3.8 -0.4 6.8 -1.1 8.6 z",
    BASE,
  ],
  // The crown's five points each end in a ball, and the body flares to the base.
  q: [
    "M9 12.6 L13.8 23.4 L15.8 10.8 L19.5 22.2 L22.5 9.2 L25.5 22.2 L29.2 10.8 L31.2 23.4 L36 12.6 L33.6 34.8 L36 38.5 H9 L11.4 34.8 Z",
    ball(9, 11.2),
    ball(15.8, 9.2),
    ball(22.5, 7.4),
    ball(29.2, 9.2),
    ball(36, 11.2),
    BASE,
  ],
  k: [
    "M21 4.5 h3 v3 h3 v3 h-3 v4 h-3 v-4 h-3 v-3 h3 z",
    "M22.5 14 c3.6 0 5.2 2.4 5.2 4.8 c2.4 -2.4 7.8 -2.6 9.3 1.6 c1.5 4.6 -2.7 9.2 -6 11.4 l1.5 6.7 h-20 l1.5 -6.7 c-3.3 -2.2 -7.5 -6.8 -6 -11.4 c1.5 -4.2 6.9 -4 9.3 -1.6 c0 -2.4 1.6 -4.8 5.2 -4.8 z",
    BASE,
  ],
};

/** Small details drawn in the outline colour: the bishop's slit, the knight's eye, bands. */
const CLASSIC_DETAILS: Partial<Record<PieceKind, string>> = {
  b: "M20 19.5 l5 4.5",
  n: "M23.6 17.2 a1 1 0 1 1 0.01 0 M20.2 14.6 c3.6 1.6 5 5 4.6 9.2",
  r: "M14.5 18.5 h16",
  k: "M13 31 c6 -2 13 -2 19 0",
  q: "M12.6 32.6 c6.6 -1.8 13.2 -1.8 19.8 0",
};

const MODERN: Record<PieceKind, string[]> = {
  p: [ball(22.5, 15, 5), "M17.5 37 l3 -15 h4 l3 15 z", BASE],
  r: ["M13 9 h5 v3.5 h2.2 v-3.5 h4.6 v3.5 h2.2 v-3.5 h5 v8.5 h-3 v14 l3 6 h-19 l3 -6 v-14 h-3 z", BASE],
  b: ["M22.5 7 l8.5 12 l-8.5 12 l-8.5 -12 z", "M19 30 h7 l3 7 h-13 z", BASE],
  n: ["M14.5 37 l2.4 -10.5 l-5 -2.2 l5.6 -12.3 l6.5 -4.5 l2.8 3 l5.2 1.5 l2.4 8.5 l-3.4 2.4 l-3.2 -2.1 l-1.8 3 l3.5 13.2 z", BASE],
  q: [ball(22.5, 9.5, 3.6), "M11.5 15 l11 6.5 l11 -6.5 l-3.2 18.5 l2.2 3.5 h-20 l2.2 -3.5 z", BASE],
  k: ["M20.5 4 h4 v4 h4 v4 h-4 v3.5 h-4 v-3.5 h-4 v-4 h4 z", "M13.5 17 h18 l-2.4 16 l2.4 4 h-18 l2.4 -4 z", BASE],
};
const MODERN_DETAILS: Partial<Record<PieceKind, string>> = { n: "M23 15.5 a1 1 0 1 1 0.01 0" };

const LETTER: Record<PieceKind, string> = { p: "P", n: "N", b: "B", r: "R", q: "Q", k: "K" };

/** Each set's colours: the white side's fill and outline, and the black side's. */
const COLOURS: Record<ChessPiecesId, { white: [string, string]; black: [string, string] }> = {
  classic: { white: ["#fbf7ea", "#2a2418"], black: ["#1f2430", "#e9e1c8"] },
  boxwood: { white: ["#f0d39c", "#5b3a17"], black: ["#6a2c1a", "#f3dcb4"] },
  modern: { white: ["#f6f3ec", "#20242c"], black: ["#2b3240", "#f0ebe0"] },
  tokens: { white: ["#fbf7ea", "#2a2418"], black: ["#1f2430", "#e9e1c8"] },
};

export const CHESS_PIECE_SETS: readonly { id: ChessPiecesId; label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "boxwood", label: "Boxwood" },
  { id: "modern", label: "Modern" },
  { id: "tokens", label: "Tokens" },
];

export function PieceIcon({
  kind,
  white,
  size = "100%",
  style,
  set,
}: {
  kind: PieceKind;
  white: boolean;
  size?: number | string;
  style?: CSSProperties;
  /** A set other than the player's choice (the options card's previews). */
  set?: ChessPiecesId;
}) {
  const chosen = useSettings().chessPieces;
  const id = set ?? chosen;
  const [fill, stroke] = COLOURS[id][white ? "white" : "black"];
  const svgStyle: CSSProperties = { display: "block", filter: "drop-shadow(0 2px 1.5px rgba(0,0,0,0.35))", ...style };
  if (id === "tokens") {
    return (
      <svg viewBox="0 0 45 45" width={size} height={size} aria-hidden="true" style={svgStyle}>
        <circle cx="22.5" cy="22.5" r="18" fill={fill} stroke={stroke} strokeWidth={2} />
        <circle cx="22.5" cy="22.5" r="14.5" fill="none" stroke={stroke} strokeOpacity={0.35} strokeWidth={1.2} />
        <text x="22.5" y="29.4" textAnchor="middle" fontSize="20" fontWeight="700" fontFamily="Georgia, 'Noto Serif', serif" fill={stroke}>
          {LETTER[kind]}
        </text>
      </svg>
    );
  }
  const parts = (id === "modern" ? MODERN : CLASSIC)[kind];
  const detail = (id === "modern" ? MODERN_DETAILS : CLASSIC_DETAILS)[kind];
  return (
    <svg viewBox="0 0 45 45" width={size} height={size} aria-hidden="true" style={svgStyle}>
      {parts.map((d, i) => (
        <path key={`o${i}`} d={d} fill={stroke} stroke={stroke} strokeWidth={3} strokeLinejoin="round" />
      ))}
      {parts.map((d, i) => (
        <path key={`f${i}`} d={d} fill={fill} />
      ))}
      {id === "boxwood" && parts.map((d, i) => <path key={`g${i}`} d={d} fill="url(#oj-grain)" opacity={0.18} />)}
      {id === "boxwood" && (
        <defs>
          <linearGradient id="oj-grain" x1="0" y1="0" x2="1" y2="0.25">
            <stop offset="0" stopColor="#000" />
            <stop offset="0.25" stopColor="#fff" />
            <stop offset="0.5" stopColor="#000" />
            <stop offset="0.75" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
        </defs>
      )}
      {detail && <path d={detail} fill="none" stroke={stroke} strokeWidth={1.4} strokeLinecap="round" />}
    </svg>
  );
}

export const PIECE_NAMES: Record<PieceKind, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
