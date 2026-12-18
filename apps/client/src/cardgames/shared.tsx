import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Suit } from "@ourjong/cards";

/** After each trick, leave it on the table for a moment: true while it shows. */
export function useTrickPause(last: unknown, ms = 1100): boolean {
  const [pause, setPause] = useState(false);
  // By content, not identity: a table across devices gets a fresh copy of the game on every move.
  const key = last ? JSON.stringify(last) : "";
  useEffect(() => {
    if (!key) return;
    setPause(true);
    const id = setTimeout(() => setPause(false), ms);
    return () => clearTimeout(id);
  }, [key, ms]);
  return pause;
}

export const SUIT_GLYPH: Record<Suit, string> = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
export const SUIT_WORD: Record<Suit, string> = { spades: "spades", hearts: "hearts", diamonds: "diamonds", clubs: "clubs" };
export const suitColor = (s: Suit) => (s === "hearts" || s === "diamonds" ? "#e0544c" : "inherit");

/** A row of small square choice buttons (bids, suits, levels). */
export function ChoiceRow({ label, children, columns }: { label: string; children: ReactNode; columns?: number }) {
  return (
    <div role="group" aria-label={label} style={{ display: "grid", gridTemplateColumns: `repeat(${columns ?? 4}, 1fr)`, gap: 6 }}>
      {children}
    </div>
  );
}

export function ChoiceButton({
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
      className="ojk-btn"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      style={{
        height: "var(--oj-choice-h, 40px)",
        minWidth: 0,
        borderRadius: 10,
        border: `1px solid ${pressed ? "rgba(242,177,52,0.9)" : "rgba(var(--th-hi-rgb, 255,255,255), 0.2)"}`,
        background: gold ? "linear-gradient(180deg,#ffd978,#e0a326)" : pressed ? "rgba(242,177,52,0.18)" : "var(--th-glass, rgba(10, 28, 22, 0.78))",
        color: gold ? "#2a1a08" : "inherit",
        fontWeight: 700,
        fontSize: 15,
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.35 : 1,
        padding: "0 4px",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

/** The gold note line under the status. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <p role="status" style={{ margin: "6px 0 0", color: "var(--th-gold-soft, #ffe3a1)", fontSize: 14 }}>
      {children}
    </p>
  );
}
