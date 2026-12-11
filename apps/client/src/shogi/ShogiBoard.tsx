import { useEffect, useState } from "react";
import { GOTE, KING, PAWN, PIECE_FACE, ROOK, baseOf, colOf, inCheck, isPromoted, kingSquare, legalMoves, rowOf, squareName, typeOf } from "@ourjong/shogi";
import type { Move, Position } from "@ourjong/shogi";
import { goBoardStyle } from "../go/boardStyles";
import { useSettings } from "../settings";
import type { BoardProps } from "../ui/duel/DuelApp";

/**
 * The shogi board: nine by nine on wood with the four star points, each side's captured pieces
 * (its hand) beside it, gote's above and sente's below. Pieces are the classic wedges, pointing
 * the way they move, gote's turned round; promoted pieces show their red reverse face.
 *
 * Tap a piece, then a square; tap a piece in your hand to drop it. When a move may promote, the
 * board asks: Promote, or Don't.
 */
const CW = 10;
const CH = 11;
const HAND_H = 13;
/** A hand standing beside the board (sideways screens), as the piece stands (komadai) do. */
const HAND_W = 12.5;
const GAP = 3;
const RED = "#c0182a";
const INK = "#1d1a16";
const CJK = "'Noto Serif CJK JP', 'Noto Serif JP', 'Noto Serif CJK SC', 'Hiragino Mincho ProN', 'Yu Mincho', serif";
export const SHOGI_NAMES = ["", "pawn", "lance", "knight", "silver", "gold", "bishop", "rook", "king", "tokin", "promoted lance", "promoted knight", "promoted silver", "", "horse", "dragon"];

/** How big each piece is drawn: the king largest, pawns smallest, as in a real set. */
const SCALE = [0, 0.84, 0.88, 0.89, 0.92, 0.92, 0.96, 0.96, 1];

/** One wedge-shaped piece centred on (x, y), pointing up (or down, turned for gote). */
export function ShogiPiece({ piece, x = 0, y = 0, unit = 1, faded = false }: { piece: number; x?: number; y?: number; unit?: number; faded?: boolean }) {
  const t = typeOf(piece);
  const s = (SCALE[baseOf(piece)] ?? 0.9) * unit;
  const gote = (piece & GOTE) !== 0;
  const face = t === KING ? (gote ? "王" : "玉") : PIECE_FACE[t]!;
  const red = isPromoted(piece);
  const w = 4.4 * s;
  const h = 5.1 * s;
  const shape = `M0 ${-h} L${w * 0.72} ${-h * 0.62} L${w} ${h} L${-w} ${h} L${-w * 0.72} ${-h * 0.62} Z`;
  return (
    <g transform={`translate(${x} ${y}) rotate(${gote ? 180 : 0})`} opacity={faded ? 0.4 : 1} style={{ pointerEvents: "none" }}>
      <path d={shape} transform="translate(0 0.35)" fill="rgba(0,0,0,0.3)" />
      <path d={shape} fill="#f2d9a2" stroke="#8d6a36" strokeWidth={0.28} strokeLinejoin="round" />
      <text y={h * 0.42} textAnchor="middle" fontFamily={CJK} fontWeight={700} fontSize={5.2 * s} style={{ fill: red ? RED : INK }}>
        {face}
      </text>
    </g>
  );
}

/** A piece for a seat bar: the king, pointing up for sente and down for gote. */
export function ShogiSeatIcon({ gote }: { gote: boolean }) {
  return (
    <svg viewBox="-6 -6 12 12" width="100%" height="100%" aria-hidden="true">
      <ShogiPiece piece={KING | (gote ? GOTE : 0)} />
    </svg>
  );
}

const RANKS = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
const HAND_ORDER = [ROOK, 6, 5, 4, 3, 2, PAWN];

