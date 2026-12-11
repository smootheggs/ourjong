import type { NightPlayer } from "@ourjong/night";
import { Coin, Glass, Ivory, PlayerToken, SectionLabel, TextButton } from "../../ui/kit";
import { ACCENT, CREAM, HAND, INK, INK_DIM, SANS, SERIF } from "../../ui/theme";
import { colourOf, DieFace, Mask, Note } from "../parts";
import type { CSSProperties, ReactNode } from "react";

/** Game Night's front door (mockup "Game Night · Y700 upright"). */
export function NightHome({
  players,
  firstPlayer,
  onBack,
  onPlayers,
  onKit,
  onScorer,
  onCrossword,
  onTycoon,
  bankOpen = false,
  onImposter,
  onWhoAmI,
  onPacks,
  onTonight,
}: {
  players: readonly NightPlayer[];
  firstPlayer: NightPlayer | null;
  onBack: () => void;
  onPlayers: () => void;
  onKit: () => void;
  onScorer: () => void;
  onCrossword: () => void;
  onTycoon: () => void;
  /** A Property Tycoon game is in progress. */
  bankOpen?: boolean;
  onImposter: () => void;
  onWhoAmI: () => void;
  onPacks: () => void;
  onTonight: () => void;
}) {
  const rots = [-4, 3, -2, 4, -3, 2, -1, 3, -4, 2];
  return (
    <>
      <svg aria-hidden="true" width="64" height="64" viewBox="0 0 100 100" style={{ position: "absolute", right: 40, top: 56, opacity: 0.85 }}>
        <path d="M62 10a40 40 0 1 0 28 62A34 34 0 1 1 62 10z" style={{ fill: CREAM }} />
      </svg>
      <div style={{ display: "flex" }}>
        <Coin glyph="麻" size={44} onClick={onBack} label="Back to the Game Hall" />
      </div>
      <header style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center", marginTop: 8 }}>
        <Coin glyph="夜" size={96} />
        <h1 style={{ margin: "12px 0 0", fontFamily: SERIF, fontSize: "clamp(38px, 9vw, 52px)", color: CREAM }}>Game Night</h1>
        <p style={{ margin: 0, fontSize: 17, color: INK_DIM, maxWidth: 520 }}>Helpers for the board games on your table, and party games to pass around</p>
      </header>

      <Glass label="Tonight's table" style={{ marginTop: 28, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 18, fontWeight: 700 }}>Tonight's table</span>
          {firstPlayer && <Note>{firstPlayer.name} goes first!</Note>}
        </div>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
          {players.map((p, i) => (
            <div key={p.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: 56 }}>
              <PlayerToken name={p.name} colour={colourOf(p)} size={46} rotate={rots[i % rots.length]} />
              <span style={{ fontSize: 13, color: INK_DIM, maxWidth: 56, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
            </div>
          ))}
          <button
            type="button"
            className="ojk-btn"
            onClick={onPlayers}
            aria-label={players.length === 0 ? "Add players" : "Change players"}
            style={{ width: players.length === 0 ? "auto" : 46, minWidth: 46, height: 60, padding: players.length === 0 ? "0 16px" : 0, borderRadius: 8, border: "1.5px dashed rgba(255,227,161,0.6)", background: "transparent", color: "var(--th-gold-soft, #ffe3a1)", fontSize: players.length === 0 ? 15 : 26, cursor: "pointer" }}
          >
            {players.length === 0 ? "+ Who's playing?" : "+"}
          </button>
        </div>
      </Glass>

      <SectionLabel>On the table</SectionLabel>
      <div style={grid}>
        <Card onClick={onKit} icon={<div style={{ display: "flex", gap: 6 }}><DieFace sides={6} face={4} size={36} rotate={-8} /><div style={{ marginTop: 18 }}><DieFace sides={6} face={6} size={36} rotate={10} /></div></div>} name="Night kit" line="Dice, timers, a score pad and who goes first" />
        <Card onClick={onScorer} icon={<TileTrio />} name="Mahjong scorer" line="Tap in a winning hand from a real table" tag="香港 · 台灣" />
        <Card onClick={onCrossword} icon={<Letters />} name="Crossword Tiles" line="Score words, check them, count the bag" tag="Word check" />
        <Card onClick={onTycoon} icon={<House />} name="Property Tycoon" line="The bank: cash, rent and mortgages" tag={bankOpen ? "Bank open" : "Your edition"} />
      </div>

      <SectionLabel>Party games · pass the device</SectionLabel>
      <div style={grid}>
        <Card onClick={onImposter} icon={<Mask width={86} />} name="Imposter" line="Everyone knows the word but one" tag="3–10 players" accent="rgba(232,106,122,0.7)" />
        <Card onClick={onWhoAmI} icon={<QuestionTiles />} name="Who Am I?" line="Phone to the forehead, tilt to answer" tag="2+ players" accent="rgba(180,140,255,0.7)" />
      </div>

      <div style={{ flex: 1, minHeight: 24 }} />
      <nav aria-label="More" style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <TextButton onClick={onPacks}>Word packs</TextButton>
        <span aria-hidden="true" style={{ color: INK_DIM }}>·</span>
        <TextButton onClick={onTonight}>Tonight</TextButton>
        <span aria-hidden="true" style={{ color: INK_DIM }}>·</span>
        <TextButton onClick={onBack}>Back to the hall</TextButton>
      </nav>
    </>
  );
}

const grid: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 14 };

