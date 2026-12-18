import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

/** The same quick-chat emoji as the mahjong table. */
export const QUICK_EMOJIS = ["👋", "😅", "🀄", "😤", "🙏", "👏", "😂", "🤔"] as const;

/** An emoji floating over a seat; a new `id` restarts the animation for the same emoji. */
export interface FloatingEmoji {
  readonly id: number;
  readonly emoji: string;
}

/**
 * A glass chat button that opens a grid of quick emoji, like the one on the mahjong table.
 * Closes on a pick, a tap elsewhere or Escape.
 */
export function QuickChat({ onEmoji, size = 48 }: { onEmoji: (emoji: string) => void; size?: number }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} style={{ position: "relative", flex: "none" }}>
      <button
        type="button"
        className="ojk-btn"
        onClick={() => setOpen((on) => !on)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Quick chat"
        style={{ ...ROUND_BUTTON, width: size, height: size, ...(open ? { borderColor: "rgba(242,177,52,0.6)", color: "var(--th-gold-soft, #ffe3a1)" } : {}) }}
      >
        <svg viewBox="0 0 24 24" width="54%" height="54%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
      </button>
      {open && (
        <div role="menu" aria-label="Quick chat" style={dropdown}>
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              role="menuitem"
              className="ojk-btn qc-emoji"
              aria-label={`Send ${emoji}`}
              onClick={() => {
                onEmoji(emoji);
                setOpen(false);
              }}
              style={emojiButton}
            >
              {emoji}
            </button>
          ))}
          <style>{`.qc-emoji { transition: transform 140ms ease, background 140ms ease; } .qc-emoji:hover { transform: scale(1.14); background: rgba(var(--th-hi-rgb, 255,255,255), 0.16) !important; } .qc-emoji:active { transform: scale(0.94); }`}</style>
        </div>
      )}
    </div>
  );
}

/** The round glass button of the table bars (quick chat, the bubble). */
export const ROUND_BUTTON: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
  borderRadius: "50%",
  border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.18)",
  background: "linear-gradient(180deg, var(--th-glass, rgba(20,40,34,0.7)), var(--th-glass, rgba(8,20,16,0.7)))",
  WebkitBackdropFilter: "blur(12px)",
  backdropFilter: "blur(12px)",
  color: "var(--th-ink, #f4efe0)",
  cursor: "pointer",
};

const dropdown: CSSProperties = {
  position: "absolute",
  top: "calc(100% + 8px)",
  right: 0,
  zIndex: 40,
  display: "grid",
  gridTemplateColumns: "repeat(4, 1fr)",
  gap: 6,
  padding: 8,
  borderRadius: 16,
  background: "linear-gradient(180deg, var(--th-glass, rgba(20,40,34,0.92)), var(--th-glass, rgba(8,20,16,0.92)))",
  border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14)",
  boxShadow: "0 14px 36px rgba(var(--th-lo-rgb, 0,0,0), 0.5), inset 0 1px 0 rgba(255,255,255,0.1)",
};

const emojiButton: CSSProperties = {
  width: 48,
  height: 48,
  border: 0,
  borderRadius: 12,
  background: "rgba(var(--th-hi-rgb, 255,255,255), 0.06)",
  fontSize: 26,
  lineHeight: 1,
  cursor: "pointer",
};
