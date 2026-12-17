import { PieceIcon } from "../chess/Pieces";
import { StoneIcon } from "../go/GoBoard";
import type { CSSProperties } from "react";
import { FAMILIES, GAME_NIGHT, HALL_GAMES } from "../hall/games";
import { updateSettings, useSettings } from "../settings";
import type { AreaId, HallGame } from "../hall/games";
import { Coin, GoldButton, Ivory, TextButton } from "../ui/kit";
import { COMPACT_QUERY, useMedia } from "../ui/useMedia";
import { COIN_GRADIENT, CREAM, FELT, FELT_BASE, GLASS_BG, GOLD_DEEP, GOLD_SOFT, INK, INK_DIM, SANS, SERIF } from "../ui/theme";

/**
 * The Game Hall (mockup "Game Hall · Y700 upright"): one coin, the title, a card to resume what
 * you were playing, a card per table and the door to Game Night.
 *
 * On a phone (or a short screen) it packs down so it fits without scrolling: the mascot sits
 * beside the title, and each table is a small tile (coin and name) in a 2×2 grid, or one row of
 * four on a phone turned on its side.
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
  /** Games to pick up where they were left. */
  resumes: readonly { id: AreaId; title: string; detail: string; onResume: () => void }[];
}) {
  const compact = useMedia(COMPACT_QUERY);
  const { hallTab } = useSettings();
  const games = HALL_GAMES.filter((g) => g.family === hallTab);
  const sideways = useMedia("(max-height: 599px) and (min-width: 600px)");
  const portrait = useMedia("(orientation: portrait)");
  const narrow = useMedia("(max-width: 399px)");
  // A room with more than four tables shows them as small tiles, in as many columns as fit the screen.
  const n = games.length;
  const dense = compact || n > 4;
  const columns = sideways ? (n <= 6 ? n : Math.ceil(n / 2)) : n <= 4 ? 2 : portrait ? (n <= 9 ? 3 : narrow ? 4 : 3) : n <= 6 ? 3 : 4;
  const rows = Math.ceil(n / columns);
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
          // A little wider on big tablets, and the cards sit in the middle of a tall screen
          // (the two flexible spacers) rather than leaving its lower half bare.
          maxWidth: "clamp(760px, 74vmin, 880px)",
          margin: "0 auto",
          minHeight: "100%",
          ...(dense ? { height: "100%" } : null),
          boxSizing: "border-box",
          padding: "max(40px, calc(var(--safe-top) + 24px)) max(18px, var(--safe-right)) max(24px, var(--safe-bottom)) max(18px, var(--safe-left))",
          display: "flex",
          flexDirection: "column",
          gap: sideways ? 8 : compact ? 12 : 18,
          ...(compact ? { paddingTop: "max(16px, calc(var(--safe-top) + 10px))", paddingBottom: "max(10px, var(--safe-bottom))" } : null),
        }}
      >
        <div aria-hidden="true" style={{ flex: "1 1 0", maxHeight: compact ? "3vh" : "8vh" }} />
        {compact ? (
          <header style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12 }}>
            <img
              src={`${import.meta.env.BASE_URL}sloth-lynx.svg`}
              alt=""
              width={64}
              height={56}
              draggable={false}
              style={{ width: 76, height: "auto", display: "block", flex: "none", filter: "drop-shadow(0 6px 10px rgba(var(--th-lo-rgb, 0,0,0), 0.35))", userSelect: "none" }}
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 32, lineHeight: 1.05, fontWeight: 700, color: CREAM, letterSpacing: 0.5 }}>SlothLynx</h1>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.35, color: INK_DIM }}>Tiles, boards and cards · offline</p>
            </div>
          </header>
        ) : (
          <header style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
            {/* The app's mascot, the same art as the launcher icon: a sloth riding a lynx. */}
            <img
              src={`${import.meta.env.BASE_URL}sloth-lynx.svg`}
              alt=""
              width={64}
              height={56}
              draggable={false}
              style={{ width: "clamp(132px, 26vmin, 200px)", height: "auto", display: "block", filter: "drop-shadow(0 10px 18px rgba(var(--th-lo-rgb, 0,0,0), 0.35))", userSelect: "none" }}
            />
            <h1 style={{ margin: "4px 0 0", fontFamily: SERIF, fontSize: "clamp(40px, 9vw, 54px)", fontWeight: 700, color: CREAM, letterSpacing: 0.5 }}>SlothLynx</h1>
            <p style={{ margin: 0, fontSize: 17, color: INK_DIM }}>Tile, board and card games · offline</p>
          </header>
        )}

        {resumes.map((resume) => (
          <section
            key={resume.id}
            aria-label={`Continue ${resume.title}`}
            style={{ ...glass, padding: compact ? "8px 8px 8px 12px" : "14px 14px 14px 20px", display: "flex", alignItems: "center", gap: compact ? 10 : 16, flexWrap: compact ? "nowrap" : "wrap" }}
          >
            <div aria-hidden="true" style={{ display: "flex", gap: 4, flex: "none", ...(compact ? { transform: "scale(0.8)", transformOrigin: "left center", marginRight: -14 } : null) }}>
              {resume.id === "go" ? (
                <span style={{ display: "flex", gap: 3, padding: 5, borderRadius: 8, background: "linear-gradient(150deg, #e8c47e, #c8954a)" }}>
                  <StoneIcon colour={1} size={24} />
                  <StoneIcon colour={2} size={24} />
                  <StoneIcon colour={1} size={24} />
                </span>
              ) : resume.id === "chess" ? (
                <span style={{ display: "flex", gap: 2, padding: 4, borderRadius: 8, background: "rgba(var(--th-lo-rgb, 0,0,0), 0.28)" }}>
                  {(["n", "q", "k"] as const).map((k) => (
                    <span key={k} style={{ width: 30, height: 30, display: "block" }}>
                      <PieceIcon kind={k} white />
                    </span>
                  ))}
                </span>
              ) : resume.id === "rummy" ? (
                <>
                  <NumberTile n={7} />
                  <NumberTile n={8} />
                  <NumberTile n={9} />
                </>
              ) : (
                <>
                  <MiniTile top="三" bottom="萬" />
                  <MiniTile top="五" bottom="筒" />
                  <Ivory w={30} h={40}>
                    <span style={{ fontFamily: SERIF, fontSize: 18, fontWeight: 700, color: "#c62828" }}>中</span>
                  </Ivory>
                </>
              )}
            </div>
            <div style={{ flex: "1 1 160px", minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
              <span style={{ fontSize: compact ? 15 : 17, fontWeight: 600 }}>{resume.title}</span>
              <span style={{ fontSize: compact ? 12 : 14, color: INK_DIM, whiteSpace: compact ? "nowrap" : undefined, overflow: "hidden", textOverflow: "ellipsis" }}>{resume.detail}</span>
            </div>
            <GoldButton onClick={resume.onResume} style={{ minHeight: compact ? 44 : 52, flex: "none" }} label={`Resume ${resume.title}`}>
              Resume
            </GoldButton>
          </section>
        ))}

        <div role="tablist" aria-label="Rooms" style={{ display: "flex", gap: 6, padding: 4, borderRadius: 999, background: "rgba(var(--th-lo-rgb, 0,0,0), 0.28)", alignSelf: "center", flex: "none" }}>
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
                  minWidth: compact ? 84 : 110,
                  minHeight: compact ? 38 : 44,
                  padding: "0 14px",
                  borderRadius: 999,
                  border: 0,
                  cursor: "pointer",
                  fontFamily: SANS,
                  fontSize: compact ? 15 : 16,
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

        <div
          id="hall-tables"
          role="tabpanel"
          aria-labelledby={`hall-tab-${hallTab}`}
          style={{
            display: "grid",
            gridTemplateColumns: dense ? `repeat(${columns}, minmax(0, 1fr))` : `repeat(auto-fit, minmax(min(100%, ${games.length > 2 ? 250 : 300}px), 1fr))`,
            gap: compact ? (rows > 3 ? 8 : 10) : 16,
            // On a tall phone the tiles grow into the room there is (up to a point) and show their blurb.
            ...(dense ? { flex: "1 1 auto", minHeight: 0, gridAutoRows: "minmax(0, 1fr)", maxHeight: sideways ? undefined : compact ? 560 : 680 } : null),
          }}
        >
          {games.map((game) => (
            <GameCard key={game.id} game={game} compact={dense} tight={compact && (rows >= 3 || (sideways && rows >= 2))} mini={sideways && rows >= 2} blurb={n <= 9} onOpen={() => onOpen(game.id)} />
          ))}
        </div>

        <GameNightDoor compact={compact} onOpen={onGameNight} />

        {!compact && <div style={{ flex: 1 }} />}
        <style>{HALL_CSS}</style>
        <nav aria-label="More" style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 10, ...(compact ? { marginBottom: -8 } : null) }}>
          <TextButton onClick={onSettings}>Settings</TextButton>
        </nav>
        <p style={{ margin: 0, textAlign: "center", fontSize: 12, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.55)" }}>SlothLynx {__APP_VERSION__}</p>
      </div>
    </main>
  );
}

