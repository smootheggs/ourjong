import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { chinese as cc } from "@ourjong/boardgames";
import type { StarBoardId } from "../settings";

/**
 * The Chinese Checkers star, drawn as one SVG. The star turns so the viewer's point is at the
 * bottom. Holes are buttons for assistive tech; marbles hop along the last move's path.
 */

const S = 10; // hole spacing, in SVG units
const H = (S * Math.sqrt(3)) / 2;
export const holeXY = (i: number): [number, number] => [cc.HOLES[i]!.x2 * (S / 2), (cc.HOLES[i]!.row - 8) * H];

/** Each point's marble colour (by the point, so every device shows a player in the same colour). */
export const CAMP_COLOURS: readonly { name: string; light: string; mid: string; dark: string }[] = [
  { name: "Sapphire", light: "#d4e6ff", mid: "#3a7fdc", dark: "#123a78" },
  { name: "Amber", light: "#fff0c2", mid: "#e0a326", dark: "#7a4e06" },
  { name: "Pearl", light: "#ffffff", mid: "#d9d3c4", dark: "#7d7462" },
  { name: "Ruby", light: "#ffc2b8", mid: "#e2453c", dark: "#7d1410" },
  { name: "Amethyst", light: "#ead9ff", mid: "#8e5cd6", dark: "#3d1f6e" },
  { name: "Jade", light: "#c8f5dc", mid: "#2f9e66", dark: "#0f4a2c" },
];

export interface StarBoardStyle {
  readonly id: StarBoardId;
  readonly label: string;
  readonly disc: [string, string];
  readonly rim: string;
  readonly hole: string;
  readonly holeEdge: string;
  /** How strongly each point is tinted with its player's colour. */
  readonly tint: number;
  /** Lines between neighbouring holes, like an old printed tin board. */
  readonly lines?: string;
  readonly ink: string;
}

export const STAR_BOARDS: readonly StarBoardStyle[] = [
  { id: "lacquer", label: "Lacquer", disc: ["#2c3a52", "#151d2c"], rim: "#c9a35a", hole: "#0b111c", holeEdge: "rgba(255,255,255,0.10)", tint: 0.2, ink: "#f4efe0" },
  { id: "maple", label: "Maple", disc: ["#ecd09c", "#c99a5b"], rim: "#7d4f20", hole: "#6b4318", holeEdge: "rgba(255,240,210,0.45)", tint: 0.3, ink: "#3b2410" },
  { id: "jade", label: "Jade stone", disc: ["#3f8f6d", "#1b5541"], rim: "#d8b25a", hole: "#0f3328", holeEdge: "rgba(255,255,255,0.14)", tint: 0.22, ink: "#f4efe0" },
  { id: "tin", label: "Old tin", disc: ["#f4efe2", "#d6cdb8"], rim: "#8f98a3", hole: "#2f2f2f", holeEdge: "rgba(0,0,0,0.2)", tint: 0.5, lines: "#9c9584", ink: "#2b2a26" },
];
export const starBoardStyle = (id: StarBoardId): StarBoardStyle => STAR_BOARDS.find((b) => b.id === id) ?? STAR_BOARDS[0]!;

/** The triangle of a point, a little larger than its holes. */
function campPolygon(camp: number): string {
  const holes = cc.CAMP_HOLES[camp]!.map(holeXY);
  const cx = holes.reduce((a, p) => a + p[0], 0) / holes.length;
  const cy = holes.reduce((a, p) => a + p[1], 0) / holes.length;
  // The three corners: the holes furthest from the triangle's centre.
  const far = [...holes].sort((a, b) => Math.hypot(b[0] - cx, b[1] - cy) - Math.hypot(a[0] - cx, a[1] - cy)).slice(0, 3);
  return far
    .map(([x, y]) => {
      const d = Math.hypot(x - cx, y - cy) || 1;
      return `${(x + ((x - cx) / d) * 6.5).toFixed(1)},${(y + ((y - cy) / d) * 6.5).toFixed(1)}`;
    })
    .join(" ");
}
const CAMP_POLYS = [0, 1, 2, 3, 4, 5].map(campPolygon);
const LINES = (() => {
  const out: string[] = [];
  cc.NEIGHBOURS.forEach((ns, i) =>
    ns.forEach((n) => {
      if (n > i) {
        const [x1, y1] = holeXY(i);
        const [x2, y2] = holeXY(n);
        out.push(`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`);
      }
    }),
  );
  return out.join("");
})();

function Defs() {
  return (
    <defs>
      {CAMP_COLOURS.map((c, i) => (
        <radialGradient key={i} id={`cc-m${i}`} cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor={c.light} />
          <stop offset="0.45" stopColor={c.mid} />
          <stop offset="1" stopColor={c.dark} />
        </radialGradient>
      ))}
    </defs>
  );
}

export function Marble({ camp, x, y, r = 4.3, style }: { camp: number; x: number; y: number; r?: number; style?: CSSProperties }) {
  return (
    <g style={style}>
      <circle cx={x} cy={y + 0.7} r={r} fill="rgba(0,0,0,0.35)" />
      <circle cx={x} cy={y} r={r} fill={`url(#cc-m${camp})`} />
    </g>
  );
}

