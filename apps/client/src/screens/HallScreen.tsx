import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DOWNLOAD_URL, useUpdate } from "../update";
import type { CSSProperties, ReactNode } from "react";
import { planGrid } from "../hall/layout";
import type { TileStyle } from "../hall/layout";
import { FAMILIES, GAME_NIGHT, HALL_GAMES } from "../hall/games";
import { updateSettings, useSettings } from "../settings";
import type { AreaId, HallGame } from "../hall/games";
import { Coin, Ivory, TextButton } from "../ui/kit";
import { COMPACT_QUERY, useMedia } from "../ui/useMedia";
import { COIN_GRADIENT, CREAM, FELT, FELT_BASE, GLASS_BG, GOLD_DEEP, GOLD_GRADIENT, GOLD_SOFT, INK, INK_DIM, SANS, SERIF } from "../ui/theme";

/**
 * The Game Hall: the mascot and title, a shelf of games in progress (Resume, or ✕ to end one),
 * the three rooms, the tables of the room you're in, and the door to Game Night.
 *
 * It always fits the screen without scrolling. The tables' area is measured and `planGrid` picks
 * the columns and the tile style for it (see hall/layout.ts); a phone on its side puts the title,
 * the rooms and Settings on one line.
 */
export function HallScreen({
  onOpen,
  onGameNight,
  onSettings,
  resumes,
}: {
  onOpen: (id: AreaId) => void;
  onGameNight: () => void;
  onSettings: () => void;
  /** Games to pick up where they were left; `onEnd` throws one away. */
  resumes: readonly { id: AreaId; title: string; detail: string; onResume: () => void; onEnd?: () => void }[];
}) {
  const compact = useMedia(COMPACT_QUERY);
  const update = useUpdate();
  // A phone on its side: the header, rooms and Settings share one line.
  const short = useMedia("(max-height: 599px) and (min-width: 560px)");
  // A small phone: the shelf and Game Night's door slim down to leave the tables room.
  const small = useMedia("(max-width: 599px)");
  const lowPhone = useMedia("(max-width: 599px) and (max-height: 760px)");
  const { hallTab } = useSettings();
  const games = HALL_GAMES.filter((g) => g.family === hallTab);
  const gap = short ? 8 : compact ? 10 : 16;

  // The tables' area is measured, and the planner picks columns and tile style to fit it.
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return undefined;
    const measure = () => setArea((old) => (old && Math.abs(old.w - el.clientWidth) < 1 && Math.abs(old.h - el.clientHeight) < 1 ? old : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const plan = area ? planGrid(games.length, area.w, area.h, gap, !compact, Math.max(...games.map((g) => g.name.length))) : null;

  const tabs = (
    <div role="tablist" aria-label="Rooms" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 999, background: "rgba(var(--th-lo-rgb, 0,0,0), 0.28)", alignSelf: "center", flex: "none" }}>
      {FAMILIES.map((f) => {
        const on = f.id === hallTab;
        return (
          <button
            key={f.id}
            type="button"
            role="tab"
            id={`hall-tab-${f.id}`}
            aria-selected={on}
            aria-controls="hall-tables"
            onClick={() => updateSettings({ hallTab: f.id })}
            className="ojk-btn"
            style={{
              minWidth: short ? 72 : compact ? 84 : 110,
              minHeight: short ? 34 : compact ? 38 : 44,
              padding: short ? "0 10px" : "0 14px",
              borderRadius: 999,
              border: 0,
              cursor: "pointer",
              fontFamily: SANS,
              fontSize: short ? 14 : compact ? 15 : 16,
              fontWeight: 700,
              background: on ? "linear-gradient(180deg, #ffd978, #e0a326)" : "transparent",
              color: on ? "#2a1a08" : INK,
            }}
          >
            {f.label}
            <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 600, opacity: 0.7 }}>{HALL_GAMES.filter((g) => g.family === f.id).length}</span>
          </button>
        );
      })}
    </div>
  );
  const mascot = (size: number) => (
    <img
      src={`${import.meta.env.BASE_URL}sloth-lynx.svg`}
      alt=""
      width={64}
      height={56}
      draggable={false}
      style={{ width: size, height: "auto", display: "block", flex: "none", filter: "drop-shadow(0 6px 10px rgba(var(--th-lo-rgb, 0,0,0), 0.35))", userSelect: "none" }}
    />
  );

  return (
    <main
      className="ojk-screen"
      aria-label="Game Hall"
      style={{ position: "fixed", inset: 0, overflowY: "auto", overflowX: "hidden", background: `${FELT.table}, ${FELT_BASE.table}`, color: INK, fontFamily: SANS }}
    >
      <Rings />
      <div
        className="ojk-rise"
        style={{
          position: "relative",
          maxWidth: short ? 960 : "clamp(760px, 74vmin, 920px)",
          margin: "0 auto",
          height: "100%",
          minHeight: short ? 340 : 520,
          boxSizing: "border-box",
          padding: short
            ? "max(8px, var(--safe-top)) max(14px, var(--safe-right)) max(8px, var(--safe-bottom)) max(14px, var(--safe-left))"
            : compact
              ? "max(16px, calc(var(--safe-top) + 10px)) max(16px, var(--safe-right)) max(10px, var(--safe-bottom)) max(16px, var(--safe-left))"
              : "max(36px, calc(var(--safe-top) + 20px)) max(18px, var(--safe-right)) max(20px, var(--safe-bottom)) max(18px, var(--safe-left))",
          display: "flex",
          flexDirection: "column",
          gap,
        }}
      >
        {short ? (
          <header style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}>
            {mascot(44)}
            <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 24, lineHeight: 1, fontWeight: 700, color: CREAM, letterSpacing: 0.5, whiteSpace: "nowrap" }}>SlothLynx</h1>
            <div style={{ flex: 1, display: "flex", justifyContent: "center", minWidth: 0 }}>{tabs}</div>
            <TextButton onClick={onSettings}>Settings</TextButton>
          </header>
        ) : compact ? (
          <header style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, flex: "none" }}>
            {mascot(72)}
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 32, lineHeight: 1.05, fontWeight: 700, color: CREAM, letterSpacing: 0.5 }}>SlothLynx</h1>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.35, color: INK_DIM }}>Tiles, boards and cards · offline</p>
            </div>
          </header>
        ) : (
          <header style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center", flex: "none" }}>
            {/* The app's mascot, the same art as the launcher icon: a sloth riding a lynx. */}
            {mascot(resumes.length ? 120 : 168)}
            <h1 style={{ margin: "2px 0 0", fontFamily: SERIF, fontSize: "clamp(40px, 9vw, 52px)", fontWeight: 700, color: CREAM, letterSpacing: 0.5 }}>SlothLynx</h1>
            <p style={{ margin: 0, fontSize: 17, color: INK_DIM }}>Tile, board and card games · offline</p>
          </header>
        )}

        {resumes.length > 0 && <ContinueShelf resumes={resumes} short={short} compact={compact} narrow={small} />}

        {!short && tabs}

        <div ref={gridRef} style={{ flex: "1 1 auto", minHeight: short ? 96 : 160, position: "relative" }}>
          {plan && (
            <div
              id="hall-tables"
              role="tabpanel"
              aria-labelledby={`hall-tab-${hallTab}`}
              style={{
                position: "absolute",
                inset: 0,
                display: "grid",
                gridTemplateColumns: `repeat(${plan.columns}, minmax(0, 1fr))`,
                gridAutoRows: `${Math.floor(plan.cellHeight)}px`,
                gap,
                alignContent: "center",
              }}
            >
              {games.map((game) => (
                <GameCard key={game.id} game={game} style={plan.style} coin={plan.coin} onOpen={() => onOpen(game.id)} />
              ))}
            </div>
          )}
        </div>

        <GameNightDoor compact={compact} short={short || lowPhone} onOpen={onGameNight} />

        {!short && (
          <nav aria-label="More" style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14, flex: "none" }}>
            <TextButton onClick={onSettings}>Settings</TextButton>
            <span style={{ fontSize: 12, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.55)" }}>SlothLynx {__APP_VERSION__}</span>
            {update?.newer && (
              <a href={DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 700, color: "var(--th-gold-soft, #ffe3a1)", textDecoration: "none" }}>
                Update to {update.latest} ▸
              </a>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}

/** A game's coin, the Rummy Tiles one with its little ivory 7. */
function GameCoin({ game, size }: { game: HallGame; size: number }) {
  if (game.id !== "rummy") return <Coin glyph={game.glyph} size={size} />;
  return (
    <div
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: COIN_GRADIENT,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flex: "none",
        boxShadow: `0 ${Math.max(3, size / 16)}px 0 #6b4508, 0 ${size / 8}px ${size / 3.5}px rgba(var(--th-lo-rgb, 0,0,0), 0.45)`,
      }}
    >
      <Ivory w={Math.round(size * 0.46)} h={Math.round(size * 0.62)}>
        <span style={{ fontSize: Math.round(size * 0.37), fontWeight: 800, color: "#c62828" }}>7</span>
      </Ivory>
    </div>
  );
}

