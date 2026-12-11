import { useEffect, useRef, useState } from "react";
import {
  allVoted,
  castVote,
  closeVote,
  formatClock,
  imposterProblem,
  isImposter,
  isRunning,
  maxImposters,
  newCountdown,
  nextReveal,
  pause,
  remainingMs,
  removeVote,
  resolveGuess,
  restart,
  secretFor,
  start,
  startVote,
} from "@ourjong/night";
import type { Countdown, ImposterMatch, ImposterRound, NightPlayer } from "@ourjong/night";
import { Chip, Coin, GlassButton, GoldButton, Glass, ScreenHeader, SectionLabel, Segmented, TextButton, Title, Toggle } from "../../ui/kit";
import { ACCENT, CREAM, INK, INK_DIM, SERIF } from "../../ui/theme";
import { chime, haptic } from "../../feedback";
import { HoldToPeek, Mask, Note, TimerRing, colourOf } from "../parts";
import { useNow } from "../useNow";

const ROSE = ACCENT.rose;
const ROSE_ON = "linear-gradient(180deg, #f08a98, #e86a7a)";

export interface ImposterSettings {
  readonly imposters: 1 | 2;
  readonly talkMs: number;
  readonly tellCategory: boolean;
}

export const DEFAULT_IMPOSTER: ImposterSettings = { imposters: 1, talkMs: 180_000, tellCategory: true };

/** Setting up a round (mockup "Imposter · phone: set up a round"). */
export function ImposterSetup({
  players,
  wordCount,
  packNames,
  settings,
  onSettings,
  firstName,
  onStart,
  onPacks,
  onPlayers,
  onBack,
}: {
  players: readonly NightPlayer[];
  wordCount: number;
  packNames: readonly string[];
  settings: ImposterSettings;
  onSettings: (s: ImposterSettings) => void;
  firstName: string | null;
  onStart: () => void;
  onPacks: () => void;
  onPlayers: () => void;
  onBack: () => void;
}) {
  const problem = imposterProblem(players.length, wordCount);
  const canTwo = maxImposters(players.length) === 2;
  return (
    <>
      <ScreenHeader glyph="夜" title="Imposter" onBack={onBack} backLabel="Back to Game Night" />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginTop: 4 }}>
        <Mask width={96} />
        <Title center sub="Everyone gets the same word, except the imposter. Give a clue each, then vote.">
          Who's faking it?
        </Title>
      </div>

      <SectionLabel>Packs</SectionLabel>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {packNames.length > 0 ? packNames.map((n) => <Chip key={n} on tone={ROSE_ON} onClick={onPacks}>{n}</Chip>) : <span style={{ color: "#ffb4c0", fontSize: 14 }}>No packs on</span>}
        <TextButton onClick={onPacks}>Change packs</TextButton>
      </div>

      <SectionLabel>Imposters</SectionLabel>
      <Segmented
        label="Imposters"
        tone={ROSE_ON}
        value={canTwo ? settings.imposters : 1}
        onChange={(imposters) => onSettings({ ...settings, imposters })}
        choices={[
          { value: 1 as const, label: "One" },
          { value: 2 as const, label: canTwo ? "Two" : "Two (6+ players)" },
        ]}
      />

      <SectionLabel>Talking time</SectionLabel>
      <Segmented
        label="Talking time"
        tone={ROSE_ON}
        value={settings.talkMs}
        onChange={(talkMs) => onSettings({ ...settings, talkMs })}
        choices={[
          { value: 120_000, label: "2 min" },
          { value: 180_000, label: "3 min" },
          { value: 300_000, label: "5 min" },
        ]}
      />

      <Glass style={{ marginTop: 16, padding: "2px 16px" }}>
        <Toggle label="Tell the imposter the category" hint="A fairer chance to blend in" checked={settings.tellCategory} onChange={(tellCategory) => onSettings({ ...settings, tellCategory })} />
      </Glass>

      <div style={{ flex: 1, minHeight: 24 }} />
      <p role="status" style={{ margin: "0 0 10px", textAlign: "center", fontSize: 13, color: problem ? "#ffb4c0" : INK_DIM }}>
        {problem ?? `${players.length} players, from tonight's table`}
      </p>
      {players.length < 3 ? (
        <GoldButton onClick={onPlayers}>Add players</GoldButton>
      ) : (
        <GoldButton onClick={onStart} disabled={problem !== null}>
          Start: pass to {firstName ?? players[0]!.name} first
        </GoldButton>
      )}
    </>
  );
}

