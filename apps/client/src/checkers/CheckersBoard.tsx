import { useEffect, useState } from "react";
import { checkers as ck } from "@ourjong/boardgames";
import { useSettings } from "../settings";
import type { BoardProps } from "../ui/duel/DuelApp";

/**
 * The checkers board: buff and green squares as on a tournament board, black and red men, kings
 * stacked two high with a crown. Tap a piece, then where it lands; a multiple jump is tapped one
 * landing at a time (or straight to its last square when only one way leads there).
 */
export function CheckersPiece({ black, king, r = 3.9 }: { black: boolean; king: boolean; r?: number }) {
  const face = black ? "#232226" : "#b3302a";
  const rim = black ? "#0b0b0c" : "#6e1712";
  const disc = (dy: number) => (
    <g transform={`translate(0 ${dy})`}>
      <circle r={r} cy={0.4} fill="rgba(0,0,0,0.35)" />
      <circle r={r} fill={face} stroke={rim} strokeWidth={0.3} />
      <circle r={r * 0.72} fill="none" stroke={black ? "rgba(255,255,255,0.14)" : "rgba(255,220,200,0.35)"} strokeWidth={0.35} />
    </g>
  );
  return (
    <g>
      {king && disc(0.9)}
      {disc(king ? -0.5 : 0)}
      {king && (
        <path
          d={`M${-r * 0.45} ${-0.2} l${r * 0.15} ${-r * 0.42} l${r * 0.3} ${r * 0.24} l${r * 0.3} ${-r * 0.24} l${r * 0.3} ${r * 0.24} l${r * 0.15} ${-r * 0.24} l${-r * 0.15} ${r * 0.66} z`}
          fill="#e7b43a"
        />
      )}
    </g>
  );
}

export function CheckersBoard({ pos, flipped, canMove, lastMove, hint, onMove, width, height }: BoardProps<ck.CheckersPosition, ck.CheckersMove>) {
  const { chessDots, chessCoords } = useSettings();
  const [from, setFrom] = useState<number | null>(null);
  const [steps, setSteps] = useState<number[]>([]);
  useEffect(() => {
    setFrom(null);
    setSteps([]);
  }, [pos]);
  const size = Math.floor(Math.min(width, height));
  const legal = canMove ? ck.legalMoves(pos) : [];
  // Black (moving first, from the top rows) sits at the bottom unless the board is turned.
  const xy = (i: number) => {
    const r = ck.rowOf(i);
    const c = ck.colOf(i);
    return flipped ? [c * 10 + 5, r * 10 + 5] : [(7 - c) * 10 + 5, (7 - r) * 10 + 5];
  };
  const candidates = from === null ? [] : legal.filter((m) => m.from === from && steps.every((s, k) => m.path[k] === s));
  const nextLandings = [...new Set(candidates.map((m) => m.path[steps.length]).filter((x): x is number => x !== undefined))];
  // Also allow a tap straight on the final square when only one path leads there.
  const finals = candidates.filter((m) => m.path.length > steps.length + 1).map((m) => m.path[m.path.length - 1]!);
  const tap = (i: number) => {
    if (!canMove) return;
    const mine = (pos.turn === "b" ? pos.board[i]! > 0 : pos.board[i]! < 0) && legal.some((m) => m.from === i);
    if (from !== null) {
      const viaFinal = candidates.filter((m) => m.path[m.path.length - 1] === i);
      if (nextLandings.includes(i) || viaFinal.length === 1) {
        const path = nextLandings.includes(i) ? [...steps, i] : viaFinal[0]!.path.slice();
        const left = candidates.filter((m) => path.every((s, k) => m.path[k] === s));
        const done = left.find((m) => m.path.length === path.length);
        if (done && left.length === 1) {
          onMove(done);
          return;
        }
        setSteps(path);
        return;
      }
    }
    setFrom(mine && from !== i ? i : null);
    setSteps([]);
  };
  const last = lastMove ? [lastMove.from, ...lastMove.path] : [];
  const hinted = hint ? [hint.from, ...hint.path] : [];
  return (
    <svg
      viewBox="-2 -2 84 84"
      width={size}
      height={size}
      role="group"
      aria-label="Checkers board"
      style={{ display: "block", touchAction: "manipulation", userSelect: "none", borderRadius: 8, boxShadow: "0 12px 36px rgba(0,0,0,0.45)" }}
    >
      <rect x={-2} y={-2} width={84} height={84} rx={2} fill="#4a2e1a" />
      {Array.from({ length: 64 }, (_, k) => {
        const r = Math.floor(k / 8);
        const c = k % 8;
        return <rect key={k} x={c * 10} y={r * 10} width={10} height={10} fill={(r + c) % 2 === 0 ? "#ecd9b0" : "#2f6b4c"} />;
      })}
      {Array.from({ length: 32 }, (_, i) => {
        const [x, y] = xy(i);
        const p = pos.board[i]!;
        const isLast = last.includes(i);
        const isHint = hinted.includes(i);
        const sel = from === i || steps.includes(i);
        return (
          <g key={i}>
            {isLast && <rect x={x! - 5} y={y! - 5} width={10} height={10} fill="rgba(242,177,52,0.35)" />}
            {isHint && <rect x={x! - 5} y={y! - 5} width={10} height={10} fill="rgba(58,143,208,0.45)" />}
            {sel && <rect x={x! - 4.8} y={y! - 4.8} width={9.6} height={9.6} fill="none" stroke="#f2b134" strokeWidth={0.6} />}
            {chessCoords && (
              <text x={x! - 4.2} y={y! - 2.6} fontSize={2.4} fill="rgba(240,232,210,0.6)" fontFamily="system-ui, sans-serif">
                {i + 1}
              </text>
            )}
            {p !== 0 && (
              <g transform={`translate(${x} ${y})`}>
                <CheckersPiece black={p > 0} king={Math.abs(p) === ck.KING} />
              </g>
            )}
            {chessDots && (nextLandings.includes(i) || finals.includes(i)) && <circle cx={x} cy={y} r={1.5} fill="rgba(242,177,52,0.95)" />}
            <rect
              x={x! - 5}
              y={y! - 5}
              width={10}
              height={10}
              fill="transparent"
              role="button"
              aria-label={`${i + 1}${p ? `, ${p > 0 ? "black" : "red"} ${Math.abs(p) === ck.KING ? "king" : "man"}` : ""}${nextLandings.includes(i) ? ", can move here" : ""}`}
              onClick={() => tap(i)}
              style={{ cursor: canMove ? "pointer" : "default", outline: "none" }}
            />
          </g>
        );
      })}
    </svg>
  );
}
