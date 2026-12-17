import type { CSSProperties } from "react";

/**
 * Domino tiles, drawn. Western tiles are ivory with a bar across the middle; the double-twelve set
 * has a colour for each number, as real train sets do. Chinese tiles are longer, without the bar,
 * with the ones and fours in red.
 */
export type TileLook = "western" | "train" | "chinese";

/** Pip positions on a 3-wide, 4-high grid (x 0..2, y 0..3), centred in a square half. */
function pipSpots(n: number): [number, number][] {
  const c = (x: number, y: number): [number, number] => [x, y];
  // Up to nine: a 3×3 grid in rows 0.5, 1.5, 2.5.
  const g = (x: number, y: number) => c(x, 0.5 + y);
  switch (n) {
    case 0:
      return [];
    case 1:
      return [g(1, 1)];
    case 2:
      return [g(0, 0), g(2, 2)];
    case 3:
      return [g(0, 0), g(1, 1), g(2, 2)];
    case 4:
      return [g(0, 0), g(2, 0), g(0, 2), g(2, 2)];
    case 5:
      return [g(0, 0), g(2, 0), g(1, 1), g(0, 2), g(2, 2)];
    case 6:
      return [g(0, 0), g(0, 1), g(0, 2), g(2, 0), g(2, 1), g(2, 2)];
    case 7:
      return [g(0, 0), g(0, 1), g(0, 2), g(2, 0), g(2, 1), g(2, 2), g(1, 1)];
    case 8:
      return [g(0, 0), g(0, 1), g(0, 2), g(2, 0), g(2, 1), g(2, 2), g(1, 0), g(1, 2)];
    case 9:
      return [0, 1, 2].flatMap((y) => [g(0, y), g(1, y), g(2, y)]);
    case 10:
      return [0, 1, 2, 3].flatMap((y) => [c(0, y), c(2, y)]).concat([c(1, 1), c(1, 2)]);
    case 11:
      return [0, 1, 2, 3].flatMap((y) => [c(0, y), c(2, y)]).concat([c(1, 0.5), c(1, 1.5), c(1, 2.5)]);
    default:
      return [0, 1, 2, 3].flatMap((y) => [c(0, y), c(1, y), c(2, y)]);
  }
}

/** Train-set colours, one per number, dark enough to read on ivory. */
const TRAIN_COLORS = ["#000", "#2a8fc9", "#2e8b3c", "#c8322a", "#7a4a22", "#1f3f9a", "#c7951a", "#7d3aa0", "#14613f", "#1d1d1d", "#d2691e", "#6b6b6b", "#c0407e"];

function pipColor(n: number, look: TileLook): string {
  if (look === "train") return TRAIN_COLORS[n] ?? "#1d1d1d";
  if (look === "chinese") return n === 1 || n === 4 ? "#c22a2a" : "#1d1a17";
  return "#1d1a17";
}

/** One half of a tile, drawn into a unit box (0..1 wide, 0..1 high). */
function Half({ n, look, x, y, w, h }: { n: number; look: TileLook; x: number; y: number; w: number; h: number }) {
  const spots = pipSpots(n);
  const tall = n >= 10;
  const pad = tall ? 0.16 : 0.2;
  // Three columns across; three rows (or four for 10–12) down, edge to edge inside the padding.
  const cellW = (w * (1 - 2 * pad)) / 2;
  const cellH = (h * (1 - 2 * pad)) / (tall ? 3 : 2);
  const r = Math.min(w, h) * (n >= 10 ? 0.075 : n >= 7 ? 0.085 : look === "chinese" ? 0.11 : 0.1) * (look === "chinese" && n === 1 ? 1.6 : 1);
  const color = pipColor(n, look);
  return (
    <g>
      {spots.map(([px, py], i) => (
        <circle key={i} cx={x + w * pad + px * cellW} cy={tall ? y + h * pad + py * cellH : y + h * pad + (py - 0.5) * cellH} r={r} fill={color} />
      ))}
    </g>
  );
}

/**
 * A domino. `size` is the short side in pixels; `vertical` stands it on end (first number on top).
 * Face-down tiles show the back. `glow` lights the edge (playable or chosen).
 */
export function DominoTile({
  a,
  b,
  size,
  vertical = false,
  look = "western",
  down = false,
  glow,
  dim,
  style,
}: {
  a: number;
  b: number;
  size: number;
  vertical?: boolean;
  look?: TileLook;
  down?: boolean;
  glow?: "gold" | "soft";
  dim?: boolean;
  style?: CSSProperties;
}) {
  const ratio = look === "chinese" ? 2.4 : 2;
  const W = vertical ? 1 : ratio;
  const H = vertical ? ratio : 1;
  const edge = glow === "gold" ? "#e0a326" : glow === "soft" ? "rgba(242,177,52,0.75)" : "#a8987a";
  const halfLen = ratio / 2;
  return (
    <svg
      viewBox={`-0.04 -0.04 ${W + 0.08} ${H + 0.12}`}
      width={size * (W + 0.08)}
      height={size * (H + 0.12)}
      aria-hidden="true"
      style={{ display: "block", opacity: dim ? 0.42 : 1, flex: "none", ...style }}
    >
      <rect x={0} y={0.06} width={W} height={H} rx={0.13} fill="rgba(0,0,0,0.38)" />
      {down ? (
        <>
          <rect x={0} y={0} width={W} height={H} rx={0.13} fill="#3b2418" stroke={edge} strokeWidth={glow ? 0.07 : 0.03} />
          <rect x={0.12} y={0.12} width={W - 0.24} height={H - 0.24} rx={0.08} fill="none" stroke="rgba(224,163,38,0.55)" strokeWidth={0.03} />
        </>
      ) : (
        <>
          <rect x={0} y={0} width={W} height={H} rx={0.13} fill="#fbf6ea" stroke={edge} strokeWidth={glow ? 0.07 : 0.03} />
          {look !== "chinese" &&
            (vertical ? (
              <line x1={0.12} x2={W - 0.12} y1={H / 2} y2={H / 2} stroke="#9c8b6c" strokeWidth={0.035} />
            ) : (
              <line y1={0.12} y2={H - 0.12} x1={W / 2} x2={W / 2} stroke="#9c8b6c" strokeWidth={0.035} />
            ))}
          {look !== "chinese" && <circle cx={W / 2} cy={H / 2} r={0.045} fill="#b8a27a" />}
          {vertical ? (
            <>
              <Half n={a} look={look} x={0} y={0} w={1} h={halfLen} />
              <Half n={b} look={look} x={0} y={halfLen} w={1} h={halfLen} />
            </>
          ) : (
            <>
              <Half n={a} look={look} x={0} y={0} w={halfLen} h={1} />
              <Half n={b} look={look} x={halfLen} y={0} w={halfLen} h={1} />
            </>
          )}
        </>
      )}
    </svg>
  );
}

/** A tile for a seat chip or a menu: a small upright double-six. */
export function DominoSeatIcon() {
  return <DominoTile a={6} b={6} size={14} vertical />;
}
