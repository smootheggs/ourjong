import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Ivory } from "../ui/kit";
import { CREAM, GOLD, HAND, INK_DIM, PLAYER_COLOURS, SERIF } from "../ui/theme";
import type { NightPlayer } from "@ourjong/night";

/** A player's colour from the shared palette. */
export const colourOf = (p: Pick<NightPlayer, "colour">): string => PLAYER_COLOURS[p.colour % PLAYER_COLOURS.length]!;

/* ---------- Dice ---------- */

const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

/** An ivory die: pips for a d6, the number for anything else. */
export function DieFace({ sides, face, size = 64, rotate = 0 }: { sides: number; face: number; size?: number; rotate?: number }) {
  return (
    <Ivory w={size} h={size} rotate={rotate} label={`d${sides} showing ${face}`}>
      {sides === 6 ? (
        <svg viewBox="0 0 100 100" width={size * 0.8} height={size * 0.8} aria-hidden="true">
          {PIPS[face]!.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="9" fill={face === 1 ? "#c62828" : "#1f2430"} />
          ))}
        </svg>
      ) : (
        <span style={{ fontFamily: SERIF, fontSize: size * 0.42, fontWeight: 700, lineHeight: 1 }}>{face}</span>
      )}
    </Ivory>
  );
}

/* ---------- A ring countdown ---------- */

export function TimerRing({ fraction, label, colour = "#7ec8f2", size = 132 }: { fraction: number; label: string; colour?: string; size?: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={colour} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * f).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 60 60)" />
      </svg>
      <span role="timer" aria-live="off" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SERIF, fontSize: size * 0.23, fontWeight: 700, color: CREAM }}>
        {label}
      </span>
    </div>
  );
}

/* ---------- Who goes first ---------- */

/**
 * Initials round a ring with a gold arrow. `turns` keeps growing with each spin so the arrow
 * always spins forward; the chosen seat is `target`.
 */