function Card({ icon, name, line, onClick, soon, tag, accent }: { icon: ReactNode; name: string; line: string; onClick?: () => void; soon?: string; tag?: string; accent?: string }) {
  const style: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 16,
    minHeight: 104,
    padding: "16px 18px",
    boxSizing: "border-box",
    borderRadius: 18,
    background: "linear-gradient(180deg, var(--th-glass, rgba(18,40,52,0.84)), var(--th-glass, rgba(8,18,28,0.84)))",
    border: `1px solid ${accent ?? "rgba(var(--th-hi-rgb, 255,255,255), 0.10)"}`,
    color: INK,
    fontFamily: SANS,
    textAlign: "left",
  };
  const inner = (
    <>
      <div aria-hidden="true" style={{ width: 88, height: 72, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
        {icon}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <span style={{ fontSize: 18, fontWeight: 700 }}>{name}</span>
        <span style={{ fontSize: 14, lineHeight: 1.35, color: INK_DIM }}>{line}</span>
        {tag && !soon && <span style={{ alignSelf: "flex-start", height: 24, padding: "0 10px", borderRadius: 999, border: "1px solid rgba(242,177,52,0.45)", color: "var(--th-gold-soft, #ffe3a1)", fontSize: 12, display: "flex", alignItems: "center" }}>{tag}</span>}
        {soon && <span style={{ fontSize: 13, color: INK_DIM, fontFamily: HAND }}>{soon}</span>}
      </div>
    </>
  );
  if (!onClick || soon) return <div aria-label={soon ? `${name}: ${soon}` : name} style={{ ...style, opacity: soon ? 0.6 : 1 }}>{inner}</div>;
  return (
    <button type="button" className="ojk-btn" onClick={onClick} aria-label={`Open ${name}`} style={{ ...style, cursor: "pointer" }}>
      {inner}
    </button>
  );
}

function TileTrio() {
  return (
    <div style={{ display: "flex", gap: 3 }}>
      <Ivory w={28} h={38} rotate={-6}><span style={{ fontFamily: SERIF, fontSize: 18, fontWeight: 700, color: "#c62828" }}>中</span></Ivory>
      <Ivory w={28} h={38} rotate={2}><span style={{ fontFamily: SERIF, fontSize: 18, fontWeight: 700, color: "#1f7a4a" }}>發</span></Ivory>
      <Ivory w={28} h={38} rotate={7}><span style={{ fontFamily: SERIF, fontSize: 12, color: "#1e5aa8", border: "1.5px solid #1e5aa8", padding: "4px 3px", borderRadius: 2 }}>白</span></Ivory>
    </div>
  );
}

function Letters() {
  const L = ({ ch, v, r }: { ch: string; v: number; r: number }) => (
    <Ivory w={32} h={34} rotate={r}>
      <span style={{ fontSize: 18, fontWeight: 800, lineHeight: 1 }}>
        {ch}
        <sub style={{ fontSize: 9, fontWeight: 700 }}>{v}</sub>
      </span>
    </Ivory>
  );
  return (
    <div style={{ display: "flex", gap: 3 }}>
      <L ch="Q" v={10} r={-5} />
      <L ch="U" v={1} r={3} />
      <L ch="Z" v={10} r={-2} />
    </div>
  );
}

function House() {
  return (
    <svg viewBox="0 0 80 64" width="80" height="64" aria-hidden="true">
      <path d="M8 34L30 14l22 20v24H8z" fill={ACCENT.mint} stroke="#0f3d2e" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x="24" y="42" width="12" height="16" fill="#0f3d2e" />
      <circle cx="60" cy="40" r="15" fill="#ffd978" stroke="#9a6410" strokeWidth="2.5" />
      <text x="60" y="46" textAnchor="middle" fontSize="17" fontWeight="800" fill="#6b4508" fontFamily="system-ui">$</text>
    </svg>
  );
}

function QuestionTiles() {
  return (
    <div style={{ position: "relative", width: 84, height: 72 }}>
      <Ivory w={46} h={60} rotate={-10} style={{ position: "absolute", left: 6, top: 4 }}><span style={{ fontSize: 34, fontWeight: 800, color: "#7a4fd0" }}>?</span></Ivory>
      <Ivory w={46} h={60} rotate={9} style={{ position: "absolute", left: 34, top: 10 }}><span style={{ fontSize: 34, fontWeight: 800, color: "#7a4fd0" }}>!</span></Ivory>
    </div>
  );
}