/**
 * Games in progress, one chip each in a single row (it scrolls sideways when there are many): the
 * coin, the name, Resume, and ✕ to end the game — which asks once before throwing it away.
 */
function ContinueShelf({
  resumes,
  short,
  compact,
  narrow,
}: {
  resumes: readonly { id: AreaId; title: string; detail: string; onResume: () => void; onEnd?: () => void }[];
  short: boolean;
  compact: boolean;
  narrow: boolean;
}) {
  const [ending, setEnding] = useState<AreaId | null>(null);
  useEffect(() => {
    if (!ending) return undefined;
    const id = setTimeout(() => setEnding(null), 5000);
    return () => clearTimeout(id);
  }, [ending]);
  const h = short ? 48 : compact ? 56 : 64;
  return (
    <section aria-label="Continue" style={{ display: "flex", flexDirection: "column", gap: 6, flex: "none", minWidth: 0 }}>
      {!compact && <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: GOLD_SOFT, opacity: 0.85, paddingLeft: 4 }}>Continue</span>}
      <div className="hall-shelf" style={{ display: "flex", gap: 8, overflowX: "auto", overflowY: "hidden", paddingBottom: 2, scrollSnapType: "x proximity" }}>
        {resumes.map((r) => {
          const game = HALL_GAMES.find((g) => g.id === r.id);
          const confirming = ending === r.id;
          return (
            <div
              key={r.id}
              style={{
                ...glass,
                borderRadius: 16,
                flex: narrow ? (resumes.length <= 2 ? "1 1 0" : "0 0 auto") : resumes.length <= 3 ? "1 1 0" : "0 0 230px",
                minWidth: narrow ? 150 : 190,
                maxWidth: 360,
                height: h,
                boxSizing: "border-box",
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "0 6px 0 0",
                scrollSnapAlign: "start",
                border: `1px solid ${confirming ? "rgba(248,113,113,0.6)" : "rgba(242,177,52,0.45)"}`,
              }}
            >
              {confirming ? (
                <>
                  <span style={{ flex: 1, minWidth: 0, paddingLeft: 14, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>End {r.title}?</span>
                  <button type="button" className="ojk-btn" onClick={() => setEnding(null)} style={shelfButton(false)}>
                    Keep
                  </button>
                  <button
                    type="button"
                    className="ojk-btn"
                    onClick={() => {
                      setEnding(null);
                      r.onEnd?.();
                    }}
                    aria-label={`End ${r.title} for good`}
                    style={{ ...shelfButton(false), background: "rgba(220,60,60,0.85)", border: 0, color: "#fff" }}
                  >
                    End game
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="ojk-btn"
                    onClick={r.onResume}
                    aria-label={`Resume ${r.title}`}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "0 4px 0 8px",
                      border: 0,
                      background: "transparent",
                      color: INK,
                      cursor: "pointer",
                      textAlign: "left",
                      fontFamily: SANS,
                    }}
                  >
                    {game && <GameCoin game={game} size={h - 18} />}
                    <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                      <span style={{ fontSize: short ? 14 : 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.title}</span>
                      {narrow ? (
                        <span style={{ fontSize: 12, fontWeight: 700, color: GOLD_SOFT }}>Resume ▸</span>
                      ) : (
                        !short && <span style={{ fontSize: 12, color: INK_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.detail}</span>
                      )}
                    </span>
                    {!narrow && (
                      <span
                        aria-hidden="true"
                        style={{
                          flex: "none",
                          width: 34,
                          height: 34,
                          borderRadius: "50%",
                          background: GOLD_GRADIENT,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: "0 2px 6px rgba(var(--th-lo-rgb, 0,0,0), 0.35)",
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                          <path d="M4 2.5v9l7.5-4.5z" fill="#3a2400" />
                        </svg>
                      </span>
                    )}
                  </button>
                  {r.onEnd && (
                    <button
                      type="button"
                      className="ojk-btn"
                      onClick={() => setEnding(r.id)}
                      aria-label={`End ${r.title}`}
                      title="End this game"
                      style={{
                        flex: "none",
                        width: 34,
                        height: 34,
                        borderRadius: "50%",
                        border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.2)",
                        background: "rgba(var(--th-lo-rgb, 0,0,0), 0.25)",
                        color: INK_DIM,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 0,
                      }}
                    >
                      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style={{ stroke: "currentColor" }} strokeWidth="2" strokeLinecap="round">
                        <path d="M3 3l8 8M11 3l-8 8" />
                      </svg>
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

const shelfButton = (gold: boolean): CSSProperties => ({
  flex: "none",
  height: 34,
  padding: "0 12px",
  borderRadius: 999,
  border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.2)",
  background: gold ? GOLD_GRADIENT : "transparent",
  color: gold ? "#3a2400" : INK,
  fontFamily: SANS,
  fontSize: 13,
  fontWeight: 700,
  cursor: "pointer",
});

const glass: CSSProperties = {
  background: GLASS_BG,
  border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.10)",
  borderRadius: 18,
  boxShadow: "0 18px 40px rgba(var(--th-lo-rgb, 0,0,0), 0.35)",
};

/** One table's tile, in the style the planner chose. */
function GameCard({ game, onOpen, style, coin }: { game: HallGame; onOpen: () => void; style: TileStyle; coin: number }) {
  // A centred name shrinks to its tile's width (a narrow cover screen) rather than being cut off.
  const name = (size: number, align: "center" | "left") =>
    align === "center" ? (
      <span style={{ containerType: "inline-size", width: "100%", display: "block", textAlign: "center" }}>
        <span
          style={{
            display: "block",
            fontSize: `min(${size}px, ${Math.floor(170 / Math.max(6, game.name.length))}cqi)`,
            fontWeight: 700,
            lineHeight: 1.15,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {game.name}
        </span>
      </span>
    ) : (
      <span style={{ fontSize: size, fontWeight: 700, lineHeight: 1.15, maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: align }}>{game.name}</span>
    );
  const native = (size: number) => (
    <span style={{ fontFamily: SERIF, fontSize: size, color: GOLD_DEEP, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{game.native}</span>
  );
  let content: ReactNode;
  let layout: CSSProperties;
  if (style === "card") {
    layout = { flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start", gap: 12, padding: 20, textAlign: "left" };
    content = (
      <>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <GameCoin game={game} size={coin} />
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            {name(22, "left")}
            {native(15)}
          </div>
        </div>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45, color: INK_DIM, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{game.blurb}</p>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", overflow: "hidden", maxHeight: 26 }}>
          {game.chips.map((chip) => (
            <span
              key={chip}
              style={{
                height: 26,
                padding: "0 10px",
                borderRadius: 999,
                border: "1px solid rgba(242,177,52,0.45)",
                color: GOLD_SOFT,
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                fontFamily: SERIF,
              }}
            >
              {chip}
            </span>
          ))}
        </div>
      </>
    );
  } else if (style === "stack") {
    layout = { flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 6px" };
    content = (
      <>
        <GameCoin game={game} size={coin} />
        <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1, minWidth: 0, width: "100%" }}>
          {name(16, "center")}
          {native(12)}
        </span>
      </>
    );
  } else if (style === "row") {
    layout = { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 12, padding: "0 12px" };
    content = (
      <>
        <GameCoin game={game} size={coin} />
        <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flex: 1 }}>
          {name(16, "left")}
          {native(12)}
        </span>
      </>
    );
  } else if (style === "small") {
    layout = { flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, padding: "4px" };
    content = (
      <>
        <GameCoin game={game} size={coin} />
        {name(13, "center")}
      </>
    );
  } else {
    layout = { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 6px" };
    content = (
      <>
        <GameCoin game={game} size={coin} />
        {name(13, "left")}
      </>
    );
  }
  return (
    <button
      type="button"
      className="ojk-btn"
      onClick={onOpen}
      aria-label={`Open ${game.name}`}
      title={style === "card" ? undefined : game.blurb}
      style={{
        ...glass,
        borderRadius: style === "mini" || style === "small" ? 14 : 18,
        border: "1px solid rgba(242,177,52,0.6)",
        display: "flex",
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
        boxSizing: "border-box",
        color: INK,
        fontFamily: SANS,
        cursor: "pointer",
        ...layout,
      }}
    >
      {content}
    </button>
  );
}

function GameNightDoor({ onOpen, compact, short = false }: { onOpen: () => void; compact: boolean; short?: boolean }) {
  const inner = (
    <>
      {[
        [120, 14, 3, 0.8],
        [200, 56, 2, 0.6],
        [300, 22, 3, 0.5],
      ].map(([right, top, size, o], i) => (
        <span key={i} aria-hidden="true" style={{ position: "absolute", right, top, width: size, height: size, borderRadius: "50%", background: CREAM, opacity: o }} />
      ))}
      <Coin glyph={GAME_NIGHT.glyph} size={short ? 32 : compact ? 44 : 56} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
        <span style={{ fontSize: short ? 15 : compact ? 17 : 20, fontWeight: 700 }}>{GAME_NIGHT.name}</span>
        {!short && (
          <span
            style={{
              fontSize: compact ? 12 : 15,
              lineHeight: 1.35,
              color: INK_DIM,
              ...(compact ? { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" } : null),
            }}
          >
            {GAME_NIGHT.available ? GAME_NIGHT.blurb : `${GAME_NIGHT.blurb} ${GAME_NIGHT.arrives}.`}
          </span>
        )}
      </div>
      {GAME_NIGHT.available && (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style={{ stroke: GOLD_SOFT }} strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      )}
    </>
  );
  const style: CSSProperties = {
    position: "relative",
    overflow: "hidden",
    borderRadius: 18,
    padding: short ? "6px 12px" : compact ? "10px 14px" : "14px 20px",
    flex: "none",
    display: "flex",
    alignItems: "center",
    gap: compact ? 12 : 18,
    textAlign: "left",
    color: INK,
    fontFamily: SANS,
    background: `var(--th-room, radial-gradient(ellipse at 20% 50%, #1f5f5a 0%, #143e4c 50%, #0a1828 100%))`,
    border: "1px solid rgba(242,177,52,0.45)",
    boxShadow: "0 18px 40px rgba(var(--th-lo-rgb, 0,0,0), 0.35)",
  };
  if (!GAME_NIGHT.available) {
    return (
      <div style={{ ...style, opacity: 0.7 }} aria-label={`${GAME_NIGHT.name}: ${GAME_NIGHT.arrives}`}>
        {inner}
      </div>
    );
  }
  return (
    <button type="button" className="ojk-btn" onClick={onOpen} aria-label="Open Game Night" style={{ ...style, cursor: "pointer" }}>
      {inner}
    </button>
  );
}

/** The menu's faint gold rings around the coin. */
function Rings() {
  return (
    <div aria-hidden="true" style={{ position: "fixed", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {[260, 420, 600, 820].map((d, i) => (
        <div
          key={d}
          style={{
            position: "absolute",
            left: "50%",
            top: 110,
            width: d,
            height: d,
            marginLeft: -d / 2,
            marginTop: -d / 2,
            borderRadius: "50%",
            border: `1px solid rgba(242,177,52,${[0.22, 0.14, 0.09, 0.06][i]})`,
          }}
        />
      ))}
    </div>
  );
}