/** A tall phone shows each tile's blurb; a short one keeps to coin and name. */
const HALL_CSS = `
.hall-more { display: none; }
@media (min-height: 900px) and (max-width: 599px) { .hall-more { display: -webkit-box; } }
`;

const glass: CSSProperties = {
  background: GLASS_BG,
  border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.10)",
  borderRadius: 18,
  boxShadow: "0 18px 40px rgba(var(--th-lo-rgb, 0,0,0), 0.35)",
};

function MiniTile({ top, bottom }: { top: string; bottom: string }) {
  return (
    <Ivory w={30} h={40}>
      <span style={{ fontFamily: SERIF, fontSize: 12, lineHeight: 1, color: "#1f2430" }}>{top}</span>
      <span style={{ fontFamily: SERIF, fontSize: 12, lineHeight: 1, color: bottom === "萬" ? "#c62828" : "#1e5aa8" }}>{bottom}</span>
    </Ivory>
  );
}

function NumberTile({ n }: { n: number }) {
  return (
    <Ivory w={30} h={40}>
      <span style={{ fontSize: 17, fontWeight: 800, color: "#1e5aa8", lineHeight: 1 }}>{n}</span>
    </Ivory>
  );
}

function GameCard({ game, onOpen, compact, tight = false, blurb = true, mini = false }: { game: HallGame; onOpen: () => void; compact: boolean; tight?: boolean; blurb?: boolean; mini?: boolean }) {
  const coin =
    game.id === "rummy" ? (
      <div
        aria-hidden="true"
        style={{
          width: compact ? 52 : 64,
          height: compact ? 52 : 64,
          borderRadius: "50%",
          background: COIN_GRADIENT,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flex: "none",
          boxShadow: "0 5px 0 #6b4508, 0 10px 24px rgba(var(--th-lo-rgb, 0,0,0), 0.45)",
        }}
      >
        <Ivory w={compact ? 24 : 30} h={compact ? 32 : 40}>
          <span style={{ fontSize: compact ? 19 : 24, fontWeight: 800, color: "#c62828" }}>7</span>
        </Ivory>
      </div>
    ) : (
      <Coin glyph={game.glyph} size={mini ? 26 : tight ? 40 : compact ? 52 : 64} />
    );
  // A short, wide screen: coin and name side by side.
  const tiny = (
    <>
      {coin}
      <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{game.name}</span>
    </>
  );
  const small = (
    <>
      {coin}
      <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1, minWidth: 0, width: "100%", textAlign: "center" }}>
        <span
          style={{
            fontSize: tight ? 13 : "clamp(13px, 4vw, 16px)",
            fontWeight: 700,
            lineHeight: 1.15,
            maxWidth: "100%",
            ...(tight ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } : null),
          }}
        >
          {game.name}
        </span>
        <span style={{ fontFamily: SERIF, fontSize: "clamp(11px, 3.2vw, 12px)", color: GOLD_DEEP, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
          {game.native}
        </span>
      </span>
      <span
        className={blurb ? "hall-more" : undefined}
        hidden={!blurb}
        style={{ fontSize: 12.5, lineHeight: 1.4, color: INK_DIM, WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}
      >
        {game.blurb}
      </span>
    </>
  );
  const body = (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        {game.id === "rummy" ? (
          <div
            aria-hidden="true"
            style={{
              width: 64,
              height: 64,
              borderRadius: "50%",
              background: COIN_GRADIENT,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flex: "none",
              boxShadow: "0 5px 0 #6b4508, 0 10px 24px rgba(var(--th-lo-rgb, 0,0,0), 0.45)",
            }}
          >
            <Ivory w={30} h={40}>
              <span style={{ fontSize: 24, fontWeight: 800, color: "#c62828" }}>7</span>
            </Ivory>
          </div>
        ) : (
          <Coin glyph={game.glyph} size={64} />
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <span style={{ fontSize: 22, fontWeight: 700 }}>{game.name}</span>
          <span style={{ fontFamily: SERIF, fontSize: 15, color: GOLD_DEEP }}>{game.native}</span>
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45, color: INK_DIM }}>{game.blurb}</p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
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
      <div style={{ flex: 1 }} />
      <span style={{ fontSize: 13, color: game.available ? GOLD_SOFT : INK_DIM }}>{game.available ? "Open the table" : game.arrives}</span>
    </>
  );
  const cardStyle: CSSProperties = compact
    ? {
        ...glass,
        padding: mini ? "2px 4px" : tight ? "6px 4px" : "14px 8px 12px",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: tight ? 4 : 8,
        minWidth: 0,
        minHeight: 0,
        textAlign: "center",
        ...(mini ? { flexDirection: "row" as const, gap: 6 } : null),
        color: INK,
        fontFamily: SANS,
      }
    : {
        ...glass,
        padding: 22,
        display: "flex",
        flexDirection: "column",
        gap: 14,
        minHeight: 232,
        textAlign: "left",
        color: INK,
        fontFamily: SANS,
      };
  if (!game.available) {
    return (
      <div aria-label={`${game.name}: ${game.arrives}`} style={{ ...cardStyle, opacity: 0.62 }}>
        {mini ? tiny : compact ? small : body}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="ojk-btn"
      onClick={onOpen}
      aria-label={`Open ${game.name}`}
      title={compact ? game.blurb : undefined}
      style={{ ...cardStyle, border: "1px solid rgba(242,177,52,0.65)", cursor: "pointer" }}
    >
      {mini ? tiny : compact ? small : body}
    </button>
  );
}

function GameNightDoor({ onOpen, compact }: { onOpen: () => void; compact: boolean }) {
  const inner = (
    <>
      {[
        [120, 14, 3, 0.8],
        [200, 56, 2, 0.6],
        [300, 22, 3, 0.5],
      ].map(([right, top, size, o], i) => (
        <span key={i} aria-hidden="true" style={{ position: "absolute", right, top, width: size, height: size, borderRadius: "50%", background: CREAM, opacity: o }} />
      ))}
      <Coin glyph={GAME_NIGHT.glyph} size={compact ? 44 : 64} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
        <span style={{ fontSize: compact ? 17 : 22, fontWeight: 700 }}>{GAME_NIGHT.name}</span>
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
    padding: compact ? "10px 14px" : "18px 22px",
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
