import { useEffect, useState } from "react";
import { ROUND_STYLES, addSlips, cleanSlip, fishbowlWinner, gotIt, nextRound, nextUp, skip, startPlay, startTurn, styleOf, teamTotal, timeUp, turnLeftMs, formatClock } from "@ourjong/night";
import type { FishbowlGame, NightPlayer, Rng, RoundStyle, Word } from "@ourjong/night";
import { Chip, Glass, GlassButton, GoldButton, ScreenHeader, SectionLabel, Segmented, TextButton, Title } from "../../ui/kit";
import { CREAM, INK, INK_DIM, SANS, SERIF } from "../../ui/theme";
import { chime, haptic } from "../../feedback";
import { Note, TimerRing } from "../parts";
import { useNow } from "../useNow";

export const LAGOON = "#5aa9ff";
const LAGOON_ON = "linear-gradient(180deg, #a9d2ff, #5aa9ff)";
export const FISHBOWL_TIMES = [45_000, 60_000, 90_000] as const;
export const SLIP_COUNTS = [3, 4, 5] as const;

const nameOf = (players: readonly NightPlayer[], id: string) => players.find((p) => p.id === id)?.name ?? "";

export interface FishbowlSettings {
  readonly rounds: readonly RoundStyle[];
  readonly turnMs: number;
  readonly slipsEach: number;
}
export const DEFAULT_FISHBOWL: FishbowlSettings = { rounds: ["describe", "one", "charades"], turnMs: 60_000, slipsEach: 4 };

