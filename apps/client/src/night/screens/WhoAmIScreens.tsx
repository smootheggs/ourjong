import { useCallback, useEffect, useRef, useState } from "react";
import { answer, currentWord, endRound, formatClock, scoreOf } from "@ourjong/night";
import type { NightPlayer, WhoAmIMatch, WhoAmIRound } from "@ourjong/night";
import { Chip, GlassButton, GoldButton, Glass, ScreenHeader, SectionLabel, Segmented, TextButton, Title } from "../../ui/kit";
import { CREAM, INK, INK_DIM, SANS, SERIF } from "../../ui/theme";
import { chime, haptic } from "../../feedback";
import { Note, TimerRing } from "../parts";
import { requestMotionAccess, useTilt } from "../useTilt";
import { useNow } from "../useNow";

const VIOLET_ON = "linear-gradient(180deg, #c7a8ff, #b48cff)";

export const WHO_TIMES = [45_000, 60_000, 90_000] as const;

/** Who guesses, for how long, from which packs. */
export function WhoAmISetup({
  players,
  guesser,
  onGuesser,
  durationMs,
  onDuration,
  packNames,
  wordCount,
  scores,
  onStart,
  onPacks,
  onPlayers,
  onBack,
}: {
  players: readonly NightPlayer[];
  guesser: string | null;
  onGuesser: (id: string) => void;
  durationMs: number;
  onDuration: (ms: number) => void;
  packNames: readonly string[];
  wordCount: number;
  scores: Readonly<Record<string, number>>;
  onStart: () => void;
  onPacks: () => void;
  onPlayers: () => void;
  onBack: () => void;
}) {
  const problem = players.length < 2 ? "Who Am I? needs at least 2 players" : wordCount === 0 ? "Pick at least one word pack" : null;
  return (
    <>
      <ScreenHeader glyph="夜" title="Who Am I?" onBack={onBack} backLabel="Back to Game Night" />
      <Title center sub="Hold the device to your forehead, screen out. Everyone else describes the word; tilt down when you get it, up to pass.">
        Who am I?
      </Title>

      <SectionLabel>Who's guessing</SectionLabel>
      <div role="radiogroup" aria-label="Who's guessing" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {players.map((p) => (
          <Chip key={p.id} on={p.id === guesser} tone={VIOLET_ON} onClick={() => onGuesser(p.id)}>
            {p.name}
            {(scores[p.id] ?? 0) > 0 ? ` · ${scores[p.id]}` : ""}
          </Chip>
        ))}
        {players.length < 2 && <TextButton onClick={onPlayers}>Add players</TextButton>}
      </div>

      <SectionLabel>Time on the clock</SectionLabel>
      <Segmented label="Time on the clock" tone={VIOLET_ON} value={durationMs} onChange={onDuration} choices={WHO_TIMES.map((ms) => ({ value: ms, label: `${ms / 1000} seconds` }))} />

      <SectionLabel>Packs</SectionLabel>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {packNames.map((n) => (
          <Chip key={n} on tone={VIOLET_ON} onClick={onPacks}>
            {n}
          </Chip>
        ))}
        <TextButton onClick={onPacks}>Change packs</TextButton>
      </div>

      <div style={{ flex: 1, minHeight: 24 }} />
      <p role="status" style={{ margin: "0 0 10px", textAlign: "center", fontSize: 13, color: problem ? "#ffb4c0" : INK_DIM }}>
        {problem ?? `${wordCount} words in play`}
      </p>
      <GoldButton disabled={problem !== null || guesser === null} onClick={onStart}>
        {guesser ? `${players.find((p) => p.id === guesser)?.name ?? ""}, you're up` : "Pick who's guessing"}
      </GoldButton>
    </>
  );
}

type Stage = "ready" | "countdown" | "play";

