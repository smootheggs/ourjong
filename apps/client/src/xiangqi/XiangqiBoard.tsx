import { useEffect, useState } from "react";
import { BLACK, GENERAL, fileOf, generalSquare, inCheck, legalMoves, pieceName, rankOf, squareName, typeOf } from "@ourjong/xiangqi";
import type { Move, Position } from "@ourjong/xiangqi";
import { goBoardStyle } from "../go/boardStyles";
import { useSettings } from "../settings";
import type { BoardProps } from "../ui/duel/DuelApp";

/**
 * The xiangqi board: nine lines by ten on wood, the river (楚河 漢界) across the middle, the two
 * palaces with their diagonals, and the small corner marks where cannons and soldiers start. Pieces
 * are round wooden discs, red characters for red and black for black, as on a real set.
 *
 * Tap a piece to see where it can go, then tap a point. The last move is marked, a general in check
 * glows red, and the coach's suggestion shows in blue.
 */
const STEP = 10;
const PIECE_R = 4.45;
export const XQ_RED = "#b3202a";
export const XQ_BLACK = "#1c1c1f";
const CJK = "'Noto Serif CJK SC', 'Noto Serif SC', 'Noto Serif CJK TC', 'Source Han Serif', 'Songti SC', STSong, serif";
const ENGLISH = ["", "general", "advisor", "elephant", "horse", "chariot", "cannon", "soldier"];

/** One wooden disc with its character, centred on (x, y). */
export function XiangqiPiece({ piece, x = 0, y = 0, r = PIECE_R, faded = false }: { piece: number; x?: number; y?: number; r?: number; faded?: boolean }) {
  const ink = piece & BLACK ? XQ_BLACK : XQ_RED;
  return (
    <g transform={`translate(${x} ${y})`} opacity={faded ? 0.4 : 1} style={{ pointerEvents: "none" }}>
      <circle r={r} cy={r * 0.09} fill="rgba(0,0,0,0.35)" />
      <circle r={r} fill="#f1dfb6" stroke="#9c7a45" strokeWidth={r * 0.06} />
      <circle r={r * 0.8} fill="none" stroke={ink} strokeWidth={r * 0.06} />
      <text y={r * 0.36} textAnchor="middle" fontFamily={CJK} fontWeight={700} fontSize={r * 1.12} style={{ fill: ink }}>
        {pieceName(piece)}
      </text>
    </g>
  );
}

/** A disc for a seat bar: 帥 for red, 將 for black. */
export function XiangqiSeatIcon({ black }: { black: boolean }) {
  return (
    <svg viewBox="-5 -5 10 10" width="100%" height="100%" aria-hidden="true">
      <XiangqiPiece piece={GENERAL | (black ? BLACK : 0)} r={4.6} />
    </svg>
  );
}

const RED_FILES = ["九", "八", "七", "六", "五", "四", "三", "二", "一"];
const BLACK_FILES = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
/** Where cannons and soldiers start: each gets the little corner marks. */
const MARKS: readonly (readonly [number, number])[] = [
  [1, 2],
  [7, 2],
  [0, 3],
  [2, 3],
  [4, 3],
  [6, 3],
  [8, 3],
  [1, 7],
  [7, 7],
  [0, 6],
  [2, 6],
  [4, 6],
  [6, 6],
  [8, 6],
];

