import { useState } from "react";
import { BLACK, EMPTY, WHITE, pointName, starPoints } from "@ourjong/go";
import type { GoPosition } from "@ourjong/go";
import { GO_LETTERS, goBoardStyle } from "./boardStyles";
import { useSettings } from "../settings";

/**
 * The Go board (mockup "Go: counting the board"): a wooden board with its lines and star points,
 * shaded stones, a ring on the last move, a blue ring for the coach's move, and while counting,
 * small squares on every point showing who it counts for, with dead stones crossed out.
 *
 * Every point is a button (labelled "D4, empty" or "D4, black stone"), so the board works by tap,
 * keyboard and screen reader alike.
 */
export interface GoBoardProps {
  readonly pos: GoPosition;
  /** Tapping places a stone for the side to move (or toggles a group while counting). */
  readonly canPlay: boolean;
  readonly lastMove: number | null;
  readonly hint: number | null;
  /** Counting: who each point goes to, and which stones are dead. */
  readonly owner?: Uint8Array | null;
  readonly dead?: ReadonlySet<number>;
  readonly onPoint: (point: number) => void;
}

export function GoBoard({ pos, canPlay, lastMove, hint, owner = null, dead, onPoint }: GoBoardProps) {
  const size = pos.size;
  const { goBoard, goCoords } = useSettings();
  const look = goBoardStyle(goBoard);
  const LINE = look.line;
  const [hover, setHover] = useState<number | null>(null);
  const stars = starPoints(size);
  // Board coordinates: point (x, y) sits at (x + 1, y + 1); the wood shows MARGIN of a line
  // spacing past the outer lines (more when the letters and numbers are printed there).
  const MARGIN = goCoords ? 1.2 : 0.72;
  const span = size - 1 + 2 * MARGIN;
  const stoneR = 0.47;
  const counting = owner !== null;
  const labelOf = (p: number) => {
    const c = pos.board[p];
    const stone = c === BLACK ? "black stone" : c === WHITE ? "white stone" : "empty";
    const deadNote = dead?.has(p) ? ", marked dead" : "";
    const ownerNote = counting && c === EMPTY ? (owner![p] === BLACK ? ", Black's" : owner![p] === WHITE ? ", White's" : ", neutral") : "";
    return `${pointName(size, p)}, ${stone}${deadNote}${ownerNote}`;
  };

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "1",
        borderRadius: 14,
        background: look.surface,
        boxShadow: `0 6px 0 ${look.rim}, 0 22px 44px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,255,255,0.25)`,
        touchAction: "manipulation",
        userSelect: "none",
      }}
    >
      <svg viewBox={`${1 - MARGIN} ${1 - MARGIN} ${span} ${span}`} width="100%" height="100%" style={{ position: "absolute", inset: 0, display: "block" }} aria-hidden="true">
        <defs>
          <radialGradient id="go-black" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#5b5f68" />
            <stop offset="55%" stopColor="#24272d" />
            <stop offset="100%" stopColor="#0d0e11" />
          </radialGradient>
          <radialGradient id="go-white" cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#efeadb" />
            <stop offset="100%" stopColor="#cfc7b1" />
          </radialGradient>
        </defs>
        {Array.from({ length: size }, (_, i) => (
          <g key={i}>
            <line x1={1} y1={i + 1} x2={size} y2={i + 1} stroke={LINE} strokeWidth={i === 0 || i === size - 1 ? 0.05 : 0.03} />
            <line x1={i + 1} y1={1} x2={i + 1} y2={size} stroke={LINE} strokeWidth={i === 0 || i === size - 1 ? 0.05 : 0.03} />
          </g>
        ))}
        {goCoords &&
          Array.from({ length: size }, (_, i) => (
            <g key={`c${i}`} fill={LINE} fontFamily="system-ui, sans-serif" fontWeight={600} fontSize={0.42} textAnchor="middle" opacity={0.8}>
              <text x={i + 1} y={size + 0.78} dominantBaseline="middle">
                {GO_LETTERS[i]}
              </text>
              <text x={1 - 0.78} y={i + 1} dominantBaseline="middle">
                {size - i}
              </text>
            </g>
          ))}
        {stars.map((p) => (
          <circle key={`s${p}`} cx={(p % size) + 1} cy={Math.floor(p / size) + 1} r={size === 19 ? 0.13 : 0.11} fill={LINE} />
        ))}
        {Array.from(pos.board, (c, p) => {
          const x = (p % size) + 1;
          const y = Math.floor(p / size) + 1;
          if (c === EMPTY) {
            if (counting && owner![p] !== EMPTY) {
              return <rect key={p} x={x - 0.15} y={y - 0.15} width={0.3} height={0.3} rx={0.04} fill={owner![p] === BLACK ? "#15171b" : "#fbf7ea"} stroke={owner![p] === BLACK ? "none" : "#2a1e0c"} strokeWidth={0.03} />;
            }
            return null;
          }
          const isDead = dead?.has(p) ?? false;
          return (
            <g key={p} opacity={isDead ? 0.5 : 1}>
              <circle cx={x + 0.04} cy={y + 0.07} r={stoneR} fill="rgba(0,0,0,0.28)" />
              <circle cx={x} cy={y} r={stoneR} fill={c === BLACK ? "url(#go-black)" : "url(#go-white)"} />
              {isDead && (
                <g stroke="#d64545" strokeWidth={0.09} strokeLinecap="round">
                  <line x1={x - 0.2} y1={y - 0.2} x2={x + 0.2} y2={y + 0.2} />
                  <line x1={x + 0.2} y1={y - 0.2} x2={x - 0.2} y2={y + 0.2} />
                </g>
              )}
              {isDead && counting && owner![p] !== EMPTY && (
                <rect x={x - 0.12} y={y - 0.12} width={0.24} height={0.24} rx={0.03} fill={owner![p] === BLACK ? "#15171b" : "#fbf7ea"} opacity={0.9} />
              )}
            </g>
          );
        })}
        {lastMove !== null && lastMove >= 0 && pos.board[lastMove] !== EMPTY && (
          <circle cx={(lastMove % size) + 1} cy={Math.floor(lastMove / size) + 1} r={0.2} fill="none" stroke={pos.board[lastMove] === BLACK ? "#fbf7ea" : "#15171b"} strokeWidth={0.07} />
        )}
        {hint !== null && hint >= 0 && (
          <circle cx={(hint % size) + 1} cy={Math.floor(hint / size) + 1} r={0.46} fill="rgba(80,160,230,0.25)" stroke="#4aa3e8" strokeWidth={0.07} />
        )}
        {canPlay && !counting && hover !== null && pos.board[hover] === EMPTY && (
          <circle cx={(hover % size) + 1} cy={Math.floor(hover / size) + 1} r={stoneR} fill={pos.turn === BLACK ? "#15171b" : "#fbf7ea"} opacity={0.4} />
        )}
      </svg>
      <div
        role="group"
        aria-label={`Go board, ${size} by ${size}`}
        style={{ position: "absolute", inset: `${(((MARGIN - 0.5) / span) * 100).toFixed(3)}%`, display: "grid", gridTemplateColumns: `repeat(${size}, 1fr)`, gridTemplateRows: `repeat(${size}, 1fr)` }}
        onPointerLeave={() => setHover(null)}
      >
        {Array.from(pos.board, (_, p) => (
          <button
            key={p}
            type="button"
            aria-label={labelOf(p)}
            disabled={!canPlay}
            onClick={() => onPoint(p)}
            onPointerEnter={(e) => e.pointerType === "mouse" && setHover(p)}
            style={{ background: "transparent", border: 0, padding: 0, margin: 0, cursor: canPlay ? "pointer" : "default", WebkitTapHighlightColor: "transparent" }}
          />
        ))}
      </div>
    </div>
  );
}

/** A stone for the player bars and the counting card. */
export function StoneIcon({ colour, size = 34 }: { colour: typeof BLACK | typeof WHITE; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: "none",
        borderRadius: "50%",
        background: colour === BLACK ? "radial-gradient(circle at 35% 30%, #5b5f68, #24272d 55%, #0d0e11)" : "radial-gradient(circle at 35% 30%, #fff, #efeadb 65%, #cfc7b1)",
        boxShadow: "0 3px 6px rgba(0,0,0,0.4)",
        display: "inline-block",
      }}
    />
  );
}