/** The round itself (mockup "Who Am I? · phone sideways"), then its results. */
export function WhoAmIPlay({
  round,
  onRound,
  guesserName,
  match,
  players,
  onFinish,
  onNext,
  onQuit,
}: {
  round: WhoAmIRound;
  onRound: (round: WhoAmIRound) => void;
  guesserName: string;
  match: WhoAmIMatch;
  players: readonly NightPlayer[];
  onFinish: (round: WhoAmIRound) => void;
  onNext: () => void;
  onQuit: () => void;
}) {
  const [stage, setStage] = useState<Stage>("ready");
  const [count, setCount] = useState(3);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [flash, setFlash] = useState<"got" | "pass" | null>(null);
  const playing = stage === "play" && !round.over;
  const now = useNow(playing, 200);
  const left = endsAt === null ? round.durationMs : Math.max(0, endsAt - now);

  // 3, 2, 1… then the clock starts.
  useEffect(() => {
    if (stage !== "countdown") return undefined;
    if (count === 0) {
      setStage("play");
      setEndsAt(Date.now() + round.durationMs);
      return undefined;
    }
    const id = window.setTimeout(() => setCount((c) => c - 1), 800);
    return () => window.clearTimeout(id);
  }, [stage, count, round.durationMs]);

  // Time's up.
  useEffect(() => {
    if (playing && endsAt !== null && left === 0) {
      chime();
      haptic([80, 60, 80]);
      onRound(endRound(round));
    }
  }, [playing, endsAt, left, round, onRound]);

  // Record once, when it ends.
  const recorded = useRef<WhoAmIRound | null>(null);
  useEffect(() => {
    if (round.over && recorded.current !== round) {
      recorded.current = round;
      onFinish(round);
    }
  }, [round, onFinish]);

  const respond = useCallback(
    (event: "got" | "pass") => {
      if (!playing) return;
      haptic(event === "got" ? [30] : [12, 40, 12]);
      setFlash(event);
      window.setTimeout(() => setFlash(null), 320);
      onRound(answer(round, event === "got"));
    },
    [playing, round, onRound],
  );
  const { sensing } = useTilt(playing, respond);

  if (round.over) return <Results round={round} guesserName={guesserName} match={match} players={players} onNext={onNext} onQuit={onQuit} />;

  if (stage !== "play") {
    return (
      <>
        <ScreenHeader glyph="夜" title="Who Am I?" onBack={onQuit} backLabel="Stop this round" />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18, textAlign: "center" }}>
          {stage === "ready" ? (
            <>
              <p style={{ margin: 0, fontSize: 15, color: INK_DIM }}>Hand the device to</p>
              <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 44, color: CREAM }}>{guesserName}</h1>
              <p style={{ margin: 0, fontSize: 15, color: INK_DIM, maxWidth: 340 }}>No peeking! Hold it to your forehead with the screen facing everyone else, sideways.</p>
              <GoldButton
                onClick={() => {
                  void requestMotionAccess();
                  setStage("countdown");
                }}
              >
                Ready
              </GoldButton>
            </>
          ) : (
            <span aria-live="assertive" style={{ fontFamily: SERIF, fontSize: 120, fontWeight: 700, color: CREAM }}>
              {count > 0 ? count : "Go!"}
            </span>
          )}
        </div>
      </>
    );
  }

  const word = currentWord(round);
  const got = round.results.filter((r) => r.got).length;
  const passed = round.results.length - got;
  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", alignItems: "stretch", padding: "max(10px, var(--safe-top)) max(16px, var(--safe-right)) max(10px, var(--safe-bottom)) max(16px, var(--safe-left))", gap: 10, background: flash === "got" ? "rgba(126,226,161,0.35)" : flash === "pass" ? "rgba(255,180,192,0.3)" : "transparent", transition: "background 200ms ease", fontFamily: SANS, color: INK }}>
      <AnswerBar label="Pass" hint={sensing === false ? "Tap to pass" : "Tilt up to pass"} arrow="up" onClick={() => respond("pass")} />
      <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <TimerRing fraction={left / round.durationMs} label={formatClock(left)} colour="var(--th-gold, #ffd978)" size={96} />
          <span style={{ fontSize: 12, color: INK_DIM }}>{word?.category}</span>
        </div>
        <section
          aria-label="The card"
          aria-live="polite"
          style={{ flex: "1 1 auto", maxWidth: 640, minHeight: 180, alignSelf: "stretch", maxHeight: 320, borderRadius: 26, background: "#fbf7ea", boxShadow: "0 10px 0 #c9bd98, 0 24px 50px rgba(var(--th-lo-rgb, 0,0,0), 0.5)", transform: "rotate(-1.5deg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: "#2a1d48", padding: "16px 20px", textAlign: "center" }}
        >
          <span style={{ fontSize: 13, letterSpacing: 2, fontWeight: 700, color: "#7a4fd0" }}>WHO AM I?</span>
          <span style={{ fontFamily: SERIF, fontSize: "clamp(36px, 9vw, 84px)", fontWeight: 700, lineHeight: 1.05, overflowWrap: "anywhere" }}>{word?.text}</span>
        </section>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <Note colour="#7ee2a1" size={44}>
              {got}
            </Note>
            <span style={{ fontSize: 12, color: INK_DIM }}>got it</span>
          </span>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <Note colour="#ffb4c0" size={44}>
              {passed}
            </Note>
            <span style={{ fontSize: 12, color: INK_DIM }}>passed</span>
          </span>
        </div>
      </div>
      <AnswerBar label="Got it" hint={sensing === false ? "No tilt sensor here: tap when they get it" : "Tilt down when you get it"} arrow="down" onClick={() => respond("got")} />
    </div>
  );
}