/** A glass bowl of folded slips. */
export function Bowl({ width = 140 }: { width?: number }) {
  const slips: [number, number, number][] = [
    [40, 74, -12],
    [62, 80, 8],
    [86, 72, -4],
    [104, 82, 14],
    [52, 92, 6],
    [78, 94, -10],
    [98, 98, 4],
    [66, 104, -6],
  ];
  return (
    <svg viewBox="0 0 180 140" width={width} height={(width * 140) / 180} aria-hidden="true" style={{ display: "block" }}>
      <ellipse cx="90" cy="130" rx="54" ry="7" fill="rgba(0,0,0,0.35)" />
      {slips.map(([x, y, r], i) => (
        <rect key={i} x={x} y={y} width="26" height="15" rx="2" fill="#f3ecd8" stroke="#c9b991" transform={`rotate(${r} ${x + 13} ${y + 7})`} />
      ))}
      <path d="M22 40 C22 110 50 128 90 128 C130 128 158 110 158 40" fill="rgba(140,200,255,0.16)" stroke="rgba(190,225,255,0.75)" strokeWidth="3" />
      <ellipse cx="90" cy="40" rx="68" ry="12" fill="none" stroke="rgba(190,225,255,0.75)" strokeWidth="3" />
      <path d="M36 56 C38 88 52 106 70 114" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/** Teams, the three rounds' styles, slips each and the turn's time. */
export function FishbowlSetup({
  players,
  settings,
  onSettings,
  onStart,
  onPlayers,
  onBack,
}: {
  players: readonly NightPlayer[];
  settings: FishbowlSettings;
  onSettings: (s: FishbowlSettings) => void;
  onStart: () => void;
  onPlayers: () => void;
  onBack: () => void;
}) {
  const [editing, setEditing] = useState(1);
  const problem = players.length < 4 ? "Fishbowl needs at least 4 players: two teams of two" : null;
  const teams = [players.filter((_, i) => i % 2 === 0), players.filter((_, i) => i % 2 === 1)];
  const setRound = (style: RoundStyle) => onSettings({ ...settings, rounds: settings.rounds.map((r, i) => (i === editing ? style : r)) });
  return (
    <>
      <ScreenHeader glyph="夜" title="Fishbowl" onBack={onBack} backLabel="Back to Game Night" />
      <Title center sub="Everyone writes slips. The same slips come back each round, with a harder rule.">
        Three rounds, one bowl
      </Title>
      <SectionLabel>Teams</SectionLabel>
      <div style={{ display: "flex", gap: 8 }}>
        {teams.map((t, i) => (
          <Glass key={i} style={{ flex: 1, minWidth: 0, padding: "8px 12px" }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{i === 0 ? "Team Owl" : "Team Fox"}</div>
            <div style={{ fontSize: 12, color: INK_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.map((p) => p.name).join(", ") || "Nobody yet"}</div>
          </Glass>
        ))}
      </div>
      {players.length < 4 && <TextButton onClick={onPlayers}>Add players</TextButton>}
      <SectionLabel>The three rounds</SectionLabel>
      <div role="radiogroup" aria-label="Round to change" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {settings.rounds.map((r, i) => {
          const s = styleOf(r);
          const on = i === editing;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`Round ${i + 1}: ${s.label}`}
              className="ojk-btn"
              onClick={() => setEditing(i)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                minHeight: 56,
                padding: "6px 12px",
                borderRadius: 14,
                border: on ? `1px solid ${LAGOON}` : "1px solid rgba(255,255,255,0.08)",
                background: on ? "rgba(90,169,255,0.14)" : "rgba(0,0,0,0.22)",
                color: INK,
                textAlign: "left",
                fontFamily: SANS,
                cursor: "pointer",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  background: LAGOON,
                  color: "#06223f",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flex: "none",
                }}
              >
                {i + 1}
              </span>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontSize: 15, fontWeight: 700 }}>{s.label}</span>
                <span style={{ fontSize: 12, color: INK_DIM }}>{s.rule}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div role="radiogroup" aria-label={`Style for round ${editing + 1}`} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
        {ROUND_STYLES.map((s) => (
          <Chip key={s.id} on={settings.rounds[editing] === s.id} tone={LAGOON_ON} onClick={() => setRound(s.id)}>
            {s.label}
          </Chip>
        ))}
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 150 }}>
          <SectionLabel>Slips each</SectionLabel>
          <Segmented
            label="Slips each"
            tone={LAGOON_ON}
            value={settings.slipsEach}
            onChange={(slipsEach) => onSettings({ ...settings, slipsEach })}
            choices={SLIP_COUNTS.map((n) => ({ value: n, label: String(n) }))}
          />
        </div>
        <div style={{ flex: 1, minWidth: 150 }}>
          <SectionLabel>Turn</SectionLabel>
          <Segmented
            label="Turn"
            tone={LAGOON_ON}
            value={settings.turnMs}
            onChange={(turnMs) => onSettings({ ...settings, turnMs })}
            choices={FISHBOWL_TIMES.map((ms) => ({ value: ms, label: `${ms / 1000} s` }))}
          />
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 20 }} />
      <p role="status" style={{ margin: "0 0 10px", textAlign: "center", fontSize: 13, color: problem ? "#ffb4c0" : INK_DIM }}>
        {problem ?? `${players.length * settings.slipsEach} slips in all`}
      </p>
      <GoldButton disabled={problem !== null} onClick={onStart}>
        {players[0] ? `Fill the bowl: pass to ${players[0].name}` : "Fill the bowl"}
      </GoldButton>
    </>
  );
}

