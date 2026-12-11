import type { CSSProperties, ReactNode } from "react";
import { useId } from "react";
import {
  COIN_GRADIENT,
  CREAM,
  FELT,
  FELT_BASE,
  GLASS_BG,
  GOLD_GRADIENT,
  GOLD_SOFT,
  INK,
  INK_DIM,
  IVORY,
  IVORY_EDGE,
  LINE,
  SANS,
  SERIF,
} from "./theme";
import type { Felt } from "./theme";

/**
 * The shared pieces every screen outside the mahjong table is built from: the coin, gold and
 * glass buttons, glass panels, segmented controls, switches, ivory pieces and the full-screen
 * felt. They carry their own focus rings, 44 px touch targets and reduced-motion handling, so
 * screens don't have to.
 */

export const KIT_CSS = `
.ojk-btn { transition: transform 120ms ease, filter 120ms ease, background 150ms ease; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
@media (hover: hover) { .ojk-btn:not(:disabled):hover { filter: brightness(1.07); } }
.ojk-btn:not(:disabled):active { transform: translateY(2px) scale(0.98); }
.ojk-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.ojk-btn:focus-visible, .ojk-focus:focus-visible { outline: 2px solid ${GOLD_SOFT}; outline-offset: 3px; }
.ojk-screen { scrollbar-width: none; }
.ojk-screen::-webkit-scrollbar { display: none; }
.ojk-rise > * { animation: ojk-rise 520ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.ojk-rise > *:nth-child(2) { animation-delay: 50ms; }
.ojk-rise > *:nth-child(3) { animation-delay: 100ms; }
.ojk-rise > *:nth-child(4) { animation-delay: 150ms; }
.ojk-rise > *:nth-child(5) { animation-delay: 200ms; }
.ojk-rise > *:nth-child(n+6) { animation-delay: 240ms; }
@keyframes ojk-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
.ojk-input::placeholder { color: rgba(var(--th-ink-rgb, 244,239,224), 0.45); }
.ojk-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .ojk-rise > * { animation: none; } .ojk-btn { transition: none; } }
`;

/* ---------- The screen ---------- */

/**
 * A full-screen page on a felt: scrolls inside itself (never the page), keeps clear of notches,
 * and centres a column that is phone-width on a phone and wider on a tablet.
 */
export function Screen({
  felt = "table",
  maxWidth = 720,
  stars = false,
  children,
  label,
}: {
  felt?: Felt;
  maxWidth?: number;
  stars?: boolean;
  children: ReactNode;
  label?: string;
}) {
  return (
    <main
      className="ojk-screen"
      aria-label={label}
      style={{
        position: "fixed",
        inset: 0,
        overflowY: "auto",
        overflowX: "hidden",
        background: `${FELT[felt]}, ${FELT_BASE[felt]}`,
        backgroundAttachment: "fixed",
        color: INK,
        fontFamily: SANS,
      }}
    >
      {stars && <Stars />}
      <div
        style={{
          position: "relative",
          margin: "0 auto",
          maxWidth,
          minHeight: "100%",
          boxSizing: "border-box",
          padding:
            "max(12px, var(--safe-top)) max(18px, var(--safe-right)) max(24px, var(--safe-bottom)) max(18px, var(--safe-left))",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {children}
      </div>
    </main>
  );
}

/** A fixed sprinkle of stars for the Game Night felts (the same every time: no randomness). */
export function Stars() {
  const dots: { x: number; y: number; s: number; o: number }[] = [];
  let seed = 7;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < 28; i++) {
    dots.push({ x: next() * 100, y: next() * 42, s: [2, 2, 3, 4][Math.floor(next() * 4)]!, o: [0.35, 0.5, 0.7, 0.9][Math.floor(next() * 4)]! });
  }
  return (
    <div aria-hidden="true" style={{ position: "fixed", inset: 0, pointerEvents: "none" }}>
      {dots.map((d, i) => (
        <span
          key={i}
          style={{ position: "absolute", left: `${d.x}%`, top: `${d.y}%`, width: d.s, height: d.s, borderRadius: "50%", background: CREAM, opacity: d.o }}
        />
      ))}
    </div>
  );
}

/* ---------- Coin, header ---------- */

/** The gold coin with a glyph: 麻 for mahjong, 夜 for Game Night. Decorative unless it's a button. */
export function Coin({ glyph, size = 48, onClick, label }: { glyph: string; size?: number; onClick?: () => void; label?: string }) {
  const style: CSSProperties = {
    width: size,
    height: size,
    flex: "none",
    borderRadius: "50%",
    background: COIN_GRADIENT,
    boxShadow: `0 ${Math.max(3, size / 16)}px 0 #6b4508, 0 ${size / 8}px ${size / 3.5}px rgba(var(--th-lo-rgb, 0,0,0), 0.45), inset 0 0 0 ${Math.max(2, size / 26)}px rgba(154,100,16,0.55)`,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#3a2400",
    fontFamily: SERIF,
    fontSize: size * 0.48,
    fontWeight: 700,
    lineHeight: 1,
    border: "none",
    padding: 0,
  };
  if (onClick) {
    return (
      <button type="button" className="ojk-btn" style={{ ...style, cursor: "pointer" }} onClick={onClick} aria-label={label}>
        <span aria-hidden="true">{glyph}</span>
      </button>
    );
  }
  return (
    <div aria-hidden="true" style={style}>
      {glyph}
    </div>
  );
}

const ChevronLeft = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M15 6l-6 6 6 6" />
  </svg>
);