function AnswerBar({ label, hint, arrow, onClick }: { label: string; hint: string; arrow: "up" | "down"; onClick: () => void }) {
  return (
    <button
      type="button"
      className="ojk-btn"
      onClick={onClick}
      aria-label={label}
      style={{ minHeight: 48, border: "1px dashed rgba(var(--th-ink-rgb, 244,239,224), 0.25)", borderRadius: 14, background: "rgba(var(--th-lo-rgb, 0,0,0), 0.12)", color: INK_DIM, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontSize: 14, fontFamily: SANS, cursor: "pointer" }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <path d={arrow === "up" ? "M12 19V5M6 11l6-6 6 6" : "M12 5v14M6 13l6 6 6-6"} />
      </svg>
      {hint}
    </button>
  );
}

function Results({ round, guesserName, match, players, onNext, onQuit }: { round: WhoAmIRound; guesserName: string; match: WhoAmIMatch; players: readonly NightPlayer[]; onNext: () => void; onQuit: () => void }) {
  const score = scoreOf(round);
  const idx = players.findIndex((p) => p.id === round.guesser);
  const next = players.length > 0 ? players[(idx + 1) % players.length] : undefined;
  return (
    <>
      <ScreenHeader glyph="夜" title="Who Am I?" onBack={onQuit} backLabel="Back to Game Night" />
      <Title center sub={`${guesserName} guessed ${score} ${score === 1 ? "word" : "words"}`}>
        Time's up!
      </Title>
      <Glass as="div" style={{ marginTop: 12, padding: "6px 14px" }}>
        {round.results.length === 0 ? (
          <p style={{ margin: 10, textAlign: "center", color: INK_DIM }}>No words this time.</p>
        ) : (
          <ul aria-label="Words this round" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: 8 }}>
            {round.results.map((r, i) => (
              <li key={`${r.word}-${i}`} style={{ display: "flex", alignItems: "center", gap: 6, height: 34, padding: "0 12px", borderRadius: 999, background: r.got ? "rgba(126,226,161,0.18)" : "rgba(255,180,192,0.14)", border: `1px solid ${r.got ? "rgba(126,226,161,0.5)" : "rgba(255,180,192,0.4)"}`, fontSize: 14 }}>
                <span aria-hidden="true">{r.got ? "✓" : "–"}</span>
                <span>{r.word}</span>
                <span className="ojk-sr">{r.got ? "got it" : "passed"}</span>
              </li>
            ))}
          </ul>
        )}
      </Glass>
      <SectionLabel>Scores tonight</SectionLabel>
      <Glass style={{ padding: "8px 14px", display: "flex", gap: 12, flexWrap: "wrap" }}>
        {players.map((p) => (
          <span key={p.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 14 }}>{p.name}</span>
            <Note size={24} colour={p.id === round.guesser ? "var(--th-gold, #ffd978)" : CREAM}>
              {match.scores[p.id] ?? 0}
            </Note>
          </span>
        ))}
      </Glass>
      <div style={{ flex: 1, minHeight: 24 }} />
      <div style={{ display: "flex", gap: 10 }}>
        <GlassButton style={{ flex: 1 }} onClick={onQuit}>
          Done for now
        </GlassButton>
        <GoldButton style={{ flex: 2 }} onClick={onNext}>
          {next ? `${next.name}'s turn` : "Again"}
        </GoldButton>
      </div>
    </>
  );
}
