import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { OVERLAY_CSS } from "./overlay";
import { useFitToScreen } from "./useFitToScreen";

/**
 * The one pop-up of every table (Mahjong's result card): a dim scrim, and a dark glass card with
 * a gold glyph, a title, an optional line under it, the content, a note and the buttons. It never
 * scrolls: it wraps, then shrinks to fit the screen.
 *
 * `onDismiss` makes it dismissable: a tap on the scrim or Escape. Leave it out for a card that
 * must be answered (a hand's result).
 */
export function Panel({
  label,
  glyph,
  mark,
  title,
  subtitle,
  note,
  actions,
  onDismiss,
  className,
  children,
}: {
  label: string;
  glyph?: string;
  /** A mark of its own in place of the glyph (Rummy's tile coin). */
  mark?: ReactNode;
  title: string;
  subtitle?: ReactNode;
  note?: ReactNode;
  /** The buttons, usually PanelButtons: the quiet one first, the main one last. */
  actions?: ReactNode;
  onDismiss?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  const scrim = useRef<HTMLDivElement | null>(null);
  const fit = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  useFitToScreen(scrim, fit, panel);

  // Escape closes a dismissable card; the card takes focus so a screen reader starts there.
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    if (!onDismiss) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  return (
    <div
      ref={scrim}
      className="ourjong-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={(e) => {
        if (onDismiss && e.target === e.currentTarget) onDismiss();
      }}
    >
      <style>{OVERLAY_CSS}</style>
      <div ref={fit} className="ourjong-fit" onClick={(e) => onDismiss && e.target === e.currentTarget && onDismiss()}>
        <div ref={panel} tabIndex={-1} className={`ourjong-panel ourjong-glass${className ? ` ${className}` : ""}`} style={{ outline: "none" }}>
          <div className="ourjong-panel-head">
            {mark && (
              <div aria-hidden="true" style={{ display: "flex", justifyContent: "center" }}>
                {mark}
              </div>
            )}
            {!mark && glyph && (
              <div className="ourjong-panel-glyph" aria-hidden="true">
                {glyph}
              </div>
            )}
            <h2 className="ourjong-panel-title">{title}</h2>
            {subtitle && <p className="ourjong-panel-sub">{subtitle}</p>}
          </div>
          {children}
          {(note || actions) && (
            <div className="ourjong-panel-foot">
              {note && <p className="ourjong-panel-note">{note}</p>}
              {actions && <div className="ourjong-panel-actions">{actions}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A pop-up's button: "next" is the gold main action, "pass" the quiet dark one. */
export function PanelButton({ variant = "next", onClick, label, disabled, children }: { variant?: "next" | "pass"; onClick: () => void; label?: string; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" className={`ourjong-btn ourjong-btn-${variant}`} onClick={onClick} aria-label={label} disabled={disabled}>
      {children}
    </button>
  );
}

/** Quiet text links under a card's buttons (Copy PGN, Game Hall…), centred and wrapping. */
export function PanelLinks({ children }: { children: ReactNode }) {
  return <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 14px", width: "100%" }}>{children}</div>;
}

export function PanelLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="oj-panel-link"
      onClick={onClick}
      style={{
        minHeight: 44,
        padding: "0 6px",
        border: 0,
        background: "transparent",
        color: "rgba(var(--th-ink-rgb, 244,239,224), 0.75)",
        fontSize: "0.92rem",
        fontWeight: 600,
        letterSpacing: "0.03em",
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

/** A short list of rules, for the How it plays cards. */
export function RuleList({ items }: { items: readonly string[] }) {
  return (
    <ul
      style={{
        margin: 0,
        paddingLeft: 18,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        fontSize: 15,
        lineHeight: 1.5,
        textAlign: "left",
      }}
    >
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}