/** Back arrow, centred title, small coin: the top of every phone-style screen. */
export function ScreenHeader({ title, onBack, backLabel = "Back", glyph }: { title?: string; onBack?: () => void; backLabel?: string; glyph: string }) {
  return (
    <header style={{ position: "relative", minHeight: 56, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      {onBack ? (
        <button type="button" className="ojk-btn" onClick={onBack} aria-label={backLabel} style={{ width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", border: "none", background: "transparent", color: INK, cursor: "pointer", padding: 0 }}>
          <ChevronLeft />
        </button>
      ) : (
        <span style={{ width: 44 }} />
      )}
      {title && <span style={{ fontSize: 16, fontWeight: 700, textAlign: "center", flex: 1 }}>{title}</span>}
      <Coin glyph={glyph} size={40} />
    </header>
  );
}

/** A big serif heading with an optional line under it. */
export function Title({ children, sub, center = false }: { children: ReactNode; sub?: ReactNode; center?: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, margin: "6px 4px 8px", alignItems: center ? "center" : "flex-start", textAlign: center ? "center" : "left" }}>
      <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: "clamp(26px, 6vw, 34px)", fontWeight: 700, color: CREAM, lineHeight: 1.15 }}>{children}</h1>
      {sub && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: INK_DIM }}>{sub}</p>}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p style={{ margin: "18px 4px 8px", fontSize: 12, letterSpacing: "1.3px", textTransform: "uppercase", color: INK_DIM, fontWeight: 600 }}>{children}</p>;
}

/* ---------- Panels ---------- */

export function Glass({ children, style, accent, as: Tag = "section", label }: { children: ReactNode; style?: CSSProperties; accent?: string; as?: "section" | "div"; label?: string }) {
  return (
    <Tag
      aria-label={label}
      style={{
        background: GLASS_BG,
        border: `1px solid ${accent ?? LINE}`,
        borderRadius: 18,
        WebkitBackdropFilter: "blur(10px)",
        backdropFilter: "blur(10px)",
        boxShadow: "0 14px 34px rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
        ...style,
      }}
    >
      {children}
    </Tag>
  );
}

/** A row in a glass list: label on the left, a control or value on the right. */
export function Row({ children, last = false, style }: { children: ReactNode; last?: boolean; style?: CSSProperties }) {
  return <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 50, padding: "4px 0", borderBottom: last ? "none" : "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)", ...style }}>{children}</div>;
}

/* ---------- Buttons ---------- */

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  style?: CSSProperties;
  label?: string;
  type?: "button" | "submit";
};

/** The one gold call to action on a screen. */
export function GoldButton({ children, onClick, disabled, style, label, type = "button" }: ButtonProps) {
  return (
    <button
      type={type}
      className="ojk-btn"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      style={{
        minHeight: 56,
        padding: "0 24px",
        border: 0,
        borderRadius: 999,
        background: GOLD_GRADIENT,
        color: "#3a2400",
        fontFamily: SANS,
        fontSize: 17,
        fontWeight: 800,
        cursor: "pointer",
        boxShadow: "0 4px 0 #9a6410, 0 8px 18px rgba(var(--th-lo-rgb, 0,0,0), 0.35)",
        ...style,
      }}
    >
      {children}
    </button>
  );
}

/** A quieter glass button beside a gold one. */
export function GlassButton({ children, onClick, disabled, style, label, type = "button" }: ButtonProps) {
  return (
    <button
      type={type}
      className="ojk-btn"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      style={{
        minHeight: 48,
        padding: "0 18px",
        borderRadius: 14,
        border: "1.5px solid rgba(var(--th-hi-rgb, 255,255,255), 0.5)",
        background: "var(--th-glass, rgba(10,28,22,0.6))",
        color: INK,
        fontFamily: SANS,
        fontSize: 15,
        fontWeight: 700,
        cursor: "pointer",
        ...style,
      }}
    >
      {children}
    </button>
  );
}

/** Words that act like a link: gold, no box. */
export function TextButton({ children, onClick, style, label }: ButtonProps) {
  return (
    <button type="button" className="ojk-btn" onClick={onClick} aria-label={label} style={{ minHeight: 44, padding: "0 6px", border: "none", background: "transparent", color: GOLD_SOFT, fontFamily: SANS, fontSize: 15, cursor: "pointer", ...style }}>
      {children}
    </button>
  );
}

