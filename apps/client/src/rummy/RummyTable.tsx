import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { INITIAL_MELD, checkTurn, isOwnTile, locate, planRack } from "@ourjong/rummy";
import type { Destination, Draft, RummyState, Tile } from "@ourjong/rummy";
import { GLASS_BG, GOLD_DEEP, GOLD_GRADIENT, INK, INK_DIM, LINE, SANS } from "../ui/theme";
import { QuickChat, ROUND_BUTTON } from "../ui/QuickChat";
import type { FloatingEmoji } from "../ui/QuickChat";
import { RummyCoin, RummyTile } from "./RummyTile";
import type { TileMark } from "./RummyTile";
import { arrangeRack, clock } from "./model";
import { RACK_CONTROLS, SIDE_CONTROLS, fitRack, fitTable, rummySizes } from "./sizing";
import { OVERLAY_CSS } from "../ui/overlay";

/** What the last player did, for the line under the table and the blue rings. */
export interface LastMove {
  readonly seat: number;
  readonly played: readonly number[];
  readonly text: string;
}

export type RackSort = "runs" | "groups" | null;

/**
 * The Rummy Tiles table (mockup "Rummy Tiles: the table and your rack"). The sets lie on the felt;
 * your rack sits in a glass tray underneath with the turn's buttons.
 *
 * Moving tiles, three ways that mix freely:
 *  - Drag a tile (or, if it's selected, every selected tile) onto a set, onto bare felt for a new
 *    set, onto the "New set" strip that appears over the rack while dragging, or back to the rack.
 *  - Tap tiles to select several, then use the bar over the rack: New set, Back to rack, Clear;
 *    or tap any tile of another set to drop the selection there.
 *  - After Sort 7 7 7 or Sort 7 8 9, the sets your rack already holds are framed in gold with a
 *    Play button that lays the whole set down at once.
 */
