import { useBubble } from "./bubble";
import type { CSSProperties, ReactNode } from "react";

/**
 * The pieces every table shares, in the overlay language of ui/overlay.ts: a player's bar, an
 * information card, the table's buttons and the corner coin. Chess and Go are drawn from these,
 * so the two read as one family with Mahjong.
 */

const GLASS = "var(--th-glass, rgba(10, 28, 22, 0.78))";
const LINE = "rgba(var(--th-hi-rgb, 255,255,255), 0.14)";

/** One player: an icon, their name and a line under it, and something on the right (a clock, captures). */
export function SeatBar({ icon, name, sub, right, active = false, label }: { icon: ReactNode; name: string; sub: ReactNode; right?: ReactNode; active?: boolean; label?: string }) {
  return (
    <section
      aria-label={label ?? name}
      aria-current={active ? "true" : undefined}
      className="oj-seatbar"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        minHeight: 56,
        boxSizing: "border-box",
        padding: "6px 8px 6px 10px",
        borderRadius: 18,
        background: GLASS,
        border: `1px solid ${active ? "rgba(242,177,52,0.75)" : LINE}`,
        boxShadow: active ? "0 0 0 3px rgba(242,177,52,0.16)" : "none",
        transition: "border-color 200ms ease, box-shadow 200ms ease",
        minWidth: 0,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 40,
          height: 40,
          flex: "none",
          borderRadius: "50%",
          background: "rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 5,
          boxSizing: "border-box",
        }}
      >
        {icon}
      </span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
        <span style={{ fontSize: 13, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.7)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>
      </span>
      {right}
    </section>
  );
}

/** A card of information on the table (the moves, the coach's note), with an optional small-capitals label. */
export function InfoCard({
  label,
  showLabel = true,
  children,
  style,
  live,
  compact = false,
}: {
  label?: string;
  /** Show the label in small capitals (otherwise it only names the region). */
  showLabel?: boolean;
  children: ReactNode;
  style?: CSSProperties;
  live?: boolean;
  compact?: boolean;
}) {
  if (compact) {
    // One line (a short phone): the label is for screen readers only, the newest text shows.
    return (
      <section
        aria-label={label}
        style={{
          boxSizing: "border-box",
          flex: "none",
          height: 44,
          padding: "0 14px",
          borderRadius: 14,
          background: GLASS,
          border: `1px solid ${LINE}`,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          ...style,
        }}
      >
        <div aria-live={live ? "polite" : undefined} style={{ minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", fontSize: 14, lineHeight: 1.3 }}>
          {children}
        </div>
      </section>
    );
  }
  return (
    <section
      aria-label={label}
      style={{
        boxSizing: "border-box",
        padding: "12px 16px",
        borderRadius: 18,
        background: GLASS,
        border: `1px solid ${LINE}`,
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        ...style,
      }}
    >
      {label && showLabel && <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.66)" }}>{label}</span>}
      <div aria-live={live ? "polite" : undefined} style={{ minHeight: 0, overflowY: "auto", fontSize: 15, lineHeight: 1.5 }}>
        {children}
      </div>
    </section>
  );
}

/** A button on the table, the same glossy shape as Mahjong's: dark, or gold for the main one. */
export function TableButton({
  children,
  onClick,
  disabled,
  gold,
  label,
  pressed,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  gold?: boolean;
  label?: string;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className={`ourjong-btn ${gold ? "ourjong-btn-next" : "ourjong-btn-pass"}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      style={{ flex: "1 1 auto" }}
    >
      {children}
    </button>
  );
}

/** A row of table buttons that wraps evenly. */
export function ButtonRow({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  return (
    <div className={compact ? "oj-row-compact" : undefined} style={{ display: "flex", flexWrap: "wrap", gap: 10, flex: "none" }}>
      {children}
    </div>
  );
}

/** Quiet links under the buttons (New game, Game Hall). */
export function TableLinks({ links, bubbleTitle }: { links: readonly { label: string; onClick: () => void }[]; bubbleTitle?: string }) {
  // Inside the app on Android: "Bubble" floats the table over other apps.
  const bubble = useBubble(bubbleTitle);
  const all = bubble.link ? [...links, bubble.link] : links;
  return (
    <nav aria-label="More" style={{ display: "flex", flexWrap: "wrap", gap: "0 16px" }}>
      {bubble.card}
      {all.map((l) => (
        <button
          key={l.label}
          type="button"
          className="ojk-btn"
          onClick={l.onClick}
          style={{ minHeight: 44, padding: "0 4px", border: 0, background: "transparent", color: "var(--th-gold-soft, #ffe3a1)", fontSize: 15, fontWeight: 600, cursor: "pointer" }}
        >
          {l.label}
        </button>
      ))}
    </nav>
  );
}
