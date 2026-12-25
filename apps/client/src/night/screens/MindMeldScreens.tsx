import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { BANDS, WIN_SCORE, COOP_CARDS, mindMeldWinner, reveal, setCall, setClue, setNeedle } from "@ourjong/night";
import type { MindMeldGame, NightPlayer } from "@ourjong/night";
import { Glass, GlassButton, GoldButton, ScreenHeader, SectionLabel, TextButton, Title } from "../../ui/kit";
import { CREAM, INK, INK_DIM, SANS, SERIF } from "../../ui/theme";
import { chime, haptic } from "../../feedback";
import { Note } from "../parts";

export const TEAL = "#3cc9b5";
const TEAL_ON = "linear-gradient(180deg, #7fe3d3, #3cc9b5)";

const nameOf = (players: readonly NightPlayer[], id: string) => players.find((p) => p.id === id)?.name ?? "";

/** Who's on which team (alternating seats), or everyone together below four players. */
export function MindMeldSetup({ players, onStart, onPlayers, onBack }: { players: readonly NightPlayer[]; onStart: () => void; onPlayers: () => void; onBack: () => void }) {
  const coop = players.length < 4;
  const problem = players.length < 2 ? "Mind Meld needs at least 2 players" : null;
  const teams = coop ? [players] : [players.filter((_, i) => i % 2 === 0), players.filter((_, i) => i % 2 === 1)];
  return (
    <>
      <ScreenHeader glyph="夜" title="Mind Meld" onBack={onBack} backLabel="Back to Game Night" />
      <Title center sub="One player sees where the target hides on the dial and gives a clue. Their team turns the needle to where the clue belongs.">
        Read each other's minds
      </Title>
      <SectionLabel>{coop ? "Everyone together" : "Teams"}</SectionLabel>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {teams.map((t, i) => (
          <Glass key={i} style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700, minWidth: 86 }}>{coop ? "Your team" : i === 0 ? "Team Owl" : "Team Fox"}</span>
            <span style={{ color: INK_DIM, fontSize: 14 }}>{t.map((p) => p.name).join(", ") || "Nobody yet"}</span>
          </Glass>
        ))}
        {players.length < 4 && <TextButton onClick={onPlayers}>{players.length < 2 ? "Add players" : "Four or more players make two teams"}</TextButton>}
      </div>
      <SectionLabel>How it scores</SectionLabel>
      <Glass style={{ padding: "10px 14px", fontSize: 14, lineHeight: 1.5, color: INK_DIM }}>
        {coop
          ? `Seven cards. Right on the target scores 4, close scores 3, nearby scores 2. Aim for ${COOP_CARDS * 3} or more.`
          : `Right on the target scores 4, close 3, nearby 2. Then the other team says whether the target is left or right of the needle, for 1 point. First to ${WIN_SCORE}.`}
      </Glass>
      <div style={{ flex: 1, minHeight: 24 }} />
      <p role="status" style={{ margin: "0 0 10px", textAlign: "center", fontSize: 13, color: problem ? "#ffb4c0" : INK_DIM }}>
        {problem ?? `${players.length} players`}
      </p>
      <GoldButton disabled={problem !== null} onClick={onStart}>
        Deal the first card
      </GoldButton>
    </>
  );
}