export function RummyTable({
  game,
  draft,
  me,
  hideRack = false,
  rackOrder,
  sortBy,
  lastMove,
  deadline,
  timerMs,
  now,
  emojis,
  onMove,
  onSort,
  onUndo,
  onTidy,
  notice = null,
  onDraw,
  onDone,
  onMenu,
  onBubble,
  onEmoji,
  onEmojiDone,
}: {
  game: RummyState;
  /** The working copy of this turn, when it is your turn; null while someone else plays. */
  draft: Draft | null;
  /** The seat whose rack is shown. */
  me: number;
  /** Pass & Play between turns: nobody's rack is on screen, and every seat is listed. */
  hideRack?: boolean;
  rackOrder: readonly number[];
  /** How the rack is laid out: framed sets by number or by colour, or as dealt. */
  sortBy: RackSort;
  lastMove: LastMove | null;
  deadline: number | null;
  /** The whole length of a turn's clock. */
  timerMs: number;
  now: number;
  /** Quick-chat emoji floating over a seat. */
  emojis: Partial<Record<number, FloatingEmoji>>;
  onMove: (tileIds: readonly number[], to: Destination) => void;
  onSort: (by: "runs" | "groups") => void;
  onUndo: () => void;
  /** Bring loose tiles together into sets (see tidyTable). */
  onTidy: () => void;
  /** A short message for the status line (what Tidy did), shown for a moment. */
  notice?: string | null;
  onDraw: () => void;
  onDone: () => void;
  onMenu: () => void;
  /** Inside the app on Android: float the table in a bubble over other apps (absent elsewhere). */
  onBubble?: () => void;
  onEmoji: (emoji: string) => void;
  onEmojiDone: (seat: number) => void;
}) {
  const myTurn = draft !== null && game.turn === me && !game.end;
  const table = draft?.table ?? game.table;
  const rackTiles = hideRack ? [] : (draft?.rack ?? game.seats[me]!.rack);
  const check = myTurn && draft ? checkTurn(game, draft) : null;
  const startRack = new Set(game.seats[me]!.rack.map((t) => t.id));
  const lastPlayed = new Set(lastMove?.played ?? []);
  // The last move's blue rings and words stay until you start changing the table.
  const untouched = !myTurn || draft === null || draft.table === game.table;
  const canTidy = myTurn && (check?.problems.size ?? 0) > 0;

  // Tile sizes follow the space on screen (see sizing.ts), measured rather than guessed from vw/vh.
  // The space is read from a hidden box with the upright layout's padding, never from the root's own
  // padding: that padding is slimmer on its side, so measuring it made a window near the threshold
  // flip between the two layouts every frame (the flicker in a pop-up window or bubble, 2.18.1).
  const rootRef = useRef<HTMLElement | null>(null);
  const spaceRef = useRef<HTMLDivElement | null>(null);
  const [space, setSpace] = useState<{ w: number; h: number }>(() => ({ w: typeof window === "undefined" ? 800 : window.innerWidth, h: typeof window === "undefined" ? 1280 : window.innerHeight }));
  useLayoutEffect(() => {
    const el = spaceRef.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth + 32;
      const h = el.clientHeight;
      setSpace((old) => (Math.abs(old.w - w) < 0.5 && Math.abs(old.h - h) < 0.5 ? old : { w, h }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const sizes = rummySizes(space.w, space.h);
  const layout = sizes.layout;

  // The table's tiles fill the table: big while it's empty, smaller as sets pile up.
  const tableRef = useRef<HTMLElement | null>(null);
  const [tableBox, setTableBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return undefined;
    const measure = () => setTableBox((old) => (old && Math.abs(old.w - el.clientWidth) < 1 && Math.abs(old.h - el.clientHeight) < 1 ? old : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [layout]);
  const tableTile = tableBox
    ? fitTable(
        table.map((st) => st.tiles.length),
        tableBox.w,
        tableBox.h,
        sizes.tableMin,
        sizes.tableMax,
        myTurn,
        check?.problems.size ?? 0,
      )
    : sizes.tableMin;

  const [selected, setSelected] = useState<readonly number[]>([]);
  useEffect(() => {
    if (!myTurn) setSelected([]);
  }, [myTurn]);

  /* ---------- Moving tiles ---------- */

  const onTable = (tileId: number) => table.some((s) => s.tiles.some((t) => t.id === tileId));
  const movable = (tileId: number) => myTurn && (isOwnTile(game, tileId) || onTable(tileId));
  const where = (tileId: number) => (draft ? locate(draft, tileId) : null);
  const canGoToRack = (ids: readonly number[]) => ids.length > 0 && ids.every((id) => isOwnTile(game, id) && where(id)?.in === "set");
  const move = (ids: readonly number[], to: Destination) => {
    setSelected([]);
    onMove(ids, to);
  };

  // A tap selects or unselects a tile; with tiles selected, a tap on a tile in some other set
  // drops the selection into that set.
  const tapTile = (tileId: number) => {
    if (!myTurn) return;
    if (selected.includes(tileId)) {
      setSelected(selected.filter((id) => id !== tileId));
      return;
    }
    const target = where(tileId);
    if (selected.length > 0 && target?.in === "set") {
      const fromThisSet = selected.some((id) => {
        const w = where(id);
        return w?.in === "set" && w.setId === target.setId;
      });
      if (!fromThisSet) {
        move(selected, { kind: "set", setId: target.setId });
        return;
      }
    }
    setSelected([...selected, tileId]);
  };
  const tapPlace = (to: Destination) => {
    if (selected.length > 0) move(selected, to);
  };

  // Dragging: past a few pixels a press becomes a drag, and the drop lands on whatever
  // [data-drop] is under the finger. Dragging a selected tile carries the whole selection.
  const drag = useRef<{ ids: readonly number[]; lead: number; x: number; y: number; pointerId: number; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ tile: Tile; count: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const allTiles = [...rackTiles, ...table.flatMap((s) => s.tiles)];

  const startDrag = (tile: Tile) => (event: ReactPointerEvent<HTMLElement>) => {
    if (!movable(tile.id) || event.button !== 0) return;
    const ids = selected.includes(tile.id) ? [tile.id, ...selected.filter((id) => id !== tile.id)] : [tile.id];
    drag.current = { ids, lead: tile.id, x: event.clientX, y: event.clientY, pointerId: event.pointerId, moved: false };
  };
  useEffect(() => {
    const onMoveEvt = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.moved = true;
      const tile = allTiles.find((t) => t.id === d.lead);
      if (tile) setGhost({ tile, count: d.ids.length, x: e.clientX, y: e.clientY });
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
      if (drop === "rack") move(d.ids, { kind: "rack" });
      else if (drop === "new") move(d.ids, { kind: "new" });
      else if (drop.startsWith("set:")) move(d.ids, { kind: "set", setId: drop.slice(4) });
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

  const dragging = (id: number) => ghost !== null && (drag.current?.ids.includes(id) ?? false);
  const markOf = (tile: Tile): TileMark => {
    if (selected.includes(tile.id)) return "selected";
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
          dragging: dragging(tile.id),
        }
      : {};
  const tileOf = (tile: Tile) => <RummyTile key={tile.id} tile={tile} mark={markOf(tile)} {...tileProps(tile)} />;

  /* ---------- The rack's layout ---------- */

  const plan = sortBy ? planRack(rackTiles, sortBy) : null;
  const plainRack = plan ? [] : arrangeRack(rackTiles, rackOrder);
  // Upright and on a tablet's side, the rack wraps; its tiles shrink (to a point) so it never takes
  // more than about a third of the screen from the table.
  const rackItems = plan
    ? [
        ...plan.sets.map((set) => ({ tiles: set.length, framed: true, badge: myTurn })),
        ...plan.pairs.map((pair) => ({ tiles: pair.length, framed: true, badge: false })),
        ...plan.rest.map(() => ({ tiles: 1, framed: false, badge: false })),
      ]
    : plainRack.map(() => ({ tiles: 1, framed: false, badge: false }));
  const rackWidth = space.w - 32 - 32 - (layout === "wide" ? RACK_CONTROLS + 16 : 0);
  const rackTile = layout === "side" ? sizes.rack : fitRack(rackItems, rackWidth, space.h * (layout === "wide" ? 0.27 : space.h < 760 ? 0.27 : 0.3), Math.min(30, sizes.rack), sizes.rack);

  /* ---------- Layout ---------- */

  const remainingMs = deadline !== null ? deadline - now : null;
  const status = game.end
    ? "The round is over"
    : !myTurn
      ? `${game.seats[game.turn]!.name} is playing…`
      : ["Your turn", game.seats[me]!.melded ? null : `first meld ${check!.meldPoints} of ${INITIAL_MELD}`, check!.message].filter(Boolean).join(" · ");

  const sortLabel = { groups: "Sort by number and frame the groups: 7 7 7", runs: "Sort by colour and frame the runs: 7 8 9" } as const;
  const side = layout === "side";
  const statusText = notice ?? status;
  const statusLine = (
    <span
      role="status"
      style={{
        fontSize: side ? 12 : 13,
        lineHeight: 1.35,
        color: notice ? "var(--th-gold-soft, #ffe3a1)" : check?.ok ? "var(--th-ok, #bbf7d0)" : INK_DIM,
        textAlign: layout === "wide" ? "right" : "left",
        ...(side ? { display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" } : null),
      }}
    >
      <span className="rt-pool-inline">Pool {game.pool.length} · </span>
      {statusText}
    </span>
  );
  const drawButton = (
    <button
      type="button"
      className="ourjong-btn ourjong-btn-pass"
      onClick={onDraw}
      disabled={!myTurn}
      aria-label={game.pool.length > 0 ? "Draw a tile" : "Pass"}
      style={{ flex: "1 1 0", minWidth: 0, ...(side ? { minHeight: 40, height: 40 } : null) }}
    >
      {game.pool.length > 0 ? (side ? "Draw" : "Draw a tile") : "Pass"}
    </button>
  );
  const doneButton = (
    <button
      type="button"
      className="ourjong-btn ourjong-btn-next"
      onClick={onDone}
      disabled={!check?.ok}
      aria-label={check?.ok ? "Done" : "Done, when every set on the table is complete"}
      style={{ flex: "1 1 0", minWidth: 0, ...(side ? { minHeight: 44, height: 44 } : null) }}
    >
      Done
    </button>
  );
  const small = [
    <PillButton key="groups" compact={side} onClick={() => onSort("groups")} label={sortLabel.groups} pressed={sortBy === "groups"}>
      Sort 777
    </PillButton>,
    <PillButton key="runs" compact={side} onClick={() => onSort("runs")} label={sortLabel.runs} pressed={sortBy === "runs"}>
      Sort 789
    </PillButton>,
    <PillButton key="tidy" compact={side} onClick={onTidy} disabled={!canTidy} label="Tidy the table: bring loose tiles together into sets, and split runs that have a tile too many">
      Tidy
    </PillButton>,
    <PillButton key="undo" compact={side} onClick={onUndo} disabled={!myTurn} label="Undo turn">
      Undo
    </PillButton>,
  ];
  const controls = side ? (
    <aside aria-label="Turn" style={{ flex: `0 0 ${SIDE_CONTROLS}px`, minHeight: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      {statusLine}
      <div style={{ flex: 1, minHeight: 4 }} />
      {small}
      {drawButton}
      {doneButton}
    </aside>
  ) : (
    <div style={{ flex: layout === "wide" ? `0 0 ${RACK_CONTROLS}px` : "none", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      {statusLine}
      <div className="rt-controls" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
        {small}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        {drawButton}
        {doneButton}
      </div>
    </div>
  );
  const lastLine = (
    <p aria-live="polite" style={{ margin: "-4px 4px 0", fontSize: 13, color: INK_DIM, minHeight: 18, flex: "none" }}>
      {lastMove && untouched ? lastMove.text : ""}
    </p>
  );

  const tableSection = (
    <>
      {/* The table. Bare felt takes a dropped tile as a new set. */}
      <section
        ref={tableRef}
        aria-label="The table"
        className="rt-table"
        data-drop={myTurn ? "new" : undefined}
        style={{
          ["--rt" as string]: `${tableTile}px`,
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          borderRadius: 22,
          background: ghost ? "rgba(242,177,52,0.06)" : "rgba(var(--th-lo-rgb, 0,0,0), 0.16)",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08), inset 0 10px 40px rgba(var(--th-lo-rgb, 0,0,0), 0.25)",
          padding: "16px 18px",
          display: "flex",
          flexWrap: "wrap",
          alignContent: "flex-start",
          gap: "14px 22px",
          position: "relative",
          transition: "background 160ms ease",
        }}
      >
        {table.length === 0 && (
          <p
            aria-hidden={myTurn ? "true" : undefined}
            style={{
              order: 1,
              flexBasis: "100%",
              margin: "auto 0",
              padding: "0 8px",
              textAlign: "center",
              color: "rgba(var(--th-ink-rgb, 244,239,224), 0.5)",
              fontSize: 15,
              lineHeight: 1.5,
              pointerEvents: "none",
            }}
          >
            {myTurn ? `Drag tiles here, or tap them and then "Make a new set". Your first meld needs ${INITIAL_MELD} points.` : `The table is empty. The first meld needs ${INITIAL_MELD} points.`}
          </p>
        )}
        {table.map((set) => {
          const problem = check?.problems.get(set.id);
          const targetable = selected.length > 0 && !selected.some((id) => set.tiles.some((t) => t.id === id));
          return (
            <div key={set.id} style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
              <div
                role="group"
                aria-label={problem ? `Set: ${problem}` : "Set"}
                data-drop={`set:${set.id}`}
                tabIndex={targetable ? 0 : -1}
                onClick={(e) => {
                  if (e.target === e.currentTarget && targetable) tapPlace({ kind: "set", setId: set.id });
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && targetable) {
                    e.preventDefault();
                    tapPlace({ kind: "set", setId: set.id });
                  }
                }}
                className={targetable ? "rt-target" : undefined}
                style={{
                  display: "flex",
                  gap: 3,
                  padding: 6,
                  borderRadius: 10,
                  outline: problem ? "2px dashed #f87171" : targetable ? "1.5px dashed rgba(242,177,52,0.45)" : undefined,
                  outlineOffset: 2,
                  cursor: targetable ? "pointer" : undefined,
                }}
              >
                {set.tiles.map(tileOf)}
              </div>
              {problem && <span style={{ fontSize: 12, color: "var(--th-danger, #fecaca)" }}>{problem}</span>}
            </div>
          );
        })}
        {myTurn && (
          <button
            type="button"
            data-drop="new"
            className="ojk-btn rt-new"
            onClick={() => tapPlace({ kind: "new" })}
            aria-label={selected.length > 0 ? "Put the selected tiles in a new set" : "New set: drag tiles here or onto any bare felt"}
            style={{
              alignSelf: "flex-start",
              minWidth: "calc(var(--rt) * 3)",
              height: "calc(var(--rt) * 1.35 + 12px)",
              borderRadius: 10,
              border: `2px dashed ${selected.length > 0 ? GOLD_DEEP : "rgba(var(--th-ink-rgb, 244,239,224), 0.28)"}`,
              background: "transparent",
              color: selected.length > 0 ? GOLD_DEEP : INK_DIM,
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
    </>
  );
  const rackArea = (
    <>
      {/* Your rack, with the selection bar and the drag-time "new set" strip just above it. */}
      <div style={{ position: "relative" }}>
        {ghost && myTurn && (
          <div
            data-drop="new"
            className="rt-dock"
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: "calc(100% + 8px)",
              height: 64,
              borderRadius: 16,
              border: `2px dashed ${GOLD_DEEP}`,
              background: "var(--th-glass, rgba(10,30,24,0.85))",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--th-gold-soft, #ffe3a1)",
              fontSize: 15,
              fontWeight: 600,
              zIndex: 6,
            }}
          >
            Drop here for a new set
          </div>
        )}
        {selected.length > 0 && myTurn && !ghost && (
          <div
            role="toolbar"
            aria-label="Selected tiles"
            className="rt-selbar"
            style={{
              position: "absolute",
              left: "50%",
              bottom: "calc(100% + 8px)",
              transform: "translateX(-50%)",
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 8px 6px 16px",
              borderRadius: 999,
              background: "var(--th-glass, rgba(10,30,24,0.92))",
              border: `1px solid ${GOLD_DEEP}`,
              boxShadow: "0 10px 30px rgba(var(--th-lo-rgb, 0,0,0), 0.45)",
              zIndex: 6,
              whiteSpace: "nowrap",
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 600 }}>{selected.length} selected</span>
            <button type="button" className="ojk-btn" onClick={() => tapPlace({ kind: "new" })} style={barButton(true)}>
              Make a new set
            </button>
            {canGoToRack(selected) && (
              <button type="button" className="ojk-btn" onClick={() => tapPlace({ kind: "rack" })} style={barButton(false)}>
                Back to rack
              </button>
            )}
            <button type="button" className="ojk-btn" onClick={() => setSelected([])} style={barButton(false)} aria-label="Clear the selection">
              Clear
            </button>
          </div>
        )}
        {emojis[me] && !hideRack && (
          <span key={emojis[me]!.id} className="rt-emoji" aria-hidden="true" style={{ ...emojiFloat, left: 48, bottom: "calc(100% + 6px)" }} onAnimationEnd={() => onEmojiDone(me)}>
            {emojis[me]!.emoji}
          </span>
        )}

        <section
          aria-label="Your rack"
          className="rt-rack-card"
          style={{
            background: GLASS_BG,
            border: `1px solid ${LINE}`,
            borderRadius: 18,
            padding: layout === "side" ? "8px 10px" : "12px 16px",
            display: "flex",
            flexDirection: layout === "wide" ? "row" : "column",
            gap: layout === "wide" ? 16 : 10,
            alignItems: layout === "wide" ? "center" : "stretch",
          }}
        >
          <div
            className="rt-rack"
            data-drop="rack"
            onClick={(e) => {
              if (e.target === e.currentTarget && canGoToRack(selected)) tapPlace({ kind: "rack" });
            }}
            style={{
              flex: "1 1 auto",
              minWidth: 0,
              display: "flex",
              // On a phone on its side the rack is one row that scrolls sideways, so the table keeps its height.
              flexWrap: layout === "side" ? "nowrap" : "wrap",
              overflowX: layout === "side" ? "auto" : undefined,
              overflowY: layout === "side" ? "hidden" : undefined,
              alignItems: "flex-end",
              gap: "10px 6px",
              minHeight: "calc(var(--rr) * 1.35)",
              ["--rt" as string]: "var(--rr)",
            }}
          >
            {plan && (
              <>
                {plan.sets.map((set) => (
                  <RackCluster
                    key={set.map((t) => t.id).join("-")}
                    kind="set"
                    onPlay={
                      myTurn
                        ? () =>
                            move(
                              set.map((t) => t.id),
                              { kind: "new" },
                            )
                        : undefined
                    }
                  >
                    {set.map(tileOf)}
                  </RackCluster>
                ))}
                {plan.pairs.map((pair) => (
                  <RackCluster key={pair.map((t) => t.id).join("-")} kind="pair">
                    {pair.map(tileOf)}
                  </RackCluster>
                ))}
                {plan.rest.map(tileOf)}
              </>
            )}
            {!plan && plainRack.map(tileOf)}
            {rackTiles.length === 0 && <span style={{ color: INK_DIM, alignSelf: "center" }}>{hideRack ? "Racks are hidden while the bots play" : "Rack empty"}</span>}
          </div>
          {layout !== "side" && controls}
        </section>
      </div>
    </>
  );

  return (
    <main
      ref={rootRef}
      className="rt-root"
      aria-label="Rummy Tiles"
      data-layout={layout}
      style={{
        ["--rt" as string]: `${tableTile}px`,
        ["--rr" as string]: `${rackTile}px`,
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        background: "var(--th-room, radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%)), var(--th-room-base, #12382d)",
        color: INK,
        fontFamily: SANS,
        boxSizing: "border-box",
        padding: side
          ? "max(8px, var(--safe-top)) max(12px, var(--safe-right)) max(8px, var(--safe-bottom)) max(12px, var(--safe-left))"
          : "max(14px, var(--safe-top)) max(16px, var(--safe-right)) max(14px, var(--safe-bottom)) max(16px, var(--safe-left))",
        display: "flex",
        flexDirection: "column",
        gap: side ? 8 : 12,
      }}
    >
      <style>{OVERLAY_CSS + RUMMY_CSS}</style>
      <div
        ref={spaceRef}
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "max(14px, var(--safe-top))",
          right: "max(16px, var(--safe-right))",
          bottom: "max(14px, var(--safe-bottom))",
          left: "max(16px, var(--safe-left))",
          visibility: "hidden",
          pointerEvents: "none",
        }}
      />

      {/* Who's at the table, the pool, the clock and quick chat. */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "none", position: "relative", zIndex: 5 }}>
        <RummyCoin onClick={onMenu} label="Rummy menu" size={layout === "side" ? 38 : 48} />
        <ul
          aria-label="Players"
          className="rt-players"
          style={{
            flex: "1 1 auto",
            minWidth: 0,
            display: "flex",
            gap: 8,
            listStyle: "none",
            margin: 0,
            padding: "4px 2px 40px",
            marginBottom: -36,
            overflowX: "auto",
            overflowY: "hidden",
            pointerEvents: "none",
          }}
        >
          {game.seats.map((seat, i) =>
            i === me && !hideRack ? null : (
              <li
                key={i}
                aria-current={game.turn === i ? "true" : undefined}
                className="rt-pill"
                style={{
                  ...pill,
                  flex: "none",
                  pointerEvents: "auto",
                  position: "relative",
                  border: game.turn === i ? `1.5px solid ${GOLD_DEEP}` : pill.border,
                  boxShadow: game.turn === i ? "0 0 0 3px rgba(242,177,52,0.18)" : undefined,
                }}
              >
                <span className="rt-pill-name" style={{ fontSize: 15, fontWeight: 600, maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {seat.name.split(" · ")[0]}
                  {seat.name.includes(" · ") && <span className="rt-pill-level"> · {seat.name.split(" · ")[1]}</span>}
                </span>
                <span className="rt-count" style={countChip} aria-label={`${seat.rack.length} tiles`}>
                  {seat.rack.length}
                  <span className="rt-pill-level">tile{seat.rack.length === 1 ? "" : "s"}</span>
                </span>
                {emojis[i] && (
                  <span key={emojis[i]!.id} className="rt-emoji" aria-hidden="true" style={{ ...emojiFloat, top: "calc(100% + 2px)" }} onAnimationEnd={() => onEmojiDone(i)}>
                    {emojis[i]!.emoji}
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
        <span className="rt-pool" style={{ ...countChip, flex: "none", height: 32, padding: "0 12px", fontSize: 14, color: INK }} aria-label={`${game.pool.length} tiles in the pool`}>
          Pool {game.pool.length}
        </span>
        {remainingMs !== null && myTurn && <TimerRing remainingMs={remainingMs} totalMs={timerMs} />}
        {onBubble && (
          <button
            type="button"
            className="ojk-btn"
            onClick={onBubble}
            aria-label="Float the table in a bubble"
            title="Bubble"
            style={{ ...ROUND_BUTTON, flex: "none", width: layout === "side" ? 38 : 48, height: layout === "side" ? 38 : 48 }}
          >
            <svg viewBox="0 0 24 24" width="54%" height="54%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="10" cy="13" r="7" />
              <circle cx="19" cy="5" r="2.5" />
            </svg>
          </button>
        )}
        <QuickChat onEmoji={onEmoji} size={layout === "side" ? 38 : 48} />
      </div>

      {side ? (
        <div style={{ flex: 1, minHeight: 0, display: "flex", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {tableSection}
            {rackArea}
          </div>
          {controls}
        </div>
      ) : (
        <>
          {tableSection}
          {lastLine}
          {rackArea}
        </>
      )}

      {ghost && (
        <div
          aria-hidden="true"
          style={{ position: "fixed", left: ghost.x, top: ghost.y, transform: "translate(-50%, -60%) rotate(-4deg)", pointerEvents: "none", zIndex: 30, ["--rt" as string]: "var(--rr)" }}
        >
          <RummyTile tile={ghost.tile} style={{ boxShadow: "0 0 0 2px var(--th-gold-deep, #f2b134), 0 14px 28px rgba(var(--th-lo-rgb, 0,0,0), 0.45)" }} />
          {ghost.count > 1 && (
            <span
              style={{
                position: "absolute",
                top: -10,
                right: -12,
                minWidth: 24,
                height: 24,
                borderRadius: 12,
                background: GOLD_GRADIENT,
                color: "#3a2400",
                fontSize: 13,
                fontWeight: 800,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "0 6px",
                boxShadow: "0 2px 6px rgba(var(--th-lo-rgb, 0,0,0), 0.4)",
              }}
            >
              {ghost.count}
            </span>
          )}
        </div>
      )}
    </main>
  );
}

/** A set (gold frame and a Play button) or a pair (a faint frame) that the rack's sort found. */
function RackCluster({ kind, onPlay, children }: { kind: "set" | "pair"; onPlay?: () => void; children: ReactNode }) {
  const set = kind === "set";
  return (
    <div
      role="group"
      aria-label={set ? "A set you could play" : "A pair: one tile short of a set"}
      style={{
        position: "relative",
        display: "flex",
        gap: 3,
        padding: set ? "5px 5px 5px" : 5,
        borderRadius: 12,
        background: set ? "rgba(242,177,52,0.14)" : "rgba(var(--th-hi-rgb, 255,255,255), 0.04)",
        boxShadow: set ? `inset 0 0 0 1.5px ${GOLD_DEEP}` : "inset 0 0 0 1px rgba(var(--th-ink-rgb, 244,239,224), 0.22)",
        marginTop: set && onPlay ? 14 : 0,
      }}
    >
      {children}
      {set && onPlay && (
        <button
          type="button"
          className="ojk-btn"
          onClick={onPlay}
          aria-label="Play this set on the table"
          style={{
            position: "absolute",
            top: -14,
            right: 6,
            height: 24,
            padding: "0 10px",
            borderRadius: 12,
            border: 0,
            background: GOLD_GRADIENT,
            color: "#3a2400",
            fontFamily: SANS,
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            boxShadow: "0 2px 6px rgba(var(--th-lo-rgb, 0,0,0), 0.35)",
          }}
        >
          Play ▲
        </button>
      )}
    </div>
  );
}

function TimerRing({ remainingMs, totalMs }: { remainingMs: number; totalMs: number }) {
  const share = Math.max(0, Math.min(1, remainingMs / totalMs));
  const low = remainingMs < 10_000;
  return (
    <div
      role="timer"
      aria-label={`${Math.max(0, Math.ceil(remainingMs / 1000))} seconds left`}
      style={{
        width: 56,
        height: 56,
        borderRadius: "50%",
        background: `conic-gradient(${low ? "#f87171" : GOLD_DEEP} 0 ${share * 100}%, rgba(var(--th-hi-rgb, 255,255,255), 0.12) ${share * 100}% 100%)`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flex: "none",
      }}
    >
      <span style={{ width: 44, height: 44, borderRadius: "50%", background: "#0f3d2e", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 700 }}>
        {clock(remainingMs)}
      </span>
    </div>
  );
}

function PillButton({
  children,
  onClick,
  disabled,
  label,
  pressed,
  compact = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  pressed?: boolean;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      className="ojk-btn"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      style={{
        background: pressed ? "rgba(242,177,52,0.16)" : "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.02))",
        border: `1px solid ${pressed ? GOLD_DEEP : "rgba(var(--th-hi-rgb, 255,255,255), 0.16)"}`,
        color: pressed ? "var(--th-gold-soft, #ffe3a1)" : INK,
        borderRadius: 999,
        height: compact ? 34 : 40,
        flex: compact ? "none" : "1 1 0",
        minWidth: 0,
        padding: "0 8px",
        fontFamily: SANS,
        fontSize: compact ? 13 : 14,
        fontWeight: 500,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

const barButton = (primary: boolean): CSSProperties => ({
  height: 38,
  padding: "0 14px",
  borderRadius: 999,
  border: primary ? 0 : "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.18)",
  background: primary ? GOLD_GRADIENT : "transparent",
  color: primary ? "#3a2400" : INK,
  fontFamily: SANS,
  fontSize: 14,
  fontWeight: primary ? 800 : 500,
  cursor: "pointer",
});

const emojiFloat: CSSProperties = {
  position: "absolute",
  left: "50%",
  zIndex: 20,
  fontSize: "2.6rem",
  lineHeight: 1,
  pointerEvents: "none",
  userSelect: "none",
  filter: "drop-shadow(0 4px 8px rgba(var(--th-lo-rgb, 0,0,0), 0.45))",
};

const pill: CSSProperties = {
  background: "linear-gradient(180deg, var(--th-glass, rgba(20,40,34,0.82)), var(--th-glass, rgba(8,20,16,0.82)))",
  border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.10)",
  borderRadius: 18,
  height: 48,
  padding: "0 14px",
  display: "flex",
  alignItems: "center",
  gap: 10,
  boxSizing: "border-box",
};

const countChip: CSSProperties = {
  gap: 3,
  height: 26,
  minWidth: 26,
  padding: "0 8px",
  borderRadius: 999,
  background: "rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
  fontSize: 13,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  whiteSpace: "nowrap",
};

/** Tile sizes follow the screen: the table's a little smaller than the rack's. */
const RUMMY_CSS = `
/* Tile sizes (--rt on the table, --rr in the rack) are set on .rt-root from sizing.ts. */
.rt-pool-inline { display: none; }
@media (max-width: 600px) { .rt-pool-inline { display: inline; } }
.rt-players { scrollbar-width: none; -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 20px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 20px), transparent); }
.rt-players::-webkit-scrollbar { display: none; }
.rt-rack-card .ourjong-btn { padding: 0 12px; letter-spacing: 0.03em; }
@media (max-width: 600px) {
  .rt-pill { height: 38px !important; padding: 0 6px 0 10px !important; gap: 6px !important; border-radius: 14px !important; }
  .rt-pill-name { font-size: 13px !important; max-width: 72px !important; }
  .rt-count { height: 24px !important; min-width: 24px !important; padding: 0 6px !important; }
  /* The pool moves from the crowded top bar to the rack's status line. */
  .rt-pool { display: none !important; }
  .rt-pill-level { display: none; }
  .rt-selbar { left: 0 !important; right: 0; transform: none !important; justify-content: center; flex-wrap: wrap; white-space: normal !important; border-radius: 18px !important; }
}
/* A phone on its side: a slimmer bar along the top. */
.rt-root[data-layout="side"] .rt-pill { height: 36px !important; padding: 0 6px 0 10px !important; gap: 6px !important; border-radius: 14px !important; }
.rt-root[data-layout="side"] .rt-pill-name { font-size: 13px !important; max-width: 120px !important; }
.rt-root[data-layout="side"] .rt-count { height: 22px !important; min-width: 22px !important; padding: 0 6px !important; }
.rt-root[data-layout="side"] .rt-rack { scrollbar-width: none; -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 24px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 24px), transparent); padding-right: 24px; }
.rt-root[data-layout="side"] .rt-rack::-webkit-scrollbar { display: none; }
/* Swipe the rack sideways to scroll it; drag a tile up to play it. */
.rt-root[data-layout="side"] .rt-rack .rt-tile { touch-action: pan-x !important; }
.rt-root[data-layout="side"] .rt-pool { height: 28px !important; font-size: 13px !important; }
.rt-tile:focus-visible { outline: 2px solid var(--th-gold-soft, #ffe3a1); outline-offset: 3px; }
.rt-target:hover { background: rgba(242,177,52,0.08); }
.rt-table { scrollbar-width: thin; }
.rt-emoji { animation: rt-emoji-rise 2.6s ease-out both; }
@keyframes rt-emoji-rise {
  0%   { opacity: 0; transform: translate(-50%, 10px) scale(0.6); }
  14%  { opacity: 1; transform: translate(-50%, 0) scale(1.12); }
  26%  { transform: translate(-50%, -6px) scale(1); }
  72%  { opacity: 1; }
  100% { opacity: 0; transform: translate(-50%, -46px) scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .rt-tile { transition: none !important; }
  .rt-emoji { animation-name: rt-emoji-fade; }
  @keyframes rt-emoji-fade { 0%, 80% { opacity: 1; transform: translate(-50%, 0); } 100% { opacity: 0; transform: translate(-50%, 0); } }
}
`;