/** One round, phase by phase: the reveal, the talk, the vote, the guess and the result. */
export function ImposterRoundScreen({
  round,
  onRound,
  players,
  match,
  onFinish,
  onNextRound,
  onQuit,
}: {
  round: ImposterRound;
  onRound: (round: ImposterRound) => void;
  players: readonly NightPlayer[];
  match: ImposterMatch;
  /** The round is done: record it. */
  onFinish: (round: ImposterRound) => void;
  onNextRound: () => void;
  onQuit: () => void;
}) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? "?";
  const phase = round.phase;

  // Record the round once, the moment it ends.
  const recorded = useRef<ImposterRound | null>(null);
  useEffect(() => {
    if (phase.type === "done" && recorded.current !== round) {
      recorded.current = round;
      onFinish(round);
    }
  }, [phase.type, round, onFinish]);

  if (phase.type === "reveal") {
    return <Reveal key={phase.turn} round={round} viewer={round.order[phase.turn]!} name={name} next={phase.turn + 1 < round.order.length ? name(round.order[phase.turn + 1]!) : null} onDone={() => onRound(nextReveal(round))} onQuit={onQuit} />;
  }
  if (phase.type === "talk") return <Talk round={round} name={name} onVote={() => onRound(startVote(round))} onQuit={onQuit} />;
  return <VoteAndResult round={round} onRound={onRound} players={players} match={match} name={name} onNextRound={onNextRound} onQuit={onQuit} />;
}

/* ---------- The reveal ---------- */