export function StarBoard({
  game,
  look,
  bottomCamp,
  selected,
  targets,
  hint,
  canPlay,
  onHole,
  size,
}: {
  game: cc.CCGame;
  look: StarBoardStyle;
  /** The point shown at the bottom (the viewer's). */
  bottomCamp: number;
  selected: number | null;
  /** Holes the selected marble can reach. */
  targets: readonly number[];
  /** A coach's move to show. */
  hint: readonly number[] | null;
  canPlay: boolean;
  onHole: (hole: number) => void;
  size: number;
}) {
  const turn = ((3 - bottomCamp) * 60 + 360) % 360;
  // The last move hops along its path, one hole at a time (all at once with reduced motion).
  const [step, setStep] = useState<number | null>(null);
  const path = game.last;
  useEffect(() => {
    if (!path || path.length < 2) return undefined;
    const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) return undefined;
    setStep(0);
    let k = 0;
    const id = setInterval(() => {
      k++;
      if (k >= path.length - 1) {
        clearInterval(id);
        setStep(null);
      } else setStep(k);
    }, 150);
    return () => clearInterval(id);
  }, [game.moves, path]);
  const moving = step !== null && path ? { at: path[step]!, end: path[path.length - 1]! } : null;
  const ownerOfCamp = (camp: number) => {
    const home = game.players.find((p) => p.camp === camp);
    if (home) return camp;
    const visitor = game.players.find((p) => cc.opposite(p.camp) === camp);
    return visitor ? visitor.camp : null;
  };
  const targetSet = new Set(targets);
  const label = (i: number) => {
    const who = game.board[i]!;
    const h = cc.HOLES[i]!;
    const where = `row ${h.row + 1}, hole ${(h.x2 + 12) / 2 + 1}`;
    return who >= 0 ? `${CAMP_COLOURS[game.players[who]!.camp]!.name} marble, ${where}` : `Empty hole, ${where}`;
  };
  return (
    <svg viewBox="-82 -82 164 164" width={size} height={size} role="group" aria-label="The star board" style={{ display: "block", touchAction: "manipulation" }}>
      <Defs />
      <radialGradient id={`cc-disc-${look.id}`} cx="50%" cy="40%" r="65%">
        <stop offset="0" stopColor={look.disc[0]} />
        <stop offset="1" stopColor={look.disc[1]} />
      </radialGradient>
      <circle cx={0} cy={1.6} r={80} fill="rgba(0,0,0,0.35)" />
      <circle cx={0} cy={0} r={80} fill={`url(#cc-disc-${look.id})`} stroke={look.rim} strokeWidth={1.4} />
      <circle cx={0} cy={0} r={77.6} fill="none" stroke={look.rim} strokeOpacity={0.45} strokeWidth={0.5} />
      <g transform={`rotate(${turn})`}>
        {CAMP_POLYS.map((pts, c) => {
          const owner = ownerOfCamp(c);
          const colour = owner === null ? look.ink : CAMP_COLOURS[owner]!.mid;
          return <polygon key={c} points={pts} fill={colour} fillOpacity={owner === null ? 0.05 : look.tint} stroke={colour} strokeOpacity={0.5} strokeWidth={0.6} strokeLinejoin="round" />;
        })}
        {look.lines && <path d={LINES} stroke={look.lines} strokeWidth={0.5} fill="none" />}
        {game.last && !moving && (
          <polyline points={game.last.map((i) => holeXY(i).join(",")).join(" ")} fill="none" stroke="#ffd978" strokeOpacity={0.75} strokeWidth={1.1} strokeDasharray="1.6 1.6" strokeLinecap="round" />
        )}
        {hint && <polyline points={hint.map((i) => holeXY(i).join(",")).join(" ")} fill="none" stroke="#a9d4f2" strokeWidth={1.4} strokeDasharray="2 1.6" strokeLinecap="round" />}
        {cc.HOLES.map((_, i) => {
          const [x, y] = holeXY(i);
          const who = game.board[i]!;
          const hidden = moving && i === moving.end;
          const lit = targetSet.has(i);
          const isSel = selected === i;
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={2.9} fill={look.hole} stroke={look.holeEdge} strokeWidth={0.4} />
              {who >= 0 && !hidden && <Marble camp={game.players[who]!.camp} x={x} y={y} />}
              {lit && <circle cx={x} cy={y} r={3.4} fill="rgba(255,217,120,0.22)" stroke="#ffd978" strokeWidth={0.9} />}
              {isSel && <circle cx={x} cy={y} r={5.6} fill="none" stroke="#ffd978" strokeWidth={1} />}
              {hint && i === hint[0] && <circle cx={x} cy={y} r={5.6} fill="none" stroke="#a9d4f2" strokeWidth={1} />}
              <circle
                cx={x}
                cy={y}
                r={4.9}
                fill="transparent"
                role="button"
                tabIndex={canPlay && (lit || who >= 0) ? 0 : -1}
                aria-label={label(i)}
                aria-pressed={isSel || undefined}
                style={{ cursor: canPlay ? "pointer" : "default", outline: "none" }}
                onClick={() => canPlay && onHole(i)}
                onKeyDown={(e) => {
                  if (canPlay && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onHole(i);
                  }
                }}
              />
            </g>
          );
        })}
        {moving &&
          (() => {
            const [x, y] = holeXY(moving.at);
            const who = game.board[moving.end]!;
            return who >= 0 ? <Marble camp={game.players[who]!.camp} x={x} y={y} r={4.7} /> : null;
          })()}
      </g>
    </svg>
  );
}