export function ShogiBoard({ pos, flipped, canMove, lastMove, hint, onMove, width: boxW, height: boxH }: BoardProps<Position, Move>) {
  const { shogiBoard, shogiCoords, chessDots } = useSettings();
  const look = goBoardStyle(shogiBoard);
  const [selected, setSelected] = useState<number | null>(null);
  /** A piece type picked from the hand, to drop. */
  const [dropping, setDropping] = useState<number | null>(null);
  const [ask, setAsk] = useState<{ yes: Move; no: Move } | null>(null);
  useEffect(() => {
    setSelected(null);
    setDropping(null);
    setAsk(null);
  }, [pos]);
  const legal = canMove ? legalMoves(pos) : [];
  const targets = selected !== null ? legal.filter((m) => m.from === selected) : dropping !== null ? legal.filter((m) => m.from < 0 && baseOf(m.piece) === dropping) : [];
  const checkSq = inCheck(pos) ? kingSquare(pos.board, pos.turn) : -1;

  const pad = shogiCoords ? 5 : 1.5;
  // On a wide box the hands stand beside the board (gote's at the top left, sente's at the bottom
  // right, as at a real board); on a tall one, above and below it.
  const wide = boxW > boxH;
  const woodW = 9 * CW + 2 * pad;
  const woodH = 9 * CH + 2 * pad;
  const woodX = wide ? HAND_W + GAP : 0;
  const woodY = wide ? 0 : HAND_H + GAP;
  const boardLeft = woodX + pad;
  const boardTop = woodY + pad;
  const W = wide ? woodW + 2 * (HAND_W + GAP) : woodW;
  const H = wide ? woodH : woodH + 2 * (HAND_H + GAP);
  const cellX = (sq: number) => boardLeft + (flipped ? 8 - colOf(sq) : colOf(sq)) * CW;
  const cellY = (sq: number) => boardTop + (flipped ? 8 - rowOf(sq) : rowOf(sq)) * CH;
  const mine = (sq: number) => {
    const p = pos.board[sq]!;
    return p !== 0 && ((p & GOTE) !== 0) === (pos.turn === "w");
  };

  const choose = (to: number) => {
    const options = targets.filter((m) => m.to === to);
    if (options.length === 0) return false;
    const yes = options.find((m) => m.promote);
    const no = options.find((m) => !m.promote);
    setSelected(null);
    setDropping(null);
    if (yes && no) setAsk({ yes, no });
    else onMove((yes ?? no)!);
    return true;
  };
  const tap = (sq: number) => {
    if (!canMove || ask) return;
    if ((selected !== null || dropping !== null) && selected !== sq && choose(sq)) return;
    setDropping(null);
    setSelected(mine(sq) && selected !== sq ? sq : null);
  };
  const pickHand = (t: number) => {
    if (!canMove || ask) return;
    setSelected(null);
    setDropping((d) => (d === t ? null : t));
  };

  // Hands: gote's above (or beside, at the top) unless the board is turned. `end` stacks the
  // pieces from the far end, so the hand nearer the player fills from its own corner.
  const hand = (side: "b" | "w", x0: number, y0: number, w: number, h: number, end: boolean) => {
    const counts = pos.hands[side];
    const kinds = HAND_ORDER.filter((t) => counts[t]! > 0);
    const yours = canMove && pos.turn === side;
    const along = h > w; // a hand standing upright
    const slot = (i: number) => {
      const k = end ? kinds.length - 1 - i : i;
      return along ? { cx: x0 + w / 2, cy: end ? y0 + h - 6.5 - k * 12.6 : y0 + 6.5 + k * 12.6 } : { cx: x0 + 6 + i * 12.6, cy: y0 + h / 2 };
    };
    return (
      <g>
        <rect x={x0} y={y0} width={w} height={h} rx={2} style={{ fill: "rgba(var(--th-lo-rgb, 0,0,0), 0.22)", stroke: "rgba(var(--th-hi-rgb, 255,255,255), 0.14)" }} strokeWidth={0.25} />
        {kinds.length === 0 && (
          <text
            x={x0 + w / 2}
            y={y0 + h / 2 + 1.3}
            textAnchor="middle"
            fontSize={3.4}
            fontFamily="system-ui, sans-serif"
            transform={along ? `rotate(-90 ${x0 + w / 2} ${y0 + h / 2})` : undefined}
            style={{ fill: "rgba(var(--th-ink-rgb, 244,239,224), 0.5)" }}
          >
            {side === "b" ? "Sente" : "Gote"}'s hand
          </text>
        )}
        {kinds.map((t, i) => {
          const { cx: x, cy } = slot(i);
          const y = cy - HAND_H / 2;
          const on = dropping === t && pos.turn === side;
          return (
            <g key={t}>
              {on && <rect x={x - 5.6} y={y + 0.7} width={11.2} height={HAND_H - 1.4} rx={2} fill="rgba(242,177,52,0.35)" stroke="#f2b134" strokeWidth={0.6} />}
              <ShogiPiece piece={t | (side === "w" ? GOTE : 0)} x={x - 1} y={cy} unit={0.92} />
              {counts[t]! > 1 && (
                <text
                  x={x + 4.6}
                  y={cy + 4.4}
                  textAnchor="middle"
                  fontSize={3.4}
                  fontWeight={700}
                  fontFamily="system-ui, sans-serif"
                  style={{ fill: "#fff", paintOrder: "stroke", stroke: "rgba(0,0,0,0.7)", strokeWidth: 0.8 }}
                >
                  {counts[t]}
                </text>
              )}
              <rect
                x={x - 6}
                y={y}
                width={12}
                height={HAND_H}
                fill="transparent"
                role="button"
                aria-label={`${side === "b" ? "Sente" : "Gote"}'s ${SHOGI_NAMES[t]} in hand${counts[t]! > 1 ? ` (${counts[t]})` : ""}${yours ? ", tap to drop" : ""}`}
                aria-pressed={on}
                onClick={() => yours && pickHand(t)}
                style={{ cursor: yours ? "pointer" : "default", outline: "none" }}
              />
            </g>
          );
        })}
      </g>
    );
  };

  // As big as the box allows, in the board's own proportions.
  const scale = Math.min(boxW / W, boxH / H);
  const width = Math.floor(W * scale);
  const height = Math.floor(H * scale);
  const top = flipped ? "b" : "w";
  const bottom = flipped ? "w" : "b";
  const fileLabel = (i: number) => (flipped ? i + 1 : 9 - i);
  const rankLabel = (i: number) => RANKS[flipped ? 8 - i : i]!;

  return (
    <div style={{ width, height, position: "relative", flex: "none" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={width} height={height} role="group" aria-label="Shogi board" style={{ display: "block", touchAction: "manipulation", userSelect: "none" }}>
        {wide ? hand(top, 0, 0, HAND_W, H, false) : hand(top, boardLeft, 0, 9 * CW, HAND_H, false)}
        <rect x={woodX} y={woodY} width={woodW} height={woodH} rx={2.5} style={{ fill: "#d8b06a" }} />
        <foreignObject x={woodX} y={woodY} width={woodW} height={woodH}>
          <div style={{ width: "100%", height: "100%", borderRadius: 3, background: look.surface }} />
        </foreignObject>
        {Array.from({ length: 10 }, (_, i) => (
          <g key={i} stroke={look.line} strokeWidth={i === 0 || i === 9 ? 0.55 : 0.28}>
            <line x1={boardLeft} y1={boardTop + i * CH} x2={boardLeft + 9 * CW} y2={boardTop + i * CH} />
            <line x1={boardLeft + i * CW} y1={boardTop} x2={boardLeft + i * CW} y2={boardTop + 9 * CH} />
          </g>
        ))}
        {[3, 6].map((i) => [3, 6].map((j) => <circle key={`${i}${j}`} cx={boardLeft + i * CW} cy={boardTop + j * CH} r={0.7} style={{ fill: look.line }} />))}
        {shogiCoords &&
          Array.from({ length: 9 }, (_, i) => (
            <g key={i} fontSize={3.1} textAnchor="middle" style={{ fill: look.line, opacity: 0.85 }}>
              <text x={boardLeft + i * CW + CW / 2} y={boardTop - 1.2} fontFamily="system-ui, sans-serif">
                {fileLabel(i)}
              </text>
              <text x={woodX + woodW - pad / 2} y={boardTop + i * CH + CH / 2 + 1.1} fontFamily={CJK}>
                {rankLabel(i)}
              </text>
            </g>
          ))}
        {Array.from({ length: 81 }, (_, sq) => {
          const x = cellX(sq);
          const y = cellY(sq);
          const p = pos.board[sq]!;
          const isLast = lastMove && (lastMove.to === sq || lastMove.from === sq);
          const isHint = hint && (hint.to === sq || hint.from === sq);
          const target = targets.find((m) => m.to === sq);
          return (
            <g key={sq}>
              {isLast && <rect x={x + 0.2} y={y + 0.2} width={CW - 0.4} height={CH - 0.4} fill={lastMove!.to === sq ? "rgba(242,177,52,0.42)" : "rgba(242,177,52,0.2)"} />}
              {isHint && <rect x={x + 0.2} y={y + 0.2} width={CW - 0.4} height={CH - 0.4} fill="rgba(58,143,208,0.35)" stroke="#3a8fd0" strokeWidth={0.5} />}
              {sq === checkSq && <rect x={x} y={y} width={CW} height={CH} fill="rgba(220,40,40,0.5)" />}
              {selected === sq && <rect x={x + 0.3} y={y + 0.3} width={CW - 0.6} height={CH - 0.6} fill="rgba(242,177,52,0.3)" stroke="#f2b134" strokeWidth={0.7} />}
              {p !== 0 && <ShogiPiece piece={p} x={x + CW / 2} y={y + CH / 2} />}
              {chessDots &&
                target &&
                (p ? (
                  <rect x={x + 0.6} y={y + 0.6} width={CW - 1.2} height={CH - 1.2} fill="none" stroke="rgba(20,90,60,0.85)" strokeWidth={0.7} />
                ) : (
                  <circle cx={x + CW / 2} cy={y + CH / 2} r={1.4} fill="rgba(20,90,60,0.7)" />
                ))}
              <rect
                x={x}
                y={y}
                width={CW}
                height={CH}
                fill="transparent"
                role="button"
                aria-label={`${squareName(sq)}${p ? `, ${p & GOTE ? "gote" : "sente"} ${SHOGI_NAMES[typeOf(p)]}` : ""}${target ? ", can move here" : ""}`}
                aria-pressed={selected === sq}
                onClick={() => tap(sq)}
                style={{ cursor: canMove && (mine(sq) || target) ? "pointer" : "default", outline: "none" }}
              />
            </g>
          );
        })}
        {wide ? hand(bottom, W - HAND_W, 0, HAND_W, H, true) : hand(bottom, boardLeft, H - HAND_H, 9 * CW, HAND_H, true)}
      </svg>
      {ask && (
        <div
          role="dialog"
          aria-label="Promote?"
          style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(4,14,10,0.5)", borderRadius: 10 }}
        >
          <div style={{ display: "flex", gap: 10, padding: 12, borderRadius: 16, background: "var(--th-elevated, #0f2a22)", border: "1px solid #f2b134", alignItems: "center" }}>
            {[
              { m: ask.yes, label: "Promote" },
              { m: ask.no, label: "Don't promote" },
            ].map(({ m, label }) => (
              <button
                key={label}
                type="button"
                className="ojk-btn"
                aria-label={label}
                onClick={() => {
                  setAsk(null);
                  onMove(m);
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4,
                  padding: "8px 12px",
                  borderRadius: 12,
                  border: 0,
                  background: "rgba(242,217,162,0.95)",
                  color: "#2a1a08",
                  font: "inherit",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <svg viewBox="-6 -6 12 12" width={52} height={52} aria-hidden="true">
                  <ShogiPiece piece={m.promote ? m.piece + 8 : m.piece} />
                </svg>
                {label}
              </button>
            ))}
            <button
              type="button"
              className="ojk-btn"
              aria-label="Cancel"
              onClick={() => setAsk(null)}
              style={{ width: 40, border: 0, background: "transparent", color: "var(--th-ink, #f4efe0)", fontSize: 20, cursor: "pointer" }}
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