/** Each player in turn writes their slips, privately. */
export function FishbowlSlips({
  game,
  onGame,
  players,
  slipsEach,
  words,
  rng,
  onQuit,
}: {
  game: FishbowlGame;
  onGame: (g: FishbowlGame) => void;
  players: readonly NightPlayer[];
  slipsEach: number;
  words: readonly Word[];
  rng: Rng;
  onQuit: () => void;
}) {
  const [writer, setWriter] = useState(0);
  const [open, setOpen] = useState(false);
  const [texts, setTexts] = useState<string[]>(() => Array.from({ length: slipsEach }, () => ""));
  const p = players[writer]!;
  const next = players[writer + 1];
  const filled = texts.filter((t) => cleanSlip(t).length > 0).length;
  const fold = () => {
    const g = addSlips(game, texts);
    setTexts(Array.from({ length: slipsEach }, () => ""));
    setOpen(false);
    if (next) {
      onGame(g);
      setWriter(writer + 1);
    } else onGame(startPlay(g, rng));
  };
  const idea = () => {
    if (words.length === 0) return;
    const empty = texts.findIndex((t) => cleanSlip(t) === "");
    if (empty < 0) return;
    const w = words[Math.floor(rng() * words.length) % words.length]!;
    setTexts(texts.map((t, i) => (i === empty ? w.text : t)));
  };
  return (
    <>
      <ScreenHeader glyph="夜" title="Fishbowl" onBack={onQuit} backLabel="Stop playing" />
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 4 }}>
        <Bowl width={120} />
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <Note size={40} colour={CREAM}>
            {game.slips.length} of {players.length * slipsEach}
          </Note>
          <span style={{ fontSize: 14, color: INK_DIM }}>slips in the bowl</span>
        </div>
      </div>
      {!open ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, textAlign: "center" }}>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 38, color: CREAM }}>Pass to {p.name}</h1>
          <p style={{ margin: 0, color: INK_DIM, maxWidth: 340 }}>{slipsEach} slips: a person, a place, a thing, a moment. Something the whole table could get.</p>
          <GoldButton onClick={() => setOpen(true)}>I'm {p.name}: write my slips</GoldButton>
        </div>
      ) : (
        <>
          <SectionLabel>
            {p.name.toUpperCase()} · {slipsEach} SLIPS · NOBODY ELSE PEEKS
          </SectionLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {texts.map((t, i) => (
              <input
                key={i}
                aria-label={`Slip ${i + 1}`}
                value={t}
                maxLength={40}
                onChange={(e) => setTexts(texts.map((x, j) => (j === i ? e.target.value : x)))}
                style={{
                  boxSizing: "border-box",
                  width: "100%",
                  height: 54,
                  padding: "0 16px",
                  borderRadius: 12,
                  border: `2px solid ${cleanSlip(t) ? "rgba(90,169,255,0.4)" : LAGOON}`,
                  background: "#f3ecd8",
                  color: "#2a2416",
                  fontFamily: "Caveat, cursive",
                  fontSize: 28,
                  fontWeight: 700,
                }}
              />
            ))}
          </div>
          <div style={{ flex: 1, minHeight: 16 }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <GlassButton onClick={idea} disabled={filled >= slipsEach || words.length === 0}>
              Stuck? Take one from a pack
            </GlassButton>
            <GoldButton onClick={fold} disabled={filled === 0}>
              {next ? `Fold them in, pass to ${next.name}` : "Fold them in, start round 1"}
            </GoldButton>
          </div>
        </>
      )}
    </>
  );
}