/* ---------- Choices ---------- */

export interface Choice<T> {
  readonly value: T;
  readonly label: ReactNode;
  readonly hint?: string;
}

/** A pill track with one choice lit: gold by default, or a game's own colour. */
export function Segmented<T extends string | number>({
  choices,
  value,
  onChange,
  label,
  tone,
}: {
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  /** The lit choice's colour; gold when unset. */
  tone?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: "flex", gap: 4, padding: 3, borderRadius: 999, background: "rgba(var(--th-lo-rgb, 0,0,0), 0.25)", border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.12)" }}>
      {choices.map((choice) => {
        const on = choice.value === value;
        return (
          <button
            key={String(choice.value)}
            type="button"
            role="radio"
            aria-checked={on}
            title={choice.hint}
            className="ojk-btn"
            onClick={() => onChange(choice.value)}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 40,
              padding: "0 6px",
              border: 0,
              borderRadius: 999,
              fontFamily: SANS,
              fontSize: 13.5,
              fontWeight: on ? 700 : 500,
              cursor: "pointer",
              background: on ? (tone ?? GOLD_GRADIENT) : "transparent",
              color: on ? "#2a1a08" : INK,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {choice.label}
          </button>
        );
      })}
    </div>
  );
}

/** A labelled on/off switch: the whole row is the control. */
export function Toggle({ label, hint, checked, onChange }: { label: ReactNode; hint?: ReactNode; checked: boolean; onChange: (next: boolean) => void }) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={id}
      className="ojk-btn"
      onClick={() => onChange(!checked)}
      style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 50, padding: "4px 0", border: "none", background: "transparent", color: INK, fontFamily: SANS, textAlign: "left", cursor: "pointer" }}
    >
      <span id={id} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontSize: 15 }}>{label}</span>
        {hint && <span style={{ fontSize: 13, color: INK_DIM }}>{hint}</span>}
      </span>
      <span aria-hidden="true" style={{ position: "relative", width: 48, height: 28, flex: "none", borderRadius: 999, background: checked ? "linear-gradient(180deg, #ffd978, #e8a21f)" : "rgba(var(--th-hi-rgb, 255,255,255), 0.16)", transition: "background 160ms ease" }}>
        <span style={{ position: "absolute", top: 3, left: checked ? 23 : 3, width: 22, height: 22, borderRadius: "50%", background: INK, transition: "left 180ms cubic-bezier(0.3, 1.4, 0.5, 1)" }} />
      </span>
    </button>
  );
}

/** A selectable chip, for picking several from a set. */
export function Chip({ children, on, onClick, tone, label }: { children: ReactNode; on: boolean; onClick: () => void; tone?: string; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      className="ojk-btn"
      onClick={onClick}
      style={{
        minHeight: 40,
        padding: "0 14px",
        borderRadius: 999,
        fontFamily: SANS,
        fontSize: 14,
        cursor: "pointer",
        border: on ? "0" : "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.22)",
        background: on ? (tone ?? GOLD_GRADIENT) : "transparent",
        color: on ? "#2a1a08" : INK,
        fontWeight: on ? 700 : 500,
      }}
    >
      {children}
    </button>
  );
}

/* ---------- Pieces ---------- */

/** An ivory piece with depth, like a mahjong tile: holds a letter, a number or a picture. */
export function Ivory({ w, h, children, rotate = 0, style, label }: { w: number; h: number; children?: ReactNode; rotate?: number; style?: CSSProperties; label?: string }) {
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        width: w,
        height: h,
        flex: "none",
        boxSizing: "border-box",
        borderRadius: Math.max(5, Math.round(w / 7)),
        background: IVORY,
        boxShadow: `0 ${Math.max(3, Math.round(h / 14))}px 0 ${IVORY_EDGE}, 0 6px 12px rgba(var(--th-lo-rgb, 0,0,0), 0.35)`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        color: "#1f2430",
        transform: rotate ? `rotate(${rotate}deg)` : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** A player's token: their initial on an ivory piece with their colour underneath. */
export function PlayerToken({ name, colour, size = 40, rotate = 0 }: { name: string; colour: string; size?: number; rotate?: number }) {
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "?";
  return (
    <Ivory w={size} h={Math.round(size * 1.3)} rotate={rotate}>
      <span style={{ fontFamily: SERIF, fontSize: size * 0.46, fontWeight: 700, lineHeight: 1 }}>{initial}</span>
      <span style={{ width: size * 0.46, height: Math.max(3, size / 12), borderRadius: 2, background: colour }} />
    </Ivory>
  );
}

/** The kit's CSS, once, at the root of the app. */
export function KitStyles() {
  return <style>{KIT_CSS}</style>;
}
