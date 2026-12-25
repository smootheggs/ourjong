import type { ReactNode } from "react";
import { CHESS_BOARDS } from "../chess/boardStyles";
import { CHESS_PIECE_SETS, PieceIcon } from "../chess/Pieces";
import type { ChessBoardStyle } from "../chess/boardStyles";
import { GO_BOARDS } from "../go/boardStyles";
import type { GoBoardStyle } from "../go/boardStyles";
import { updateSettings, useSettings } from "../settings";
import { MenuToggle } from "./GameMenu";
import { Panel, PanelButton } from "./Panel";
import { GOLD_DEEP, INK, LINE } from "./theme";

/**
 * The board options for chess or Go, as a card over the menu or the table: the board's look (each
 * shown as a small corner of the board) and what is printed on it. Changes apply at once and are
 * saved with the other settings.
 */
const GAME_LABEL = { chess: "Chess", go: "Go", xiangqi: "Xiangqi", shogi: "Shogi", othello: "Othello", checkers: "Checkers" } as const;
const GAME_GLYPH = { chess: "♞", go: "碁", xiangqi: "象", shogi: "将", othello: "◐", checkers: "◉" } as const;

export function BoardOptions({ game, onClose }: { game: keyof typeof GAME_LABEL; onClose: () => void }) {
  const s = useSettings();
  // Xiangqi and shogi are played on the same woods as Go, each with a choice of its own.
  const wood = game === "xiangqi" ? s.xiangqiBoard : game === "shogi" ? s.shogiBoard : s.goBoard;
  const setWood = (id: GoBoardStyle["id"]) => updateSettings(game === "xiangqi" ? { xiangqiBoard: id } : game === "shogi" ? { shogiBoard: id } : { goBoard: id });
  return (
    <Panel
      label={`${GAME_LABEL[game]} board options`}
      glyph={GAME_GLYPH[game]}
      title="Board"
      subtitle="Changes show at once, at every table"
      onDismiss={onClose}
      actions={<PanelButton onClick={onClose}>Done</PanelButton>}
    >
      {game !== "othello" && game !== "checkers" && (
        <div role="radiogroup" aria-label="Board style" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, width: "100%" }}>
          {game === "chess"
            ? CHESS_BOARDS.map((b) => (
                <Swatch key={b.id} label={b.label} selected={s.chessBoard === b.id} onPick={() => updateSettings({ chessBoard: b.id })}>
                  <ChessCorner look={b} />
                </Swatch>
              ))
            : GO_BOARDS.map((b) => (
                <Swatch key={b.id} label={b.label} selected={wood === b.id} onPick={() => setWood(b.id)}>
                  <GoCorner look={b} />
                </Swatch>
              ))}
        </div>
      )}
      {game === "chess" && (
        <div role="radiogroup" aria-label="Pieces" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, width: "100%" }}>
          {CHESS_PIECE_SETS.map((p) => (
            <Swatch key={p.id} label={p.label} selected={s.chessPieces === p.id} onPick={() => updateSettings({ chessPieces: p.id })}>
              <span
                aria-hidden="true"
                style={{
                  display: "flex",
                  flex: "none",
                  width: 52,
                  height: 30,
                  borderRadius: 8,
                  background: "rgba(var(--th-hi-rgb, 255,255,255), 0.08)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PieceIcon kind="q" white set={p.id} size={26} />
                <PieceIcon kind="n" white={false} set={p.id} size={26} />
              </span>
            </Swatch>
          ))}
        </div>
      )}
      <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 2, textAlign: "left" }}>
        {game === "othello" || game === "checkers" ? (
          <>
            <MenuToggle label={game === "othello" ? "Coordinates (a–h, 1–8)" : "Square numbers (1–32)"} checked={s.chessCoords} onChange={(chessCoords) => updateSettings({ chessCoords })} />
            <MenuToggle label="Dots where you can move" checked={s.chessDots} onChange={(chessDots) => updateSettings({ chessDots })} />
          </>
        ) : game === "chess" ? (
          <>
            <MenuToggle label="Coordinates (a–h, 1–8)" checked={s.chessCoords} onChange={(chessCoords) => updateSettings({ chessCoords })} />
            <MenuToggle label="Dots where a piece can go" checked={s.chessDots} onChange={(chessDots) => updateSettings({ chessDots })} />
          </>
        ) : game === "go" ? (
          <MenuToggle label="Coordinates (A–T, 1–19)" checked={s.goCoords} onChange={(goCoords) => updateSettings({ goCoords })} />
        ) : game === "xiangqi" ? (
          <>
            <MenuToggle label="File numbers (一–九 and 1–9)" checked={s.xiangqiCoords} onChange={(xiangqiCoords) => updateSettings({ xiangqiCoords })} />
            <MenuToggle label="Moves in Chinese (炮二平五)" checked={s.xiangqiNotation === "chinese"} onChange={(on) => updateSettings({ xiangqiNotation: on ? "chinese" : "wxf" })} />
            <MenuToggle label="Dots where a piece can go" checked={s.chessDots} onChange={(chessDots) => updateSettings({ chessDots })} />
          </>
        ) : (
          <>
            <MenuToggle label="File and rank numbers (1–9, 一–九)" checked={s.shogiCoords} onChange={(shogiCoords) => updateSettings({ shogiCoords })} />
            <MenuToggle label="Dots where a piece can go" checked={s.chessDots} onChange={(chessDots) => updateSettings({ chessDots })} />
          </>
        )}
        <MenuToggle label="Board on the right when sideways" checked={s.boardSide === "right"} onChange={(right) => updateSettings({ boardSide: right ? "right" : "left" })} />
      </div>
    </Panel>
  );
}

function Swatch({ label, selected, onPick, children }: { label: string; selected: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      style={{
        minWidth: 0,
        padding: 6,
        borderRadius: 14,
        border: selected ? `2px solid ${GOLD_DEEP}` : `1px solid ${LINE}`,
        background: selected ? "rgba(242,177,52,0.12)" : "transparent",
        color: INK,
        font: "inherit",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 10,
        textAlign: "left",
      }}
    >
      {children}
      <span style={{ fontSize: 14, fontWeight: selected ? 700 : 500, color: selected ? GOLD_DEEP : INK }}>{label}</span>
    </button>
  );
}

/** A 3×3 corner of a chess board in this style. */
function ChessCorner({ look }: { look: ChessBoardStyle }) {
  return (
    <span
      aria-hidden="true"
      style={{ flex: "none", width: 44, height: 44, padding: 3, borderRadius: 7, background: look.frame, boxSizing: "border-box", display: "grid", gridTemplateColumns: "repeat(3, 1fr)" }}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} style={{ background: (Math.floor(i / 3) + i) % 2 === 0 ? look.light : look.dark }} />
      ))}
    </span>
  );
}

/** A corner of a Go board in this style, with a black and a white stone. */
function GoCorner({ look }: { look: GoBoardStyle }) {
  return (
    <svg aria-hidden="true" width={44} height={44} viewBox="0 0 44 44" style={{ flex: "none", borderRadius: 7, background: look.surface, boxShadow: `0 2px 0 ${look.rim}` }}>
      {[11, 22, 33].map((v) => (
        <g key={v} stroke={look.line} strokeWidth={1}>
          <line x1={11} y1={v} x2={44} y2={v} />
          <line x1={v} y1={11} x2={v} y2={44} />
        </g>
      ))}
      <circle cx={22} cy={22} r={5} fill="#1b1d22" />
      <circle cx={33} cy={33} r={5} fill="#f4efe0" stroke="#bdb59f" strokeWidth={0.8} />
    </svg>
  );
}
