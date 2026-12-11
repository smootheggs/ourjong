import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { BLACK, inCheck, kingSquare, legalMoves, squareName, typeOf } from "@ourjong/chess";
import type { Move, Position } from "@ourjong/chess";
import { PIECE_NAMES, PieceIcon } from "./Pieces";
import type { PieceKind } from "./Pieces";
import { chessBoardStyle } from "./boardStyles";
import { useSettings } from "../settings";

const KINDS: PieceKind[] = ["p", "p", "n", "b", "r", "q", "k"];
export const kindOf = (piece: number): PieceKind => KINDS[typeOf(piece)]!;

/**
 * The board (mockup "Chess"): squares and frame in the chosen board style (Jade, cream and
 * felt-green in a gold frame, unless changed in the Board options). Tap a piece to see
 * where it can go (dots, rings for captures), then tap the square; or drag it there. The last
 * move is lit, a king in check glows red, and the coach's suggestion shows in blue.
 */
export function ChessBoard({
  pos,
  flipped,
  canMove,
  lastMove,
  hint,
  onMove,
}: {
  pos: Position;
  /** Black at the bottom. */
  flipped: boolean;
  /** Whether the person at the board may move now. */
  canMove: boolean;
  lastMove: Move | null;
  hint: Move | null;
  onMove: (move: Move) => void;
}) {
  const { chessBoard, chessCoords, chessDots } = useSettings();
  const look = chessBoardStyle(chessBoard);
  const [selected, setSelected] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<Move[] | null>(null);
  const legal = canMove ? legalMoves(pos) : [];
  const targets = selected === null ? [] : legal.filter((m) => m.from === selected);
  const checkSq = inCheck(pos) ? kingSquare(pos.board, pos.turn) : -1;

  useEffect(() => {
    setSelected(null);
    setPromotion(null);
  }, [pos]);

  const mine = (sq: number) => {
    const p = pos.board[sq]!;
    return p !== 0 && ((p & BLACK) !== 0) === (pos.turn === "b");
  };

  const go = (from: number, to: number) => {
    const options = legal.filter((m) => m.from === from && m.to === to);
    if (options.length === 0) return false;
    if (options.length > 1) setPromotion(options);
    else onMove(options[0]!);
    setSelected(null);
    return true;
  };

  const suppressClick = useRef(false);
  const tap = (sq: number) => {
    if (suppressClick.current || !canMove || promotion) return;
    if (selected !== null && selected !== sq && go(selected, sq)) return;
    setSelected(mine(sq) && selected !== sq ? sq : null);
  };

  // Dragging: a press on your own piece that moves past a few pixels becomes a drag; the drop
  // square is found under the finger.
  const board = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ from: number; x: number; y: number; id: number; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; piece: number } | null>(null);
  const squareAt = (x: number, y: number): number | null => {
    const r = board.current?.getBoundingClientRect();
    if (!r) return null;
    const file = Math.floor(((x - r.left) / r.width) * 8);
    const row = Math.floor(((y - r.top) / r.height) * 8);
    if (file < 0 || file > 7 || row < 0 || row > 7) return null;
    return flipped ? row * 8 + (7 - file) : (7 - row) * 8 + file;
  };
  const down = (sq: number) => (e: ReactPointerEvent) => {
    if (!canMove || !mine(sq) || e.button !== 0) return;
    drag.current = { from: sq, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.moved = true;
      setSelected(d.from);
      setGhost({ x: e.clientX, y: e.clientY, piece: pos.board[d.from]! });
    };
    const up = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      setGhost(null);
      if (!d.moved) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const to = squareAt(e.clientX, e.clientY);
      if (to === null || !go(d.from, to)) setSelected(d.from);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  });

  const order = Array.from({ length: 64 }, (_, i) => {
    const row = Math.floor(i / 8);
    const col = i % 8;
    return flipped ? row * 8 + (7 - col) : (7 - row) * 8 + col;
  });

  return (
    <div style={{ position: "relative", width: "100%", aspectRatio: "1", borderRadius: 14, padding: "1.6%", background: look.frame, boxShadow: "0 12px 40px rgba(0,0,0,0.45)", boxSizing: "border-box" }}>
      <div ref={board} role="group" aria-label="Chess board" style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gridTemplateRows: "repeat(8, 1fr)", width: "100%", height: "100%", borderRadius: 8, overflow: "hidden", touchAction: "none", userSelect: "none" }}>
        {order.map((sq, i) => {
          const dark = ((sq >> 3) + (sq & 7)) % 2 === 0;
          const piece = pos.board[sq]!;
          const target = targets.find((m) => m.to === sq);
          const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
          const isHint = hint && (hint.from === sq || hint.to === sq);
          const col = i % 8;
          const row = Math.floor(i / 8);
          let bg = dark ? look.dark : look.light;
          if (isLast) bg = dark ? look.lastDark : look.lastLight;
          if (isHint) bg = dark ? look.hintDark : look.hintLight;
          const label = `${squareName(sq)}${piece ? `, ${(piece & BLACK) ? "black" : "white"} ${PIECE_NAMES[kindOf(piece)]}` : ""}${target ? ", can move here" : ""}`;
          return (
            <button
              key={sq}
              type="button"
              aria-label={label}
              aria-pressed={selected === sq}
              onClick={() => tap(sq)}
              onPointerDown={down(sq)}
              style={{
                position: "relative",
                border: 0,
                padding: 0,
                margin: 0,
                background: bg,
                boxShadow: selected === sq ? "inset 0 0 0 3px #f2b134" : sq === checkSq ? "inset 0 0 18px 4px rgba(220,40,40,0.85)" : undefined,
                cursor: canMove && (mine(sq) || target) ? "pointer" : "default",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {chessCoords && col === 0 && <span style={coord("top", dark ? look.coordOnDark : look.coordOnLight)}>{(sq >> 3) + 1}</span>}
              {chessCoords && row === 7 && <span style={coord("bottom", dark ? look.coordOnDark : look.coordOnLight)}>{"abcdefgh"[sq & 7]}</span>}
              {piece !== 0 && (
                <span style={{ width: "88%", height: "88%", opacity: ghost && drag.current?.from === sq ? 0.35 : 1, transition: "opacity 120ms ease" }}>
                  <PieceIcon kind={kindOf(piece)} white={(piece & BLACK) === 0} />
                </span>
              )}
              {chessDots && target && !piece && <span aria-hidden="true" style={{ position: "absolute", width: "28%", height: "28%", borderRadius: "50%", background: look.mark }} />}
              {chessDots && target && piece !== 0 && <span aria-hidden="true" style={{ position: "absolute", inset: "6%", borderRadius: "50%", boxShadow: `inset 0 0 0 4px ${look.mark}` }} />}
            </button>
          );
        })}
      </div>

      {ghost && (
        <div aria-hidden="true" style={{ position: "fixed", left: ghost.x, top: ghost.y, width: "min(13vw, 13vh, 96px)", height: "min(13vw, 13vh, 96px)", transform: "translate(-50%, -60%)", pointerEvents: "none", zIndex: 30 }}>
          <PieceIcon kind={kindOf(ghost.piece)} white={(ghost.piece & BLACK) === 0} />
        </div>
      )}

      {promotion && (
        <div role="dialog" aria-label="Promote to" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(4,14,10,0.55)", borderRadius: 14 }}>
          <div style={{ display: "flex", gap: 10, padding: 12, borderRadius: 16, background: "#0f2a22", border: "1px solid #f2b134" }}>
            {[5, 4, 3, 2].map((t) => {
              const m = promotion.find((x) => x.promotion === t)!;
              const kind = KINDS[t]!;
              return (
                <button key={t} type="button" className="ojk-btn" aria-label={`Promote to a ${PIECE_NAMES[kind]}`} onClick={() => { setPromotion(null); onMove(m); }} style={{ width: 64, height: 64, borderRadius: 12, border: 0, background: look.light, cursor: "pointer", padding: 4 }}>
                  <PieceIcon kind={kind} white={pos.turn === "w"} />
                </button>
              );
            })}
            <button type="button" className="ojk-btn" aria-label="Cancel" onClick={() => setPromotion(null)} style={{ width: 40, border: 0, background: "transparent", color: "#f4efe0", fontSize: 20, cursor: "pointer" }}>
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function coord(where: "top" | "bottom", color: string) {
  return {
    position: "absolute" as const,
    ...(where === "top" ? { top: "4%", left: "6%" } : { bottom: "3%", right: "6%" }),
    fontSize: "clamp(8px, 1.6cqw, 12px)",
    fontWeight: 700,
    color,
    pointerEvents: "none" as const,
  };
}

