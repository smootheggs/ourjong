import type { CSSProperties, ReactNode } from "react";

/**
 * Every table's front page, in the Mahjong menu's look: the slow gold rings, the coin, the title
 * spaced wide, a tagline in small capitals, the main choice above a gold Start, then the other
 * choices (each with a small capitals label), and quiet links at the foot.
 *
 * It is a screen of its own (fixed to the viewport, inside the safe areas). When its content is
 * taller than the screen it scrolls inside itself, and stays centred when it is not.
 */
export interface MenuChoiceOption<T> {
  readonly value: T;
  readonly label: ReactNode;
  /** Shown as the button's title and, for the chosen one, under the track when `showHint`. */
  readonly hint?: string;
}

export function GameMenu({
  glyph,
  coin,
  title,
  tagline,
  primary,
  startLabel,
  onStart,
  onResume,
  onHall,
  links,
  label,
  children,
}: {
  /** The coin's glyph (or pass `coin` for a coin of its own, like Rummy's tile). */
  glyph?: string;
  coin?: ReactNode;
  title: string;
  tagline: string;
  /** The main choice, between the tagline and Start (Mahjong's rules). */
  primary?: ReactNode;
  startLabel: string;
  onStart: () => void;
  onResume: (() => void) | null;
  onHall: () => void;
  links?: readonly { label: string; onClick: () => void }[];
  /** The screen's name for assistive tech. */
  label: string;
  /** Everything under Start: the other choices. */
  children?: ReactNode;
}) {
  return (
    <main className="ojm-menu" aria-label={label} style={S.menu}>
      <style>{MENU_CSS}</style>
      <button type="button" className="ojm-link" style={S.hall} onClick={onHall} aria-label="Back to the Game Hall">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        Game Hall
      </button>
      <div style={S.ringsClip} aria-hidden="true">
        <div className="ojm-rings" style={S.rings} />
      </div>
      <div className="ojm-body" style={S.body}>
        {/* Two halves that are one column (display: contents) everywhere but a phone on its side,
            where they stand side by side so the menu still fits without scrolling. */}
        <div className="ojm-head">
          {coin ?? (
            <div className="ojm-coin" style={S.coin} aria-hidden="true">
              {glyph}
            </div>
          )}
          <h1 className="ojm-title" style={S.title}>
            {title}
          </h1>
          <p className="ojm-tagline" style={S.tagline}>
            {tagline}
          </p>
          {primary}
          <button type="button" className="ojm-start" style={S.start} onClick={onStart}>
            {startLabel}
          </button>
          {onResume && (
            <button type="button" className="ojm-link ojm-resume" style={S.resume} onClick={onResume}>
              Resume game
            </button>
          )}
          {links && links.length > 0 && (
            <div className="ojm-links" style={S.links}>
              {links.map((l, i) => (
                <span key={l.label} style={{ display: "contents" }}>
                  {i > 0 && (
                    <span style={S.dot} aria-hidden="true">
                      ·
                    </span>
                  )}
                  <button type="button" className="ojm-link" style={S.link} onClick={l.onClick}>
                    {l.label}
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="ojm-rest">{children}</div>
      </div>
    </main>
  );
}

/** A pill track of choices (radio buttons), the chosen one in ivory: Mahjong's rules and modes. */
export function MenuChoice<T extends string | number>({
  label,
  showLabel = true,
  value,
  onChange,
  options,
  showHint = false,
}: {
  label: string;
  showLabel?: boolean;
  value: T;
  onChange: (value: T) => void;
  options: readonly MenuChoiceOption<T>[];
  showHint?: boolean;
}) {
  const id = `ojm-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const hint = options.find((o) => o.value === value)?.hint;
  return (
    <div className="ojm-group" style={S.group}>
      {showLabel && (
        <span id={id} style={S.groupLabel}>
          {label}
        </span>
      )}
      <div role="radiogroup" aria-label={showLabel ? undefined : label} aria-labelledby={showLabel ? id : undefined} style={S.track}>
        {options.map((o) => (
          <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} title={o.hint} onClick={() => onChange(o.value)} style={o.value === value ? S.optionOn : S.option}>
            {o.label}
          </button>
        ))}
      </div>
      {showHint && (
        <span className="ojm-hint" style={S.hint}>
          {hint ?? ""}
        </span>
      )}
    </div>
  );
}

/** A labelled group of anything else (Rummy's seats), in the same rhythm as a MenuChoice. */
export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ojm-group" style={S.group} role="group" aria-label={label}>
      <span style={S.groupLabel}>{label}</span>
      {children}
    </div>
  );
}

/** A switch row in the menu's style (Chess's "Turn the board"). */
export function MenuToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} style={S.toggle}>
      <span>{label}</span>
      <span aria-hidden="true" style={{ ...S.knobTrack, background: checked ? "var(--th-pick, rgba(244,239,224,0.94))" : "rgba(var(--th-lo-rgb, 0,0,0), 0.35)" }}>
        <span style={{ ...S.knob, transform: checked ? "translateX(18px)" : "none", background: checked ? "var(--th-pick-ink, #12382d)" : "rgba(var(--th-ink-rgb, 244,239,224), 0.75)" }} />
      </span>
    </button>
  );
}

const SERIF = '"Noto Serif TC", "Noto Serif CJK TC", "PingFang TC", "Hiragino Mincho ProN", serif';

const pill: CSSProperties = {
  minHeight: "clamp(40px, 5vmin, 44px)",
  padding: "0 clamp(12px, 2.6vmin, 22px)",
  border: "none",
  borderRadius: 9999,
  fontSize: "clamp(0.8rem, 1.9vmin, 1rem)",
  fontWeight: 700,
  cursor: "pointer",
  touchAction: "manipulation",
  whiteSpace: "nowrap",
  transition: "background 150ms ease, color 150ms ease",
};

const S: Record<string, CSSProperties> = {
  menu: {
    position: "fixed",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    overflowX: "clip",
    overflowY: "auto",
    boxSizing: "border-box",
    padding:
      "max(clamp(16px, 4vmin, 48px), calc(var(--safe-top) + 44px)) max(clamp(16px, 4vmin, 48px), var(--safe-right)) max(clamp(16px, 4vmin, 48px), var(--safe-bottom)) max(clamp(16px, 4vmin, 48px), var(--safe-left))",
    background: "var(--th-room, radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%)), var(--th-room-base, #12382d)",
    color: "var(--th-ink, #f4efe0)",
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  },
  ringsClip: { position: "fixed", inset: 0, overflow: "clip", pointerEvents: "none" },
  rings: {
    position: "absolute",
    left: "50%",
    top: "42%",
    width: "min(120vmin, 1100px)",
    height: "min(120vmin, 1100px)",
    transform: "translate(-50%, -50%)",
    borderRadius: "50%",
    border: "1px solid rgba(242,177,52,0.14)",
    boxShadow: "inset 0 0 0 clamp(40px, 9vmin, 110px) rgba(var(--th-lo-rgb, 0,0,0), 0.04), 0 0 0 clamp(40px, 9vmin, 110px) rgba(242,177,52,0.04)",
  },
  // margin: auto centres the body when it fits and lets it scroll from the top when it does not.
  body: { position: "relative", margin: "auto", display: "flex", flexDirection: "column", alignItems: "center", gap: "clamp(8px, 1.8vmin, 16px)", textAlign: "center", width: "100%", maxWidth: 560 },
  coin: {
    width: "clamp(56px, 13vmin, 112px)",
    height: "clamp(56px, 13vmin, 112px)",
    flex: "none",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "50%",
    background: "linear-gradient(180deg, #ffd978, #e09a1d)",
    color: "#3a2400",
    fontFamily: SERIF,
    fontWeight: 900,
    fontSize: "clamp(1.8rem, 6.5vmin, 3.6rem)",
    lineHeight: 1,
    boxShadow: "0 10px 30px rgba(var(--th-lo-rgb, 0,0,0), 0.45), 0 0 0 clamp(4px, 1vmin, 8px) rgba(242,177,52,0.18), inset 0 2px 0 rgba(255,255,255,0.55)",
  },
  title: {
    margin: "clamp(4px, 1.2vmin, 12px) 0 0",
    fontSize: "clamp(2rem, 8.5vmin, 4.2rem)",
    fontWeight: 800,
    letterSpacing: "0.16em",
    paddingLeft: "0.16em",
    lineHeight: 1.05,
    color: "var(--th-cream, #f7f1de)",
    textShadow: "0 4px 24px rgba(var(--th-lo-rgb, 0,0,0), 0.45)",
    overflowWrap: "anywhere",
  },
  tagline: {
    margin: "0 0 clamp(4px, 1.2vmin, 12px)",
    fontSize: "clamp(0.68rem, 1.9vmin, 0.95rem)",
    letterSpacing: "0.32em",
    paddingLeft: "0.32em",
    textTransform: "uppercase",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.66)",
    lineHeight: 1.5,
  },
  start: {
    marginTop: "clamp(14px, 4vmin, 40px)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "clamp(200px, 34vmin, 300px)",
    minHeight: "clamp(48px, 8vmin, 64px)",
    padding: "0 clamp(28px, 6vmin, 56px)",
    border: "1.5px solid rgba(var(--th-hi-rgb, 255,255,255), 0.65)",
    borderRadius: 16,
    background: "linear-gradient(180deg, #ffe08a 0%, #f6b73c 48%, #de8a14 100%)",
    color: "#3a2300",
    fontSize: "clamp(1rem, 2.8vmin, 1.35rem)",
    fontWeight: 800,
    letterSpacing: "0.08em",
    lineHeight: 1,
    cursor: "pointer",
    touchAction: "manipulation",
    textShadow: "0 1px 0 rgba(var(--th-hi-rgb, 255,255,255), 0.5)",
    boxShadow: "0 5px 0 #9a6410, 0 12px 26px rgba(var(--th-lo-rgb, 0,0,0), 0.4), inset 0 1px 0 rgba(255,255,255,0.7)",
  },
  resume: {
    minHeight: 44,
    border: "none",
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.78)",
    fontSize: "clamp(0.85rem, 2vmin, 1rem)",
    fontWeight: 600,
    letterSpacing: "0.04em",
    cursor: "pointer",
    padding: "4px 12px",
  },
  group: { display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginTop: "clamp(6px, 1.6vmin, 14px)", maxWidth: "100%" },
  groupLabel: { fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.66)" },
  track: {
    display: "flex",
    gap: 3,
    padding: 3,
    maxWidth: "100%",
    borderRadius: 9999,
    background: "rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
    boxShadow: "inset 0 1px 3px rgba(var(--th-lo-rgb, 0,0,0), 0.4)",
  },
  option: { ...pill, background: "transparent", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.78)" },
  optionOn: { ...pill, background: "var(--th-pick, rgba(244,239,224,0.94))", color: "var(--th-pick-ink, #12382d)", boxShadow: "0 2px 6px rgba(var(--th-lo-rgb, 0,0,0), 0.3)" },
  hint: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "2.7em",
    maxWidth: 300,
    padding: "0 12px",
    fontSize: "0.8rem",
    lineHeight: 1.35,
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.66)",
  },
  links: { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6, marginTop: "clamp(4px, 1.2vmin, 12px)" },
  link: {
    minHeight: 44,
    border: "none",
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.66)",
    fontSize: "clamp(0.78rem, 1.7vmin, 0.92rem)",
    fontWeight: 600,
    letterSpacing: "0.06em",
    cursor: "pointer",
    padding: "6px 8px",
  },
  dot: { opacity: 0.35 },
  hall: {
    position: "fixed",
    top: "max(10px, var(--safe-top))",
    left: "max(10px, var(--safe-left))",
    zIndex: 2,
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    padding: "0 12px 0 6px",
    border: "none",
    borderRadius: 999,
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.8)",
    fontSize: "0.95rem",
    fontWeight: 600,
    cursor: "pointer",
  },
  toggle: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    minHeight: 44,
    padding: "0 6px 0 16px",
    border: "none",
    borderRadius: 9999,
    background: "rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.85)",
    fontSize: "clamp(0.8rem, 1.9vmin, 0.95rem)",
    fontWeight: 600,
    cursor: "pointer",
  },
  knobTrack: { position: "relative", width: 42, height: 24, borderRadius: 999, flex: "none", transition: "background 150ms ease", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.18)", marginRight: 4 },
  knob: { position: "absolute", top: 3, left: 3, width: 18, height: 18, borderRadius: "50%", transition: "transform 150ms ease" },
};

const MENU_CSS = `
.ojm-head, .ojm-rest { display: contents; }
/* The links sit in the first half (beside Start on a phone on its side) but read last in one column. */
.ojm-links { order: 99; }
.ojm-head > *, .ojm-rest > * { animation: ojm-rise 700ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.ojm-head > *:nth-child(2) { animation-delay: 80ms; }
.ojm-head > *:nth-child(3) { animation-delay: 140ms; }
.ojm-head > *:nth-child(4) { animation-delay: 220ms; }
.ojm-head > *:nth-child(n+5) { animation-delay: 280ms; }
.ojm-rest > * { animation-delay: 340ms; }
@keyframes ojm-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
.ojm-rings { animation: ojm-spin 120s linear infinite; }
@keyframes ojm-spin { to { transform: translate(-50%, -50%) rotate(360deg); } }
.ojm-start { transition: transform 140ms ease, filter 140ms ease, box-shadow 140ms ease; }
@media (hover: hover) { .ojm-start:hover { transform: translateY(-2px); filter: brightness(1.07); } }
.ojm-start:active { transform: translateY(3px) scale(0.98); box-shadow: 0 1px 0 #9a6410, 0 6px 14px rgba(0,0,0,0.4) !important; }
.ojm-menu button:focus-visible, .ojm-menu input:focus-visible { outline: 2px solid var(--th-gold-soft, #ffe3a1); outline-offset: 3px; }
.ojm-link { transition: color 150ms ease; }
@media (hover: hover) { .ojm-link:hover { color: var(--th-gold-soft, #ffe3a1) !important; } }
/* On a narrow phone a long track (four clocks, three sizes) shrinks its pills rather than overflow. */
@media (max-width: 420px) { .ojm-menu [role="radiogroup"] > button { padding: 0 10px !important; font-size: 0.8rem !important; } }
@media (prefers-reduced-motion: reduce) { .ojm-head > *, .ojm-rest > *, .ojm-rings { animation: none; } }
/* Phones, short landscape screens and a foldable's inner screen (about 1000 × 1100, either way
   up): the same menu, packed tighter so it fits without scrolling. Hints step aside first (each
   choice still carries its hint as a tooltip). */
@media (max-width: 599px), (max-height: 1120px) {
  .ojm-body { gap: 6px !important; }
  .ojm-menu .ojm-coin, .ojm-menu .rt-coin-menu { width: 56px !important; height: 56px !important; font-size: 1.8rem !important; }
  .ojm-title { margin-top: 0 !important; font-size: clamp(1.7rem, 7.2vmin, 2.6rem) !important; }
  .ojm-tagline { margin-bottom: 0 !important; }
  .ojm-start { margin-top: 10px !important; min-height: 48px !important; }
  .ojm-group { margin-top: 2px !important; gap: 4px !important; }
  .ojm-hint { height: auto !important; min-height: 1.35em; }
  .ojm-resume { min-height: 36px !important; }
  .ojm-links { margin-top: 0 !important; }
}
@media (max-height: 700px) {
  .ojm-menu .ojm-coin { width: 48px !important; height: 48px !important; font-size: 1.5rem !important; }
  .ojm-title { font-size: 1.6rem !important; }
  .ojm-start { margin-top: 6px !important; min-height: 44px !important; }
  .ojm-hint { display: none !important; }
  .ojm-menu [role="radiogroup"] > button { min-height: 38px !important; }
  .ojm-menu .ojm-link { min-height: 36px !important; }
  .ojm-body { gap: 4px !important; }
}
/* A phone on its side: title and Start on the left, the choices on the right. */
@media (max-height: 560px) and (min-width: 640px) {
  .ojm-body { flex-direction: row !important; align-items: center !important; max-width: 920px !important; gap: clamp(16px, 4vw, 48px) !important; }
  .ojm-head, .ojm-rest { display: flex; flex-direction: column; align-items: center; gap: 4px; flex: 1 1 0; min-width: 0; }
  .ojm-rest > .ojm-group:first-child { margin-top: 0 !important; }
}
`;