function Reveal({ round, viewer, name, next, onDone, onQuit }: { round: ImposterRound; viewer: string; name: (id: string) => string; next: string | null; onDone: () => void; onQuit: () => void }) {
  const [ready, setReady] = useState(false);
  const [peeked, setPeeked] = useState(false);
  const turn = round.order.indexOf(viewer);
  const secret = secretFor(round, viewer);

  return (
    <>
      <ScreenHeader glyph="夜" title="Imposter" onBack={onQuit} backLabel="Stop this round" />
      <div aria-label={`Who has looked: ${turn} of ${round.order.length}`} style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
        {round.order.map((id, i) => (
          <span
            key={id}
            style={{
              width: 34,
              height: 34,
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 14,
              fontWeight: 700,
              boxSizing: "border-box",
              ...(i < turn
                ? { background: "rgba(var(--th-ink-rgb, 244,239,224), 0.18)", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.6)" }
                : i === turn
                  ? { background: ROSE, color: "#2a0f18", boxShadow: "0 0 0 3px rgba(232,106,122,0.35)" }
                  : { border: "1.5px solid rgba(var(--th-ink-rgb, 244,239,224), 0.35)", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.75)" }),
            }}
          >
            {Array.from(name(id))[0]?.toUpperCase()}
          </span>
        ))}
      </div>

      {!ready ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18, textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: 15, color: INK_DIM }}>Pass the device to</p>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 44, color: CREAM }}>{name(viewer)}</h1>
          <p style={{ margin: 0, fontSize: 14, color: INK_DIM, maxWidth: 320 }}>Everyone else, look away while {name(viewer)} checks their card.</p>
          <GoldButton onClick={() => setReady(true)}>I'm {name(viewer)}</GoldButton>
        </div>
      ) : (
        <>
          <p style={{ margin: "14px 0 18px", textAlign: "center", fontSize: 16 }}>
            <strong>{name(viewer)}</strong>, this one is just for you
          </p>
          <HoldToPeek
            onPeeked={() => setPeeked(true)}
            hidden={
              <>
                <span style={{ fontSize: 13, letterSpacing: 2, fontWeight: 700, color: "#b23a52" }}>SHHH</span>
                <Mask width={96} colour="rgba(232,106,122,0.35)" />
                <span style={{ fontFamily: SERIF, fontSize: 26, fontWeight: 700 }}>Hold to see your card</span>
                <span style={{ fontSize: 14, color: "#5a4250" }}>It hides the moment you let go</span>
              </>
            }
            secret={
              secret.imposter ? (
                <>
                  <span style={{ fontSize: 13, letterSpacing: 2, fontWeight: 700, color: "#b23a52" }}>SHHH</span>
                  <Mask width={110} />
                  <span style={{ fontFamily: SERIF, fontSize: 30, fontWeight: 700, lineHeight: 1.1, textAlign: "center" }}>You're the Imposter</span>
                  <span style={{ fontSize: 15, lineHeight: 1.45, textAlign: "center", color: "#5a4250" }}>Listen, nod, and give a clue that could fit anything.</span>
                  {secret.category && <Note colour="#b23a52" rotate={-4}>psst… it's in {secret.category}</Note>}
                </>
              ) : (
                <>
                  <span style={{ fontSize: 13, letterSpacing: 2, fontWeight: 700, color: "#1f7a4a" }}>{secret.category.toUpperCase()}</span>
                  <span style={{ fontFamily: SERIF, fontSize: 38, fontWeight: 700, textAlign: "center", lineHeight: 1.1 }}>{secret.word}</span>
                  <span style={{ fontSize: 15, lineHeight: 1.45, textAlign: "center", color: "#5a4250" }}>Give a clue that proves you know it, without giving it away.</span>
                </>
              )
            }
          />
          <div style={{ flex: 1, minHeight: 24 }} />
          <p style={{ margin: "0 0 10px", textAlign: "center", fontSize: 13, color: INK_DIM }}>{peeked ? "Seen it? Hide the device and pass it on." : "Lift your thumb to hide the card"}</p>
          <GoldButton disabled={!peeked} onClick={onDone}>
            {next ? `Hide and pass to ${next}` : "Everyone has looked"}
          </GoldButton>
        </>
      )}
    </>
  );
}

/* ---------- The talk ---------- */

function Talk({ round, name, onVote, onQuit }: { round: ImposterRound; name: (id: string) => string; onVote: () => void; onQuit: () => void }) {
  const [clock, setClock] = useState<Countdown>(() => start(newCountdown(round.config.talkMs), Date.now()));
  const running = isRunning(clock);
  const now = useNow(running);
  const left = remainingMs(clock, now);
  const rang = useRef(false);
  useEffect(() => {
    if (left === 0 && !rang.current) {
      rang.current = true;
      chime();
      haptic([60, 80, 60]);
    }
  }, [left]);

  return (
    <>
      <ScreenHeader glyph="夜" title="Imposter" onBack={onQuit} backLabel="Stop this round" />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18, textAlign: "center" }}>
        <Title center sub={`One clue each, going round. ${name(round.firstSpeaker)} starts.`}>
          Talk it out
        </Title>
        <TimerRing fraction={left / clock.durationMs} label={formatClock(left)} colour={ROSE} size={168} />
        <p aria-live="polite" style={{ margin: 0, minHeight: 22, fontSize: 15, color: left === 0 ? "#ffb4c0" : INK_DIM }}>
          {left === 0 ? "Time's up: vote!" : running ? "Who sounds a little too vague?" : "Paused"}
        </p>
        <div style={{ display: "flex", gap: 10 }}>
          <GlassButton onClick={() => setClock((c) => (isRunning(c) ? pause(c, Date.now()) : left === 0 ? restart(c, Date.now()) : start(c, Date.now())))}>
            {running ? "Pause" : left === 0 ? "More time" : "Resume"}
          </GlassButton>
        </div>
      </div>
      <GoldButton onClick={onVote}>Vote now</GoldButton>
    </>
  );
}

/* ---------- The vote, the guess and the result ---------- */