/** The dial: a half circle from the left idea to the right, the needle, and the target's bands. */
export function Dial({
  left,
  right,
  needle,
  target,
  showTarget,
  onNeedle,
  width,
}: {
  left: string;
  right: string;
  needle: number;
  target: number;
  showTarget: boolean;
  onNeedle?: (v: number) => void;
  width: number;
}) {
  const svg = useRef<SVGSVGElement | null>(null);
  const cx = 200;
  const cy = 200;
  const r = 180;
  const pt = (v: number, rr = r): [number, number] => {
    const a = Math.PI * (1 - v);
    return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)];
  };
  const wedge = (a: number, b: number) => {
    const [x1, y1] = pt(Math.max(0, a));
    const [x2, y2] = pt(Math.min(1, b));
    return `M${cx} ${cy} L${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
  };
  const drag = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!onNeedle || !svg.current) return;
    const box = svg.current.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 400 - cx;
    const y = cy - ((e.clientY - box.top) / box.height) * 220;
    const a = Math.atan2(Math.max(0, y), x);
    onNeedle(1 - a / Math.PI);
  };
  const [nx, ny] = pt(needle, r * 0.94);
  const bands: [number, number, string, string][] = [
    [target - BANDS.two, target - BANDS.three, "#7fd9cc", "2"],
    [target - BANDS.three, target - BANDS.four, TEAL, "3"],
    [target - BANDS.four, target + BANDS.four, "#e8774f", "4"],
    [target + BANDS.four, target + BANDS.three, TEAL, "3"],
    [target + BANDS.three, target + BANDS.two, "#7fd9cc", "2"],
  ];
  return (
    <div style={{ width, maxWidth: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: SERIF, fontWeight: 700, fontSize: Math.max(18, Math.min(30, width / 16)), color: CREAM, padding: "0 4px 6px" }}>
        <span>← {left}</span>
        <span>{right} →</span>
      </div>
      <svg
        ref={svg}
        viewBox="0 0 400 220"
        width="100%"
        role="slider"
        aria-label={`Dial from ${left} to ${right}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(needle * 100)}
        tabIndex={onNeedle ? 0 : -1}
        onKeyDown={(e) => {
          if (!onNeedle) return;
          if (e.key === "ArrowLeft") onNeedle(needle - 0.01);
          if (e.key === "ArrowRight") onNeedle(needle + 0.01);
        }}
        onPointerDown={(e) => {
          if (!onNeedle) return;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          drag(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons) drag(e);
        }}
        style={{ display: "block", touchAction: "none", cursor: onNeedle ? "grab" : "default" }}
      >
        <defs>
          <radialGradient id="mm-hub" cx="35%" cy="30%" r="70%">
            <stop offset="0" stopColor="#fff3c4" />
            <stop offset="0.4" stopColor="#ffd978" />
            <stop offset="1" stopColor="#9a6410" />
          </radialGradient>
          <linearGradient id="mm-shut" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1d5d66" />
            <stop offset="1" stopColor="#0e3a44" />
          </linearGradient>
        </defs>
        <path d={`M${cx - r - 14} ${cy} A${r + 14} ${r + 14} 0 0 1 ${cx + r + 14} ${cy} Z`} fill="#0c1a24" stroke="#c9a35a" strokeWidth={3} />
        <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy} Z`} fill={showTarget ? "#f3ecd8" : "url(#mm-shut)"} />
        {showTarget &&
          bands.map(([a, b, colour, n], i) => {
            const [tx, ty] = pt((a + b) / 2, r * 0.84);
            return (
              <g key={i}>
                <path d={wedge(a, b)} fill={colour} />
                <text x={tx} y={ty + 5} textAnchor="middle" fontSize={14} fontWeight={700} fill="#10232a" fontFamily={SANS}>
                  {n}
                </text>
              </g>
            );
          })}
        {Array.from({ length: 19 }, (_, i) => {
          const [x1, y1] = pt(i / 18);
          const [x2, y2] = pt(i / 18, r + (i % 3 === 0 ? 10 : 6));
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#c9a35a" strokeWidth={2} />;
        })}
        <path
          d={`M${pt(needle + 0.5, 10).join(" ")} L${nx.toFixed(1)} ${ny.toFixed(1)} L${pt(needle - 0.5, 10).join(" ")} Z`}
          fill="#c0392b"
          stroke="#6e1a12"
          strokeWidth={1.5}
          transform={`rotate(0)`}
        />
        <circle cx={cx} cy={cy} r={22} fill="url(#mm-hub)" stroke="#6b4508" strokeWidth={2} />
      </svg>
    </div>
  );
}

type Stage = "pass" | "secret" | "guess" | "reveal";

/** One card at a time: the psychic's secret, the team's guess, the reveal; then the next card. */
export function MindMeldPlay({
  game,
  onGame,
  onDeal,
  players,
  onQuit,
}: {
  game: MindMeldGame;
  onGame: (g: MindMeldGame) => void;
  onDeal: () => void;
  players: readonly NightPlayer[];
  onQuit: () => void;
}) {
  const [stage, setStage] = useState<Stage>("pass");
  const t = game.turn;
  if (!t) return null;
  const psychic = nameOf(players, t.psychic);
  const team = game.teams[t.team]!;
  const other = game.coop ? null : game.teams[1 - t.team]!;
  const width = Math.min(640, typeof window === "undefined" ? 360 : window.innerWidth - 40);
  const scores = (
    <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
      {game.teams.map((x, i) => (
        <Glass key={i} style={{ padding: "6px 14px", display: "flex", alignItems: "baseline", gap: 8, border: i === t.team && !t.revealed ? `1px solid ${TEAL}` : undefined }}>
          <span style={{ fontSize: 14 }}>{x.name}</span>
          <Note size={30} colour={CREAM}>
            {x.score}
          </Note>
        </Glass>
      ))}
    </div>
  );

  if (stage === "pass") {
    return (
      <>
        <ScreenHeader glyph="夜" title="Mind Meld" onBack={onQuit} backLabel="Stop playing" />
        {scores}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, textAlign: "center" }}>
          <p style={{ margin: 0, color: INK_DIM }}>{game.coop ? `Card ${game.played + 1} of ${COOP_CARDS}` : `${team.name}'s turn`}</p>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 40, color: CREAM }}>Pass to {psychic}</h1>
          <p style={{ margin: 0, color: INK_DIM, maxWidth: 340 }}>Only {psychic} looks at the next screen: it shows where the target is.</p>
          <GoldButton onClick={() => setStage("secret")}>I'm {psychic}: show me</GoldButton>
        </div>
      </>
    );
  }

  if (stage === "secret") {
    return (
      <>
        <ScreenHeader glyph="夜" title="Mind Meld" onBack={onQuit} backLabel="Stop playing" />
        <p style={{ margin: "0 auto", padding: "6px 14px", borderRadius: 999, background: "rgba(60,201,181,0.16)", border: `1px solid ${TEAL}`, color: "#9ff0e3", fontSize: 13, fontWeight: 600 }}>
          Only {psychic} looks
        </p>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 16 }}>
          <Dial left={t.spectrum[0]} right={t.spectrum[1]} needle={t.target} target={t.target} showTarget width={width} />
        </div>
        <label htmlFor="mm-clue" style={{ display: "block", margin: "18px 4px 8px", fontSize: 12, letterSpacing: 1.3, color: INK_DIM, fontWeight: 600 }}>
          YOUR CLUE (OR SAY IT OUT LOUD)
        </label>
        <input
          id="mm-clue"
          value={t.clue}
          onChange={(e) => onGame(setClue(game, e.target.value))}
          placeholder="One thing, a name or a phrase"
          style={{
            boxSizing: "border-box",
            width: "100%",
            height: 56,
            padding: "0 18px",
            borderRadius: 16,
            border: `1px solid ${TEAL}`,
            background: "rgba(0,0,0,0.3)",
            color: CREAM,
            fontFamily: "Caveat, cursive",
            fontSize: 28,
          }}
        />
        <div style={{ flex: 1, minHeight: 20 }} />
        <GoldButton onClick={() => setStage("guess")}>Hide the target, show the team</GoldButton>
      </>
    );
  }

  const guessing = stage === "guess";
  return (
    <>
      <ScreenHeader glyph="夜" title="Mind Meld" onBack={onQuit} backLabel="Stop playing" />
      {scores}
      <div style={{ textAlign: "center", marginTop: 10 }}>
        <p style={{ margin: 0, fontSize: 13, letterSpacing: 1.3, color: INK_DIM, fontWeight: 600 }}>{psychic.toUpperCase()}'S CLUE</p>
        <Note size={44} colour={CREAM}>
          {t.clue ? `“${t.clue}”` : "(said out loud)"}
        </Note>
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
        <Dial left={t.spectrum[0]} right={t.spectrum[1]} needle={t.needle} target={t.target} showTarget={!guessing} onNeedle={guessing ? (v) => onGame(setNeedle(game, v)) : undefined} width={width} />
      </div>
      {guessing ? (
        <>
          <p style={{ margin: "10px 0 0", textAlign: "center", color: INK_DIM, fontSize: 14 }}>
            {team.name === "Everyone" ? "Turn the needle together." : `${team.name}: turn the needle together.`} {psychic} stays quiet.
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 8 }}>
            <GlassButton label="Nudge the needle left" onClick={() => onGame(setNeedle(game, t.needle - 0.01))} style={{ width: 64 }}>
              ‹
            </GlassButton>
            <GlassButton label="Nudge the needle right" onClick={() => onGame(setNeedle(game, t.needle + 0.01))} style={{ width: 64 }}>
              ›
            </GlassButton>
          </div>
          {other && (
            <Glass label={`${other.name}, for 1 point`} style={{ marginTop: 12, padding: "10px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ fontSize: 14 }}>{other.name}: is the target left or right of the needle?</span>
              <div role="radiogroup" aria-label={`${other.name}'s call`} style={{ display: "flex", gap: 8 }}>
                {(["left", "right"] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    role="radio"
                    aria-checked={t.call === side}
                    className="ojk-btn"
                    onClick={() => onGame(setCall(game, side))}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      borderRadius: 999,
                      border: t.call === side ? 0 : "1px solid rgba(255,255,255,0.22)",
                      background: t.call === side ? TEAL_ON : "transparent",
                      color: t.call === side ? "#072a26" : INK,
                      fontWeight: t.call === side ? 700 : 500,
                      fontFamily: SANS,
                      fontSize: 15,
                      cursor: "pointer",
                    }}
                  >
                    {side === "left" ? "← Left" : "Right →"}
                  </button>
                ))}
              </div>
            </Glass>
          )}
          <div style={{ flex: 1, minHeight: 16 }} />
          <GoldButton
            onClick={() => {
              const next = reveal(game);
              onGame(next);
              setStage("reveal");
              if (next.turn!.points > 0) chime();
              haptic(next.turn!.points >= 3 ? [30, 40, 30] : 20);
            }}
          >
            Open the shutter
          </GoldButton>
        </>
      ) : (
        <>
          <p role="status" style={{ margin: "12px 0 0", textAlign: "center", fontSize: 18, fontWeight: 700, color: CREAM }}>
            {t.points > 0 ? `${team.name === "Everyone" ? "You" : team.name} score${team.name === "Everyone" ? "" : "s"} ${t.points}!` : "Missed this time."}
            {other && t.callPoint > 0 ? ` ${other.name} called it: +1.` : ""}
          </p>
          <div style={{ flex: 1, minHeight: 16 }} />
          {game.over ? (
            <MindMeldOver game={game} onQuit={onQuit} />
          ) : (
            <GoldButton
              onClick={() => {
                onDeal();
                setStage("pass");
              }}
            >
              Next card
            </GoldButton>
          )}
        </>
      )}
    </>
  );
}

function MindMeldOver({ game, onQuit }: { game: MindMeldGame; onQuit: () => void }) {
  const w = mindMeldWinner(game);
  return (
    <Glass style={{ padding: 16, textAlign: "center", display: "flex", flexDirection: "column", gap: 10 }}>
      <span style={{ fontFamily: SERIF, fontSize: 28, fontWeight: 700, color: CREAM }}>
        {game.coop ? `${game.teams[0]!.score} points together` : w === null ? "A tie!" : `${game.teams[w]!.name} wins!`}
      </span>
      <GoldButton onClick={onQuit}>Done</GoldButton>
    </Glass>
  );
}