export function FirstPlayerWheel({ players, target, turns }: { players: readonly NightPlayer[]; target: number | null; turns: number }) {
  const n = Math.max(1, players.length);
  const size = 180;
  const angleOf = (i: number) => -90 + (360 / n) * i;
  const arrow = target === null ? -90 : angleOf(target) + 360 * turns;
  return (
    <div style={{ position: "relative", width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 180 180" style={{ position: "absolute", inset: 0, transform: `rotate(${arrow + 90}deg)`, transition: "transform 1.6s cubic-bezier(0.15, 0.8, 0.2, 1)" }} className="night-wheel-arrow">
        <g transform="rotate(-90 90 90)">
          <path d="M90 84 L138 90 L90 96 Z" fill="#ffd978" />
          <circle cx="90" cy="90" r="9" fill="#ffd978" stroke="#9a6410" strokeWidth="2" />
        </g>
      </svg>
      {players.map((p, i) => {
        const a = (angleOf(i) * Math.PI) / 180;
        const x = 90 + 64 * Math.cos(a);
        const y = 90 + 64 * Math.sin(a);
        const on = i === target;
        return (
          <span
            key={p.id}
            style={{
              position: "absolute",
              left: x - 17,
              top: y - 17,
              width: 34,
              height: 34,
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 14,
              fontWeight: 800,
              background: on ? GOLD : "rgba(255,255,255,0.12)",
              color: on ? "#3a2400" : "#f4efe0",
              boxShadow: on ? "0 0 0 4px rgba(255,217,120,0.35)" : undefined,
              transition: "background 300ms ease 1.4s",
            }}
          >
            {Array.from(p.name)[0]?.toUpperCase()}
          </span>
        );
      })}
    </div>
  );
}

/* ---------- Hold to peek ---------- */

/**
 * A card that shows its secret only while held (finger, mouse, or Space/Enter), so a glance
 * from across the table sees nothing. `onPeeked` fires the first time it is released.
 */
export function HoldToPeek({ hidden, secret, onPeeked }: { hidden: ReactNode; secret: ReactNode; onPeeked: () => void }) {
  const [held, setHeld] = useState(false);
  const heldRef = useRef(false);
  const peeked = useRef(false);
  const onPeekedRef = useRef(onPeeked);
  onPeekedRef.current = onPeeked;

  const press = () => {
    heldRef.current = true;
    setHeld(true);
  };
  const release = useRef(() => {
    if (!heldRef.current) return;
    heldRef.current = false;
    setHeld(false);
    if (!peeked.current) {
      peeked.current = true;
      onPeekedRef.current();
    }
  }).current;

  useEffect(() => {
    if (!held) return undefined;
    // Let go anywhere (even off the card) and it hides.
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, [held, release]);
  return (
    <button
      type="button"
      className="ojk-btn night-peek"
      aria-label={held ? "Your card. Let go to hide it" : "Hold to see your card"}
      aria-pressed={held}
      onPointerDown={(e) => {
        e.preventDefault();
        press();
      }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          press();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") release();
      }}
      style={{
        width: "min(320px, 100%)",
        minHeight: 400,
        margin: "0 auto",
        borderRadius: 26,
        border: "none",
        background: "#fbf7ea",
        boxShadow: "0 10px 0 #c9bd98, 0 24px 50px rgba(0,0,0,0.5)",
        transform: "rotate(-2deg)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        padding: 28,
        color: "#2a1424",
        cursor: "pointer",
        userSelect: "none",
        WebkitUserSelect: "none",
        touchAction: "none",
      }}
    >
      {held ? secret : hidden}
    </button>
  );
}

/** The imposter's mask. */
export function Mask({ width = 124, colour = "#e86a7a" }: { width?: number; colour?: string }) {
  return (
    <svg viewBox="0 0 100 70" width={width} height={width * 0.7} aria-hidden="true">
      <path d="M6 14c14-8 30-8 44 2c14-10 30-10 44-2c2 22-6 42-22 46c-10 2-16-6-22-12c-6 6-12 14-22 12C12 56 4 36 6 14z" fill={colour} />
      <ellipse cx="30" cy="30" rx="10" ry="7" fill="#2a1424" />
      <ellipse cx="70" cy="30" rx="10" ry="7" fill="#2a1424" />
    </svg>
  );
}

/** A handwritten note, like pencil on a pad. */
export function Note({ children, colour = "#ffe3a1", size = 22, rotate = 0 }: { children: ReactNode; colour?: string; size?: number; rotate?: number }) {
  return <span style={{ fontFamily: HAND, fontSize: size, lineHeight: 1.1, color: colour, display: "inline-block", transform: rotate ? `rotate(${rotate}deg)` : undefined }}>{children}</span>;
}

export const NIGHT_CSS = `
.night-kit { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); align-items: stretch; }
@media (min-width: 640px) { .night-kit { grid-template-columns: repeat(2, minmax(0, 1fr)); } .night-kit-pad { grid-column: 1 / -1; } }
@media (min-width: 1100px) { .night-kit { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr); } .night-kit-pad { grid-column: auto; } }
.night-votes { display: grid; gap: 22px; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
@media (prefers-reduced-motion: reduce) { .night-wheel-arrow { transition: none !important; } .night-roll { animation: none !important; } }
.night-roll { animation: night-roll 520ms cubic-bezier(0.2, 0.9, 0.3, 1.2); }
@keyframes night-roll { 0% { transform: rotate(-30deg) scale(0.7); opacity: 0.2; } 60% { transform: rotate(8deg) scale(1.06); opacity: 1; } 100% { transform: none; } }
.night-peek:focus-visible { outline: 3px solid ${GOLD}; outline-offset: 4px; }
.night-cell { width: 100%; min-width: 0; height: 40px; border: none; background: transparent; text-align: center; font-family: ${HAND}; font-size: 26px; color: #2a2340; border-radius: 8px; }
.night-cell:focus { outline: 2px solid #1e5aa8; background: rgba(30,90,168,0.08); }
.night-cell::-webkit-outer-spin-button, .night-cell::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.night-cell { -moz-appearance: textfield; appearance: textfield; }
`;

export const dim = INK_DIM;