function VoteAndResult({
  round,
  onRound,
  players,
  match,
  name,
  onNextRound,
  onQuit,
}: {
  round: ImposterRound;
  onRound: (round: ImposterRound) => void;
  players: readonly NightPlayer[];
  match: ImposterMatch;
  name: (id: string) => string;
  onNextRound: () => void;
  onQuit: () => void;
}) {
  const phase = round.phase;
  const votes = phase.type === "vote" || phase.type === "guess" ? phase.votes : phase.type === "done" ? phase.outcome.votes : [];
  const cast = votes.reduce((a, b) => a + b, 0);
  const done = phase.type === "done" ? phase.outcome : null;
  const reveal = phase.type !== "vote";

  return (
    <>
      <header style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 64, flexWrap: "wrap" }}>
        <Coin glyph="夜" size={48} onClick={onQuit} label="Back to Game Night" />
        <div style={{ display: "flex", flexDirection: "column", flex: "1 1 200px" }}>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 28, color: CREAM }}>{reveal ? "The reveal" : "Who's the imposter?"}</h1>
          <span style={{ fontSize: 14, color: INK_DIM }}>{reveal ? `The word was ${round.word.text}` : "Tap a name to vote, or pass the device round"}</span>
        </div>
        {!reveal && (
          <span style={{ height: 34, padding: "0 14px", borderRadius: 999, background: "rgba(232,106,122,0.2)", border: "1px solid rgba(232,106,122,0.7)", color: "#ffd0d8", fontSize: 14, display: "flex", alignItems: "center" }}>
            {cast} of {votes.length} voted
          </span>
        )}
      </header>

      <div className="night-votes" style={{ marginTop: 18 }}>
        {round.config.playerIds.map((id, seat) => {
          const p = players.find((x) => x.id === id);
          const imp = reveal && isImposter(round, id);
          return (
            <div key={id} style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className="ojk-btn"
                disabled={phase.type !== "vote"}
                onClick={() => onRound(castVote(round, seat))}
                aria-label={phase.type === "vote" ? `Vote for ${name(id)}, ${votes[seat] ?? 0} votes so far` : `${name(id)}${imp ? ", an imposter" : ""}, ${votes[seat] ?? 0} votes`}
                style={{
                  position: "relative",
                  width: "100%",
                  maxWidth: 168,
                  minHeight: 188,
                  border: 0,
                  borderRadius: 22,
                  background: "#fbf7ea",
                  boxShadow: imp ? `0 8px 0 #c9bd98, 0 0 0 5px ${ROSE}, 0 24px 40px rgba(var(--th-lo-rgb, 0,0,0), 0.45)` : "0 8px 0 #c9bd98, 0 18px 30px rgba(var(--th-lo-rgb, 0,0,0), 0.4)",
                  transform: `rotate(${[-3, 2, 0, -2, 3][seat % 5]}deg)`,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                  color: "#1f2430",
                  cursor: phase.type === "vote" ? "pointer" : "default",
                  opacity: 1,
                }}
              >
                {imp && (
                  <span style={{ position: "absolute", top: -14, left: "50%", transform: "translateX(-50%)", height: 28, padding: "0 12px", borderRadius: 999, background: ROSE, color: "#2a0f18", fontSize: 13, fontWeight: 800, display: "flex", alignItems: "center", whiteSpace: "nowrap" }}>
                    IMPOSTER
                  </span>
                )}
                <span style={{ width: 60, height: 60, borderRadius: "50%", background: p ? colourOf(p) : "#ccc", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SERIF, fontSize: 28, fontWeight: 700 }}>
                  {Array.from(name(id))[0]?.toUpperCase()}
                </span>
                <span style={{ fontSize: 18, fontWeight: 800, maxWidth: "90%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name(id)}</span>
                <span aria-hidden="true" style={{ display: "flex", gap: 5, minHeight: 14, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
                  {(votes[seat] ?? 0) === 0 ? <span style={{ fontSize: 12, color: "#8a7a8a" }}>no votes</span> : Array.from({ length: votes[seat]! }, (_, i) => <span key={i} style={{ width: 12, height: 12, borderRadius: "50%", background: ROSE }} />)}
                </span>
              </button>
              {phase.type === "vote" && (votes[seat] ?? 0) > 0 && (
                <TextButton onClick={() => onRound(removeVote(round, seat))} label={`Take back a vote for ${name(id)}`} style={{ fontSize: 13 }}>
                  − take one back
                </TextButton>
              )}
            </div>
          );
        })}
      </div>

      {phase.type === "guess" && (
        <Glass label="The guess" accent="rgba(232,106,122,0.55)" style={{ marginTop: 26, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 14, alignItems: "center", textAlign: "center" }}>
          <Mask width={74} />
          <span style={{ fontFamily: SERIF, fontSize: 26, fontWeight: 700, color: CREAM }}>Caught! {name(phase.suspect)}, one guess at the word.</span>
          <span style={{ fontSize: 15, color: INK_DIM }}>Say it out loud, then the table decides.</span>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
            <GlassButton onClick={() => onRound(resolveGuess(round, false))}>Missed it</GlassButton>
            <GoldButton onClick={() => onRound(resolveGuess(round, true))} style={{ minHeight: 48 }}>
              Got it: {round.word.text}
            </GoldButton>
          </div>
        </Glass>
      )}

      {done && (
        <Glass label="The result" accent="rgba(232,106,122,0.55)" style={{ marginTop: 26, padding: "20px 24px", display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
          <Mask width={74} />
          <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontFamily: SERIF, fontSize: 26, fontWeight: 700, color: CREAM }}>
              {done.caught
                ? done.guessedWord
                  ? `${name(done.suspect!)} was caught, but stole it back!`
                  : `Caught! ${round.imposterIds.map(name).join(" and ")} ${round.imposterIds.length > 1 ? "were the imposters" : "was the imposter"}.`
                : `${round.imposterIds.map(name).join(" and ")} got away with it!`}
            </span>
            <span style={{ fontSize: 15, color: INK_DIM }}>
              The word was <strong style={{ color: INK, letterSpacing: 1 }}>{round.word.text.toUpperCase()}</strong>
              {!done.caught && done.suspect === null ? " · the vote was a tie" : ""}
              {!done.caught && done.suspect !== null ? ` · ${name(done.suspect)} was innocent` : ""}
            </span>
          </div>
          <Note colour="#ffd0d8" rotate={-5}>
            {done.caught ? (done.guessedWord ? "sneaky!" : "nice detective work") : "so smooth…"}
          </Note>
        </Glass>
      )}

      <div style={{ flex: 1, minHeight: 24 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", marginTop: 16 }}>
        <ScoreStrip players={players} scores={match.scores} />
        <div style={{ flex: 1 }} />
        {phase.type === "vote" && (
          <GoldButton disabled={!allVoted(round)} onClick={() => onRound(closeVote(round))}>
            {allVoted(round) ? "Reveal" : `${votes.length - cast} more to vote`}
          </GoldButton>
        )}
        {done && (
          <>
            <GlassButton onClick={onQuit}>Done for now</GlassButton>
            <GoldButton onClick={onNextRound}>Next round</GoldButton>
          </>
        )}
      </div>
    </>
  );
}

function ScoreStrip({ players, scores }: { players: readonly NightPlayer[]; scores: Readonly<Record<string, number>> }) {
  if (players.length === 0) return null;
  return (
    <div aria-label="Imposter scores" style={{ display: "flex", gap: 6, flexWrap: "wrap", background: "linear-gradient(180deg, var(--th-glass, rgba(18,40,52,0.84)), var(--th-glass, rgba(8,18,28,0.84)))", border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.10)", borderRadius: 18, padding: "8px 12px" }}>
      {players.map((p) => (
        <span key={p.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 52 }}>
          <span style={{ fontSize: 12, color: INK_DIM, maxWidth: 64, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
          <Note colour={CREAM} size={28}>
            {scores[p.id] ?? 0}
          </Note>
        </span>
      ))}
    </div>
  );
}

