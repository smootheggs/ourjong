import { othello as ot } from "@ourjong/boardgames";
import { useSettings } from "../settings";
import type { BoardProps } from "../ui/duel/DuelApp";

/**
 * The Othello board: green baize in an 8 × 8 grid with the four star points, black and white
 * discs, a dot on every square where the side to move may play (if dots are on), and the last
 * move ringed. Tap a dotted square to play there.
 */
export function OthelloDisc({ black, r = 4.1 }: { black: boolean; r?: number }) {
  return (
    <g>
      <circle r={r} cy={0.35} fill="rgba(0,0,0,0.35)" />
      <circle r={r} fill={black ? "#1d1d20" : "#f4f1ea"} stroke={black ? "#000" : "#bfb8a8"} strokeWidth={0.25} style={{ transition: "fill 220ms ease" }} />
      <circle r={r * 0.72} cy={-r * 0.12} fill={black ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.55)"} />
    </g>
  );
}

export function OthelloBoard({ pos, canMove, lastMove, hint, onMove, width, height }: BoardProps<ot.OthelloPosition, number>) {
  const { chessDots, chessCoords } = useSettings();
  const pad = chessCoords ? 5 : 2;
  const W = 80 + 2 * pad;
  const size = Math.floor(Math.min(width, height));
  const legal = canMove ? ot.legalMoves(pos) : [];
  const xy = (sq: number) => [pad + (sq % 8) * 10 + 5, pad + Math.floor(sq / 8) * 10 + 5] as const;
  return (
    <svg
      viewBox={`0 0 ${W} ${W}`}
      width={size}
      height={size}
      role="group"
      aria-label="Othello board"
      style={{ display: "block", touchAction: "manipulation", userSelect: "none", borderRadius: 10, boxShadow: "0 12px 36px rgba(0,0,0,0.45)" }}
    >
      <rect width={W} height={W} rx={2} fill="#14422f" />
      <rect x={pad} y={pad} width={80} height={80} fill="#1f7a52" />
      {Array.from({ length: 9 }, (_, i) => (
        <g key={i} stroke="#0e3b28" strokeWidth={0.35}>
          <line x1={pad + i * 10} y1={pad} x2={pad + i * 10} y2={pad + 80} />
          <line x1={pad} y1={pad + i * 10} x2={pad + 80} y2={pad + i * 10} />
        </g>
      ))}
      {[
        [2, 2],
        [6, 2],
        [2, 6],
        [6, 6],
      ].map(([c, r]) => (
        <circle key={`${c}${r}`} cx={pad + c! * 10} cy={pad + r! * 10} r={0.9} fill="#0e3b28" />
      ))}
      {chessCoords &&
        Array.from({ length: 8 }, (_, i) => (
          <g key={`k${i}`} fontSize={3} fill="rgba(240,232,210,0.75)" textAnchor="middle" fontFamily="system-ui, sans-serif">
            <text x={pad + i * 10 + 5} y={pad - 1.3}>
              {"abcdefgh"[i]}
            </text>
            <text x={pad / 2} y={pad + i * 10 + 6}>
              {i + 1}
            </text>
          </g>
        ))}
      {lastMove !== null && lastMove >= 0 && <rect x={xy(lastMove)[0] - 4.6} y={xy(lastMove)[1] - 4.6} width={9.2} height={9.2} fill="none" stroke="#f2b134" strokeWidth={0.6} />}
      {hint !== null && hint >= 0 && <rect x={xy(hint)[0] - 4.6} y={xy(hint)[1] - 4.6} width={9.2} height={9.2} fill="rgba(58,143,208,0.35)" stroke="#3a8fd0" strokeWidth={0.6} />}
      {Array.from({ length: 64 }, (_, sq) => {
        const v = pos.board[sq]!;
        if (!v) return null;
        const [x, y] = xy(sq);
        return (
          <g key={sq} transform={`translate(${x} ${y})`}>
            <OthelloDisc black={v === 1} />
          </g>
        );
      })}
      {chessDots && legal.map((sq) => <circle key={`d${sq}`} cx={xy(sq)[0]} cy={xy(sq)[1]} r={1.3} fill={pos.turn === "b" ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.6)"} />)}
      {Array.from({ length: 64 }, (_, sq) => {
        const [x, y] = xy(sq);
        const v = pos.board[sq]!;
        const ok = legal.includes(sq);
        return (
          <rect
            key={`t${sq}`}
            x={x - 5}
            y={y - 5}
            width={10}
            height={10}
            fill="transparent"
            role="button"
            aria-label={`${ot.squareName(sq)}${v ? `, ${v === 1 ? "black" : "white"}` : ""}${ok ? ", can play here" : ""}`}
            onClick={() => ok && onMove(sq)}
            style={{ cursor: ok ? "pointer" : "default", outline: "none" }}
          />
        );
      })}
    </svg>
  );
}