/** The rounds: who's up, a turn against the clock, the scores between rounds, and the end. */
export function FishbowlPlay({
  game,
  onGame,
  players,
  rng,
  onAgain,
  onQuit,
}: {
  game: FishbowlGame;
  onGame: (g: FishbowlGame) => void;
  players: readonly NightPlayer[];
  rng: Rng;
  onAgain: () => void;
  onQuit: () => void;
}) {
  const t = game.turn;
  const running = !!t && !t.over && game.phase === "play";
  const now = useNow(running, 200);
  const left = t ? turnLeftMs(t, now) : 0;
  const [lastTurn, setLastTurn] = useState<{ name: string; got: number } | null>(null);
  useEffect(() => {
    if (running && t && left === 0) {
      chime();
      haptic([80, 60, 80]);
      setLastTurn({ name: nameOf(players, t.giver), got: t.got });
      onGame(timeUp(game));
    }
  }, [running, left, t, game, onGame, players]);
  const style = styleOf(game.rounds[game.round]!);
  const ruleCard = (
    <div style={{ padding: "12px 16px", borderRadius: 16, background: "rgba(90,169,255,0.14)", border: `1px solid ${LAGOON}` }}>
      <p style={{ margin: 0, fontSize: 12, letterSpacing: 1.3, fontWeight: 700, color: "#cfe4ff" }}>
        ROUND {game.round + 1} OF {game.rounds.length} · {style.label.toUpperCase()}
      </p>
      <p style={{ margin: "4px 0 0", fontSize: 14, lineHeight: 1.4 }}>{style.rule}</p>
    </div>
  );
  const totals = game.teams.map(teamTotal);

  if (game.phase === "between" || game.phase === "over") {
    const w = fishbowlWinner(game);
    const nextStyle = game.phase === "between" ? styleOf(game.rounds[game.round + 1]!) : null;
    return (
      <>
        <ScreenHeader glyph="夜" title="Fishbowl" onBack={onQuit} backLabel="Back to Game Night" />
        <Title center sub={game.phase === "over" ? "Every slip, three times over." : `Round ${game.round + 1} done: every slip guessed.`}>
          {game.phase === "over" ? (w === null ? "A tie!" : `${game.teams[w]!.name} wins!`) : totals[0] === totals[1] ? "All square" : `${game.teams[totals[0]! > totals[1]! ? 0 : 1]!.name} leads`}
        </Title>
        <table
          aria-label="Scores"
          style={{ width: "100%", marginTop: 16, borderCollapse: "separate", borderSpacing: 0, background: "rgba(4,14,22,0.55)", borderRadius: 14, overflow: "hidden", fontFamily: SANS }}
        >
          <thead>
            <tr>
              <th scope="col" style={{ textAlign: "left", padding: "10px 12px", fontSize: 12, color: INK_DIM }}>
                TEAM
              </th>
              {game.rounds.map((r, i) => (
                <th key={i} scope="col" style={{ padding: "10px 6px", fontSize: 11, color: INK_DIM, whiteSpace: "nowrap" }}>
                  {styleOf(r).label.toUpperCase()}
                </th>
              ))}
              <th scope="col" style={{ padding: "10px 12px", fontSize: 12, color: "#ffe3a1" }}>
                TOTAL
              </th>
            </tr>
          </thead>
          <tbody>
            {game.teams.map((team, i) => (
              <tr key={i}>
                <th scope="row" style={{ textAlign: "left", padding: "10px 12px", borderTop: "1px solid rgba(255,255,255,0.1)", fontSize: 15 }}>
                  {team.name}
                </th>
                {team.scores.map((s, r) => (
                  <td key={r} style={{ textAlign: "center", borderTop: "1px solid rgba(255,255,255,0.1)", color: r > game.round ? INK_DIM : INK }}>
                    {r > game.round ? "–" : s}
                  </td>
                ))}
                <td style={{ textAlign: "center", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                  <Note size={30} colour={CREAM}>
                    {totals[i]}
                  </Note>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {nextStyle && (
          <Glass style={{ marginTop: 14, padding: "12px 16px" }}>
            <div style={{ fontSize: 12, letterSpacing: 1.3, color: INK_DIM, fontWeight: 600 }}>NEXT · ROUND {game.round + 2}</div>
            <div style={{ fontFamily: SERIF, fontSize: 26, fontWeight: 700, color: "#cfe4ff" }}>{nextStyle.label}</div>
            <div style={{ fontSize: 14, color: INK, lineHeight: 1.45 }}>{nextStyle.rule}</div>
          </Glass>
        )}
        <div style={{ flex: 1, minHeight: 20 }} />
        {game.phase === "between" ? (
          <GoldButton onClick={() => onGame(nextRound(game, rng))}>Back in the bowl: start round {game.round + 2}</GoldButton>
        ) : (
          <div style={{ display: "flex", gap: 10 }}>
            <GlassButton style={{ flex: 1 }} onClick={onQuit}>
              Done
            </GlassButton>
            <GoldButton style={{ flex: 2 }} onClick={onAgain}>
              New slips, play again
            </GoldButton>
          </div>
        )}
      </>
    );
  }

  if (!running) {
    const up = nextUp(game);
    return (
      <>
        <ScreenHeader glyph="夜" title="Fishbowl" onBack={onQuit} backLabel="Stop playing" />
        {ruleCard}
        <div style={{ display: "flex", justifyContent: "center", gap: 10, marginTop: 12 }}>
          {game.teams.map((team, i) => (
            <Glass key={i} style={{ padding: "6px 14px", display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 14 }}>{team.name}</span>
              <Note size={28} colour={CREAM}>
                {totals[i]}
              </Note>
            </Glass>
          ))}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, textAlign: "center" }}>
          {lastTurn && (
            <p role="status" style={{ margin: 0, color: INK_DIM }}>
              Time! {lastTurn.name} got {lastTurn.got}.
            </p>
          )}
          <Bowl width={120} />
          <p style={{ margin: 0, color: INK_DIM }}>
            {game.bowl.length} slip{game.bowl.length === 1 ? "" : "s"} in the bowl · {game.teams[up.team]!.name}
          </p>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 36, color: CREAM }}>{nameOf(players, up.giver)} gives the clues</h1>
          {up.ms < game.turnMs && <p style={{ margin: 0, color: "#cfe4ff" }}>{Math.round(up.ms / 1000)} seconds carried over</p>}
          <GoldButton
            onClick={() => {
              setLastTurn(null);
              onGame(startTurn(game, Date.now(), rng));
            }}
          >
            Start the clock
          </GoldButton>
        </div>
      </>
    );
  }

  const slip = t.slip !== null ? game.slips[t.slip]! : "";
  return (
    <>
      <ScreenHeader glyph="夜" title="Fishbowl" onBack={onQuit} backLabel="Stop playing" />
      {ruleCard}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, gap: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 13, color: INK_DIM }}>
            {game.teams[t.team]!.name} · {nameOf(players, t.giver)} gives
          </span>
          <Note size={40} colour={CREAM}>
            {t.got} this turn
          </Note>
          <span style={{ fontSize: 13, color: INK_DIM }}>{game.bowl.length} slips left in the bowl</span>
        </div>
        <TimerRing fraction={left / t.durationMs} label={formatClock(left)} colour={LAGOON} size={112} />
      </div>
      <section
        aria-label="The slip"
        aria-live="polite"
        style={{
          marginTop: 18,
          minHeight: 170,
          borderRadius: 10,
          background: "linear-gradient(180deg, #f6f0de, #e9e0c6)",
          color: "#2a2416",
          boxShadow: "0 6px 0 rgba(0,0,0,0.25), 0 18px 40px rgba(0,0,0,0.4)",
          transform: "rotate(-1.5deg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "12px 20px",
        }}
      >
        <span style={{ fontFamily: "Caveat, cursive", fontSize: "clamp(36px, 11vw, 64px)", fontWeight: 700, lineHeight: 1, overflowWrap: "anywhere" }}>{slip}</span>
      </section>
      <div style={{ flex: 1, minHeight: 16 }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 10 }}>
          <GlassButton style={{ flex: 1 }} onClick={() => onGame(skip(game, rng))}>
            Pass
          </GlassButton>
          <GlassButton style={{ flex: 1 }} onClick={() => onGame(skip(game, rng))}>
            Broke the rule
          </GlassButton>
        </div>
        <GoldButton
          style={{ minHeight: 68, fontSize: 22 }}
          onClick={() => {
            haptic(25);
            const next = gotIt(game, Date.now(), rng);
            if (next.phase !== "play") {
              chime();
              setLastTurn(null);
            }
            onGame(next);
          }}
        >
          Got it
        </GoldButton>
      </div>
    </>
  );
}

export const FISHBOWL_INK = INK;
