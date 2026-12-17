import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useSettings } from "../../settings";
import { Coin } from "../kit";
import { OVERLAY_CSS } from "../overlay";
import { CardStyles } from "./CardFan";
import { PlayingCard } from "./PlayingCard";
import type { BackColor } from "./CardBack";

/**
 * The room every card game is played in: fixed to the screen, on the table's felt, measuring the
 * space so the cards are as big as the screen allows.
 *
 *  - Upright (phones, a tablet held tall): the other players along the top, the play in the
 *    middle, your hand along the bottom with the buttons under it.
 *  - Sideways: the same column for the table, and a side panel (what happened, the buttons, your
 *    seat) on the right — or the left, with "Board on the right" in Settings.
 */
export interface CardLayout {
  readonly mode: "portrait" | "landscape";
  /** The table column's size. */
  readonly width: number;
  readonly height: number;
  /** A short screen: the panel shows one line. */
  readonly compact: boolean;
  /** A hand card's width for this many cards, fitting the column. */
  readonly handCard: (cards: number) => number;
  /** A card in the middle of the table. */
  readonly tableCard: number;
}

const PANEL = 330;

export function CardStage({ label, children }: { label: string; children: (layout: CardLayout) => ReactNode }) {
  const ref = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      setSize((old) => (old && Math.abs(old.w - w) < 0.5 && Math.abs(old.h - h) < 0.5 ? old : { w, h }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  let layout: CardLayout | null = null;
  if (size) {
    const landscape = size.w > size.h * 1.15 && size.w >= 640;
    const width = landscape ? size.w - PANEL - 16 : size.w;
    const height = size.h;
    // A short screen squeezes the panel: an upright phone, or a phone on its side.
    const compact = landscape ? size.h < 480 : size.h < 760;
    const handCard = (n: number) => {
      // Leave each card at least its corner index showing (a third of a card, or more sideways).
      const byWidth = width / (1 + Math.max(0, n - 1) * (landscape ? 0.42 : 0.3));
      const byHeight = height * (landscape ? 0.2 : 0.15);
      return Math.floor(Math.max(46, Math.min(byWidth, byHeight, 132)));
    };
    const tableCard = Math.floor(Math.max(44, Math.min(width / 6.2, height * (landscape ? 0.17 : 0.12), 118)));
    layout = { mode: landscape ? "landscape" : "portrait", width, height, compact, handCard, tableCard };
  }
  return (
    <main
      ref={ref}
      aria-label={label}
      data-layout={layout?.mode}
      data-compact={layout?.compact ? "" : undefined}
      style={{
        ["--oj-choice-h" as string]: layout?.compact ? "32px" : "40px",
        position: "fixed",
        inset: 0,
        boxSizing: "border-box",
        padding: "max(10px, var(--safe-top)) max(12px, var(--safe-right)) max(10px, var(--safe-bottom)) max(12px, var(--safe-left))",
        background: "var(--th-room, radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%)), var(--th-room-base, #12382d)",
        color: "var(--th-ink, #f4efe0)",
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        overflow: "hidden",
      }}
    >
      <style>{`${OVERLAY_CSS}
@media (max-width: 599px) { .oj-oppcards { display: none !important; } }
main[data-compact][data-layout="landscape"] .oj-seatbar { min-height: 44px !important; padding-top: 3px !important; padding-bottom: 3px !important; }`}</style>
      <CardStyles />
      {layout && children(layout)}
    </main>
  );
}

/**
 * The table's arrangement. `top` holds the other players, `middle` the play, `hand` your cards;
 * `panel` is what happened and the buttons; `you` your own seat.
 */
export function CardTableLayout({
  layout,
  coin,
  top,
  middle,
  hand,
  panel,
  you,
}: {
  layout: CardLayout;
  coin: ReactNode;
  top: ReactNode;
  middle: ReactNode;
  hand: ReactNode;
  panel: ReactNode;
  you: ReactNode;
}) {
  const { boardSide } = useSettings();
  const table = (
    <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", gap: layout.compact ? 6 : 10 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "stretch", flex: "none" }}>
        {coin}
        <div style={{ flex: 1, minWidth: 0, display: "flex", gap: 6 }}>{top}</div>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>{middle}</div>
      {layout.mode === "portrait" && <div style={{ flex: "none" }}>{you}</div>}
      <div style={{ flex: "none", display: "flex", justifyContent: "center", paddingTop: 8 }}>{hand}</div>
      {layout.mode === "portrait" && <div style={{ flex: "none", display: "flex", flexDirection: "column", gap: 8 }}>{panel}</div>}
    </div>
  );
  if (layout.mode === "portrait") return <div style={{ height: "100%", display: "flex" }}>{table}</div>;
  return (
    <div style={{ height: "100%", display: "flex", gap: 16, flexDirection: boardSide === "right" ? "row-reverse" : "row" }}>
      {table}
      <div style={{ width: PANEL, flex: "none", display: "flex", flexDirection: "column", gap: 10, minHeight: 0, overflowY: "auto" }}>
        {panel}
        <div style={{ marginTop: "auto", flex: "none" }}>{you}</div>
      </div>
    </div>
  );
}

/** The game's coin in the corner, opening its menu. */
export function MenuCoin({ glyph, label, onClick, compact }: { glyph: string; label: string; onClick: () => void; compact?: boolean }) {
  return (
    <div style={{ flex: "none", display: "flex", alignItems: "center" }}>
      <Coin glyph={glyph} size={compact ? 44 : 52} onClick={onClick} label={label} />
    </div>
  );
}

/** Another player, small: their cards (backs), name and a line under it. */
export function OppChip({
  name,
  sub,
  cards,
  active,
  back = "red",
  label,
  badge,
}: {
  name: string;
  sub: ReactNode;
  cards: number;
  active?: boolean;
  back?: BackColor;
  label?: string;
  badge?: ReactNode;
}) {
  return (
    <section
      aria-label={label ?? name}
      aria-current={active ? "true" : undefined}
      style={{
        flex: "1 1 0",
        minWidth: 0,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "6px 8px",
        borderRadius: 14,
        background: "var(--th-glass, rgba(10, 28, 22, 0.78))",
        border: `1px solid ${active ? "rgba(242,177,52,0.75)" : "rgba(var(--th-hi-rgb, 255,255,255), 0.14)"}`,
        boxShadow: active ? "0 0 0 3px rgba(242,177,52,0.16)" : "none",
        boxSizing: "border-box",
      }}
    >
      <span aria-hidden="true" className="oj-oppcards" style={{ position: "relative", width: 34, height: 40, flex: "none" }}>
        {cards > 0 &&
          Array.from({ length: Math.min(3, cards) }, (_, i) => (
            <span key={i} style={{ position: "absolute", left: i * 5, top: 0 }}>
              <PlayingCard back={back} width={24} style={{ boxShadow: "0 1px 2px rgba(0,0,0,.4)" }} />
            </span>
          ))}
      </span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {name}
          {badge}
        </span>
        <span style={{ fontSize: 12, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.72)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>
      </span>
    </section>
  );
}

/** A little round card icon for your own seat bar. */
export function CardSeatIcon({ back = "red" }: { back?: BackColor }) {
  return <PlayingCard back={back} width={22} />;
}
