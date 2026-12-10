import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { INITIAL_MELD, checkTurn, isOwnTile, locate } from "@ourjong/rummy";
import type { Destination, Draft, RummyState, Tile } from "@ourjong/rummy";
import { GLASS_BG, GOLD_DEEP, GOLD_GRADIENT, INK, INK_DIM, LINE, SANS } from "../ui/theme";
import { RummyCoin, RummyTile } from "./RummyTile";
import type { TileMark } from "./RummyTile";
import { arrangeRack, clock } from "./model";

/** What the last player did, for the line under the table and the blue rings. */
export interface LastMove {
  readonly seat: number;
  readonly played: readonly number[];
  readonly text: string;
}

/**
 * The Rummy Tiles table (mockup "Rummy Tiles: the table and your rack"). The sets lie on the felt;
 * your rack sits in a glass tray underneath with the turn's buttons. Tiles move by dragging, or by
 * tapping a tile and then tapping where it goes, which also works from a keyboard.
 */
export function RummyTable({
  game,
  draft,
  me,
  hideRack = false,
  rackOrder,
  lastMove,
  deadline,
  timerMs,
  now,
  onMove,
  onSort,
  onUndo,
  onDraw,
  onDone,
  onMenu,
}: {
  game: RummyState;
  /** The working copy of this turn, when it is your turn; null while someone else plays. */
  draft: Draft | null;
  /** The seat whose rack is shown. */
  me: number;
  /** Pass & Play between turns: nobody's rack is on screen, and every seat is listed. */
  hideRack?: boolean;
  rackOrder: readonly number[];
  lastMove: LastMove | null;
  deadline: number | null;
  /** The whole length of a turn's clock. */
  timerMs: number;
  now: number;
  onMove: (tileId: number, to: Destination) => void;
  onSort: (by: "runs" | "groups") => void;
  onUndo: () => void;
  onDraw: () => void;
  onDone: () => void;
  onMenu: () => void;
}) {
  const myTurn = draft !== null && game.turn === me && !game.end;
  const table = draft?.table ?? game.table;
  const rack = hideRack ? [] : arrangeRack(draft?.rack ?? game.seats[me]!.rack, rackOrder);
  const check = myTurn && draft ? checkTurn(game, draft) : null;
  const startRack = new Set(game.seats[me]!.rack.map((t) => t.id));
  const lastPlayed = new Set(lastMove?.played ?? []);
  // The last move's blue rings and words stay until you start changing the table.
  const untouched = !myTurn || draft === null || draft.table === game.table;

  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => {
    if (!myTurn) setSelected(null);
  }, [myTurn]);

  /* ---------- Moving tiles ---------- */

  const movable = (tileId: number) => myTurn && (isOwnTile(game, tileId) || table.some((s) => s.tiles.some((t) => t.id === tileId)));
  const where = (tileId: number) => (draft ? locate(draft, tileId) : null);
  const move = (tileId: number, to: Destination) => {
    setSelected(null);
    onMove(tileId, to);
  };

  // Tap a tile, then tap where it goes. Tapping a tile in another set moves the selected one there.
  const tapTile = (tileId: number) => {
    if (!myTurn) return;
    if (selected === null || selected === tileId) {
      setSelected(selected === tileId ? null : tileId);
      return;
    }
    const target = where(tileId);
    const from = where(selected);
    if (target?.in === "set" && !(from?.in === "set" && from.setId === target.setId)) move(selected, { kind: "set", setId: target.setId });
    else if (target?.in === "rack" && from?.in === "set" && isOwnTile(game, selected)) move(selected, { kind: "rack" });
    else setSelected(tileId);
  };
  const tapPlace = (to: Destination) => {
    if (selected !== null) move(selected, to);
  };

  // Dragging: past a few pixels a press becomes a drag, and the drop lands on whatever
  // [data-drop] is under the finger.
  const drag = useRef<{ tileId: number; x: number; y: number; pointerId: number; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ tile: Tile; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const allTiles = [...rack, ...table.flatMap((s) => s.tiles)];

  const startDrag = (tile: Tile) => (event: ReactPointerEvent<HTMLElement>) => {
    if (!movable(tile.id) || event.button !== 0) return;
    drag.current = { tileId: tile.id, x: event.clientX, y: event.clientY, pointerId: event.pointerId, moved: false };
  };
  useEffect(() => {
    const onMoveEvt = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.moved = true;
      const tile = allTiles.find((t) => t.id === d.tileId);
      if (tile) setGhost({ tile, x: e.clientX, y: e.clientY });
    };
    const onUp = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointerId) return;
      drag.current = null;
      setGhost(null);
      if (!d.moved) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const drop = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-drop]")?.dataset.drop;
      if (!drop) return;
      if (drop === "rack") move(d.tileId, { kind: "rack" });
      else if (drop === "new") move(d.tileId, { kind: "new" });
      else if (drop.startsWith("set:")) move(d.tileId, { kind: "set", setId: drop.slice(4) });
    };
    const onCancel = () => {
      drag.current = null;
      setGhost(null);
    };
    window.addEventListener("pointermove", onMoveEvt);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMoveEvt);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  });

  const markOf = (tile: Tile): TileMark => {
    if (tile.id === selected) return "selected";
    if (draft && myTurn && startRack.has(tile.id) && !draft.rack.some((t) => t.id === tile.id)) return "new";
    return lastPlayed.has(tile.id) && untouched ? "last" : "none";
  };
  const tileProps = (tile: Tile) =>
    myTurn && movable(tile.id)
      ? {
          onPointerDown: startDrag(tile),
          onClick: () => {
            if (!suppressClick.current) tapTile(tile.id);
          },
          draggable: true,
          dragging: ghost?.tile.id === tile.id,
        }
      : {};

  /* ---------- Layout ---------- */

  const remainingMs = deadline !== null ? deadline - now : null;
  const status = game.end
    ? "The round is over"
    : !myTurn
      ? `${game.seats[game.turn]!.name} is playing…`
      : [
          "Your turn",
          game.seats[me]!.melded ? "first meld done" : `first meld ${check!.meldPoints} of ${INITIAL_MELD}`,
          check!.message,
        ].join(" · ");

  return (
    <main
      className="rt-root"
      aria-label="Rummy Tiles"
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        background: "radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%), #12382d",
        color: INK,
        fontFamily: SANS,
        boxSizing: "border-box",
        padding:
          "max(14px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <style>{RUMMY_CSS}</style>

      {/* Who's at the table, the pool and the clock. */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <RummyCoin onClick={onMenu} label="Rummy menu" size={48} />
        <ul aria-label="Players" style={{ display: "flex", gap: 8, flexWrap: "wrap", listStyle: "none", margin: 0, padding: 0 }}>
          {game.seats.map((seat, i) =>
            i === me && !hideRack ? null : (
              <li
                key={i}
                aria-current={game.turn === i ? "true" : undefined}
                className="rt-pill"
                style={{
                  ...pill,
                  border: game.turn === i ? `1.5px solid ${GOLD_DEEP}` : pill.border,
                  boxShadow: game.turn === i ? "0 0 0 3px rgba(242,177,52,0.18)" : undefined,
                }}
              >
                <span className="rt-pill-name" style={{ fontSize: 15, fontWeight: 600, maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {seat.name.split(" · ")[0]}
                  {seat.name.includes(" · ") && <span className="rt-pill-level"> · {seat.name.split(" · ")[1]}</span>}
                </span>
                <span style={countChip} aria-label={`${seat.rack.length} tiles`}>
                  {seat.rack.length}
                  <span className="rt-pill-level"> tile{seat.rack.length === 1 ? "" : "s"}</span>
                </span>
              </li>
            ),
          )}
        </ul>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 14, color: INK_DIM }}>Pool {game.pool.length}</span>
        {remainingMs !== null && myTurn && <TimerRing remainingMs={remainingMs} totalMs={timerMs} />}
      </div>

      {/* The table. */}
      <section
        aria-label="The table"
        className="rt-table"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          borderRadius: 22,
          background: "rgba(0,0,0,0.16)",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08), inset 0 10px 40px rgba(0,0,0,0.25)",
          padding: "16px 18px",
          display: "flex",
          flexWrap: "wrap",
          alignContent: "flex-start",
          gap: "14px 22px",
        }}
      >
        {table.length === 0 && !myTurn && <p style={{ margin: "auto", color: INK_DIM, fontSize: 15 }}>The table is empty. The first meld needs {INITIAL_MELD} points.</p>}
        {table.map((set) => {
          const problem = check?.problems.get(set.id);
          return (
            <div key={set.id} style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
              <div
                role="group"
                aria-label={problem ? `Set: ${problem}` : "Set"}
                data-drop={`set:${set.id}`}
                tabIndex={myTurn && selected !== null ? 0 : -1}
                onClick={(e) => {
                  if (e.target === e.currentTarget) tapPlace({ kind: "set", setId: set.id });
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
                    e.preventDefault();
                    tapPlace({ kind: "set", setId: set.id });
                  }
                }}
                className={selected !== null ? "rt-target" : undefined}
                style={{
                  display: "flex",
                  gap: 3,
                  padding: 6,
                  borderRadius: 10,
                  outline: problem ? "2px dashed #f87171" : undefined,
                  outlineOffset: 2,
                  cursor: selected !== null ? "pointer" : undefined,
                }}
              >
                {set.tiles.map((tile) => (
                  <RummyTile key={tile.id} tile={tile} mark={markOf(tile)} {...tileProps(tile)} />
                ))}
              </div>
              {problem && <span style={{ fontSize: 12, color: "#fecaca" }}>{problem}</span>}
            </div>
          );
        })}
        {myTurn && (
          <button
            type="button"
            data-drop="new"
            className="ojk-btn rt-new"
            onClick={() => tapPlace({ kind: "new" })}
            aria-label={selected !== null ? "Start a new set with the selected tile" : "New set: drag a tile here, or select one first"}
            style={{
              alignSelf: "flex-start",
              minWidth: "calc(var(--rt) * 3)",
              height: "calc(var(--rt) * 1.35 + 12px)",
              borderRadius: 10,
              border: `2px dashed ${selected !== null ? GOLD_DEEP : "rgba(244,239,224,0.28)"}`,
              background: "transparent",
              color: selected !== null ? GOLD_DEEP : INK_DIM,
              fontFamily: SANS,
              fontSize: 14,
              padding: "0 14px",
              cursor: "pointer",
            }}
          >
            + New set
          </button>
        )}
      </section>

      <p aria-live="polite" style={{ margin: "-4px 4px 0", fontSize: 13, color: INK_DIM, minHeight: 18 }}>
        {lastMove && untouched ? lastMove.text : ""}
      </p>

      {/* Your rack. */}
      <section
        aria-label="Your rack"
        style={{
          background: GLASS_BG,
          border: `1px solid ${LINE}`,
          borderRadius: 18,
          padding: "12px 16px",
          display: "flex",
          gap: 16,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div
          className="rt-rack"
          data-drop="rack"
          onClick={(e) => {
            if (e.target === e.currentTarget && selected !== null && where(selected)?.in === "set") tapPlace({ kind: "rack" });
          }}
          style={{ flex: "1 1 420px", display: "flex", flexWrap: "wrap", gap: 4, minHeight: "calc(var(--rr) * 1.35)", ["--rt" as string]: "var(--rr)" }}
        >
          {rack.map((tile) => (
            <RummyTile key={tile.id} tile={tile} mark={markOf(tile)} {...tileProps(tile)} />
          ))}
          {rack.length === 0 && <span style={{ color: INK_DIM, alignSelf: "center" }}>{hideRack ? "Racks are hidden while the bots play" : "Rack empty"}</span>}
        </div>
        <div style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-end" }}>
          <span role="status" style={{ fontSize: 13, color: check?.ok ? "#bbf7d0" : INK_DIM, textAlign: "right" }}>
            {status}
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <PillButton onClick={() => onSort("groups")} label="Sort by number: 7 7 7">
              Sort 7 7 7
            </PillButton>
            <PillButton onClick={() => onSort("runs")} label="Sort by colour: 7 8 9">
              Sort 7 8 9
            </PillButton>
            <PillButton onClick={onUndo} disabled={!myTurn}>
              Undo turn
            </PillButton>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <PillButton onClick={onDraw} disabled={!myTurn} tall>
              {game.pool.length > 0 ? "Draw a tile" : "Pass"}
            </PillButton>
            <button
              type="button"
              className="ojk-btn"
              onClick={onDone}
              disabled={!check?.ok}
              aria-label={check?.ok ? "Done" : "Done, when every set on the table is complete"}
              style={
                check?.ok
                  ? { height: 52, padding: "0 30px", borderRadius: 999, border: 0, background: GOLD_GRADIENT, color: "#3a2400", fontFamily: SANS, fontSize: 17, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 0 #9a6410, 0 8px 18px rgba(0,0,0,0.35)" }
                  : { height: 52, padding: "0 30px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.06)", color: "rgba(244,239,224,0.6)", fontFamily: SANS, fontSize: 17, fontWeight: 700, opacity: 1 }
              }
            >
              Done
            </button>
          </div>
        </div>
      </section>

      {ghost && (
        <div aria-hidden="true" style={{ position: "fixed", left: ghost.x, top: ghost.y, transform: "translate(-50%, -60%) rotate(-4deg)", pointerEvents: "none", zIndex: 30, ["--rt" as string]: "var(--rr)" }}>
          <RummyTile tile={ghost.tile} style={{ boxShadow: "0 0 0 2px #f2b134, 0 14px 28px rgba(0,0,0,0.45)" }} />
        </div>
      )}
    </main>
  );
}

function TimerRing({ remainingMs, totalMs }: { remainingMs: number; totalMs: number }) {
  const share = Math.max(0, Math.min(1, remainingMs / totalMs));
  const low = remainingMs < 10_000;
  return (
    <div
      role="timer"
      aria-label={`${Math.max(0, Math.ceil(remainingMs / 1000))} seconds left`}
      style={{ width: 56, height: 56, borderRadius: "50%", background: `conic-gradient(${low ? "#f87171" : GOLD_DEEP} 0 ${share * 100}%, rgba(255,255,255,0.12) ${share * 100}% 100%)`, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}
    >
      <span style={{ width: 44, height: 44, borderRadius: "50%", background: "#0f3d2e", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 700 }}>{clock(remainingMs)}</span>
    </div>
  );
}

function PillButton({ children, onClick, disabled, label, tall }: { children: ReactNode; onClick: () => void; disabled?: boolean; label?: string; tall?: boolean }) {
  return (
    <button
      type="button"
      className="ojk-btn"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      style={{
        background: "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.02))",
        border: "1px solid rgba(255,255,255,0.16)",
        color: INK,
        borderRadius: 999,
        height: tall ? 52 : 44,
        padding: "0 18px",
        fontFamily: SANS,
        fontSize: tall ? 16 : 14,
        fontWeight: 500,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

const pill: CSSProperties = {
  background: "linear-gradient(180deg, rgba(20,40,34,0.82), rgba(8,20,16,0.82))",
  border: "1px solid rgba(255,255,255,0.10)",
  borderRadius: 18,
  height: 48,
  padding: "0 14px",
  display: "flex",
  alignItems: "center",
  gap: 10,
  boxSizing: "border-box",
};

const countChip: CSSProperties = {
  height: 26,
  minWidth: 26,
  padding: "0 8px",
  borderRadius: 999,
  background: "rgba(0,0,0,0.3)",
  fontSize: 13,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  whiteSpace: "nowrap",
};

/** Tile sizes follow the screen: the table's a little smaller than the rack's. */
const RUMMY_CSS = `
.rt-root { --rt: clamp(26px, min(3.2vw, 5.2vh), 42px); --rr: clamp(30px, min(3.6vw, 6vh), 46px); }
@media (max-width: 600px) {
  .rt-root { --rt: clamp(22px, 6.6vw, 30px); --rr: clamp(24px, 7.4vw, 34px); }
  .rt-pill { height: 38px !important; padding: 0 10px !important; gap: 6px !important; }
  .rt-pill-name { font-size: 13px !important; max-width: 96px !important; }
  .rt-pill-level { display: none; }
}
.rt-tile:focus-visible { outline: 2px solid #ffe3a1; outline-offset: 3px; }
.rt-target:hover { background: rgba(242,177,52,0.08); }
.rt-table { scrollbar-width: thin; }
@media (prefers-reduced-motion: reduce) { .rt-tile { transition: none !important; } }
`;