export function XiangqiBoard({ pos, flipped, canMove, lastMove, hint, onMove, width: boxW, height: boxH }: BoardProps<Position, Move>) {
  const { xiangqiBoard, xiangqiCoords, chessDots } = useSettings();
  const look = goBoardStyle(xiangqiBoard);
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => setSelected(null), [pos]);
  const legal = canMove ? legalMoves(pos) : [];
  const targets = selected === null ? [] : legal.filter((m) => m.from === selected);
  const checkSq = inCheck(pos) ? generalSquare(pos.board, pos.turn) : -1;

  const margin = xiangqiCoords ? 10 : 7;
  const W = 8 * STEP + 2 * margin;
  const H = 9 * STEP + 2 * margin;
  const px = (f: number) => margin + (flipped ? 8 - f : f) * STEP;
  const py = (r: number) => margin + (flipped ? r : 9 - r) * STEP;
  const xy = (sq: number) => [px(fileOf(sq)), py(rankOf(sq))] as const;
  const mine = (sq: number) => {
    const p = pos.board[sq]!;
    return p !== 0 && ((p & BLACK) !== 0) === (pos.turn === "b");
  };
  const tap = (sq: number) => {
    if (!canMove) return;
    if (selected !== null && selected !== sq) {
      const m = legal.find((x) => x.from === selected && x.to === sq);
      if (m) {
        setSelected(null);
        onMove(m);
        return;
      }
    }
    setSelected(mine(sq) && selected !== sq ? sq : null);
  };

  const line = look.line;
  const lines: string[] = [];
  for (let r = 0; r < 10; r++) lines.push(`M${px(0)} ${py(r)} H${px(8)}`);
  for (let f = 0; f < 9; f++) {
    if (f === 0 || f === 8) lines.push(`M${px(f)} ${py(0)} V${py(9)}`);
    else lines.push(`M${px(f)} ${py(0)} V${py(4)} M${px(f)} ${py(5)} V${py(9)}`);
  }
  // The palaces' diagonals.
  for (const [r0, r1] of [
    [0, 2],
    [7, 9],
  ] as const) {
    lines.push(`M${px(3)} ${py(r0)} L${px(5)} ${py(r1)} M${px(5)} ${py(r0)} L${px(3)} ${py(r1)}`);
  }
  const marks: string[] = [];
  const g = 1.1;
  const l = 2.4;
  for (const [f, r] of MARKS) {
    const x = px(f);
    const y = py(r);
    for (const dx of [-1, 1]) {
      if ((f === 0 && dx === -1) || (f === 8 && dx === 1)) continue;
      for (const dy of [-1, 1]) marks.push(`M${x + dx * (g + l)} ${y + dy * g} H${x + dx * g} V${y + dy * (g + l)}`);
    }
  }

  const riverY = (py(4) + py(5)) / 2;
  const bottomFiles = flipped ? [...BLACK_FILES].reverse() : RED_FILES;
  const topFiles = flipped ? [...RED_FILES].reverse() : BLACK_FILES;
  // As big as the box allows, in the board's own proportions.
  const scale = Math.min(boxW / W, boxH / H);
  const width = Math.floor(W * scale);
  const height = Math.floor(H * scale);

  return (
    <div style={{ width, height, borderRadius: 12, background: look.surface, boxShadow: `0 3px 0 ${look.rim}, 0 12px 36px rgba(0,0,0,0.45)`, flex: "none" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={width} height={height} role="group" aria-label="Xiangqi board" style={{ display: "block", touchAction: "manipulation", userSelect: "none" }}>
        <rect x={px(0) - 1.4} y={Math.min(py(0), py(9)) - 1.4} width={8 * STEP + 2.8} height={9 * STEP + 2.8} fill="none" stroke={line} strokeWidth={0.7} />
        <path d={lines.join(" ")} stroke={line} strokeWidth={0.32} fill="none" />
        <path d={marks.join(" ")} stroke={line} strokeWidth={0.28} fill="none" />
        <text x={(px(1) + px(3)) / 2 + (flipped ? 0 : 0)} y={riverY + 2.1} textAnchor="middle" fontFamily={CJK} fontSize={5.4} letterSpacing={3} style={{ fill: line, opacity: 0.8 }}>
          楚河
        </text>
        <text x={(px(5) + px(7)) / 2} y={riverY + 2.1} textAnchor="middle" fontFamily={CJK} fontSize={5.4} letterSpacing={3} style={{ fill: line, opacity: 0.8 }}>
          漢界
        </text>
        {xiangqiCoords &&
          Array.from({ length: 9 }, (_, i) => (
            <g key={i} fontSize={3.4} textAnchor="middle" fontFamily={CJK} style={{ fill: line, opacity: 0.85 }}>
              <text x={margin + i * STEP} y={H - 2.6}>
                {bottomFiles[i]}
              </text>
              <text x={margin + i * STEP} y={5.2}>
                {topFiles[i]}
              </text>
            </g>
          ))}
        {/* The last move: a faint ring where it came from, a gold one where it went. */}
        {lastMove && (
          <>
            <circle cx={xy(lastMove.from)[0]} cy={xy(lastMove.from)[1]} r={2} fill="rgba(242,177,52,0.55)" />
            <circle cx={xy(lastMove.to)[0]} cy={xy(lastMove.to)[1]} r={PIECE_R + 0.9} fill="none" stroke="#e0a326" strokeWidth={0.7} />
          </>
        )}
        {hint && (
          <>
            <circle cx={xy(hint.from)[0]} cy={xy(hint.from)[1]} r={PIECE_R + 0.9} fill="none" stroke="#3a8fd0" strokeWidth={0.8} />
            <circle cx={xy(hint.to)[0]} cy={xy(hint.to)[1]} r={PIECE_R + 0.9} fill="rgba(58,143,208,0.25)" stroke="#3a8fd0" strokeWidth={0.8} />
          </>
        )}
        {checkSq >= 0 && <circle cx={xy(checkSq)[0]} cy={xy(checkSq)[1]} r={PIECE_R + 1.6} fill="rgba(220,40,40,0.55)" style={{ filter: "blur(0.8px)" }} />}
        {Array.from({ length: 90 }, (_, sq) => {
          const p = pos.board[sq]!;
          if (!p) return null;
          const [x, y] = xy(sq);
          return <XiangqiPiece key={sq} piece={p} x={x} y={y} />;
        })}
        {selected !== null && <circle cx={xy(selected)[0]} cy={xy(selected)[1]} r={PIECE_R + 0.5} fill="none" stroke="#f2b134" strokeWidth={0.9} />}
        {chessDots &&
          targets.map((m) => {
            const [x, y] = xy(m.to);
            return m.captured ? (
              <circle key={m.to} cx={x} cy={y} r={PIECE_R + 0.4} fill="none" stroke="rgba(20,90,60,0.85)" strokeWidth={0.9} />
            ) : (
              <circle key={m.to} cx={x} cy={y} r={1.5} fill="rgba(20,90,60,0.75)" />
            );
          })}
        {/* The touch targets: one per point, over everything. */}
        {Array.from({ length: 90 }, (_, sq) => {
          const [x, y] = xy(sq);
          const p = pos.board[sq]!;
          const target = targets.some((m) => m.to === sq);
          const name = `${squareName(sq)}${p ? `, ${p & BLACK ? "black" : "red"} ${ENGLISH[typeOf(p)]}` : ""}${target ? ", can move here" : ""}`;
          return (
            <rect
              key={sq}
              x={x - STEP / 2}
              y={y - STEP / 2}
              width={STEP}
              height={STEP}
              fill="transparent"
              role="button"
              aria-label={name}
              aria-pressed={selected === sq}
              onClick={() => tap(sq)}
              style={{ cursor: canMove && (mine(sq) || target) ? "pointer" : "default", outline: "none" }}
            />
          );
        })}
      </svg>
    </div>
  );
}
