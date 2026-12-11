import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import {
  BINGO_BONUS,
  LETTER_VALUES,
  RACK_SIZE,
  bagLeft,
  cleanWord,
  lettersOf,
  nextSquare,
  recordTurn,
  scoreTurn,
  scoresOf,
  tilesUsed,
  undoTurn,
  BAG_SIZE,
} from "@ourjong/night";
import type { CrosswordGame, NightPlayer, PlayedLetter, PlayedWord, Square, WordMultiplier } from "@ourjong/night";
import { Glass, GlassButton, GoldButton, ScreenHeader, Segmented, TextButton, Toggle } from "../../ui/kit";
import { CREAM, GOLD_DEEP, HAND, INK, INK_DIM, IVORY, IVORY_EDGE, SANS, SERIF } from "../../ui/theme";
import { clack } from "../../sfx";
import { loadWords } from "../words";

/** One word being typed in for this turn. */
interface Draft {
  readonly text: string;
  readonly letters: readonly PlayedLetter[];
  readonly multiplier: WordMultiplier;
}

const EMPTY_DRAFT: Draft = { text: "", letters: [], multiplier: 1 };

const SQUARE_LOOK: Record<Square, { label: string; bg: string; fg: string; name: string }> = {
  plain: { label: "·", bg: "transparent", fg: INK_DIM, name: "plain square" },
  DL: { label: "DL", bg: "#7ec8f2", fg: "#0b2a3a", name: "double letter" },
  TL: { label: "TL", bg: "#2f7fd0", fg: "#ffffff", name: "triple letter" },
  blank: { label: "blank", bg: "rgba(var(--th-hi-rgb, 255,255,255), 0.18)", fg: INK, name: "a blank tile, worth nothing" },
  board: { label: "board", bg: "rgba(242,177,52,0.2)", fg: "var(--th-gold-soft, #ffe3a1)", name: "already on the board" },
};

/**
 * Crossword Tiles (mockup "Crossword Tiles"): type the word that went down, tap the square under
 * any letter for a bonus square, a blank or a letter already on the board, pick the word bonus,
 * and add crossing words. The word is checked against the word list kept on the device, and the
 * bag counts down as tiles are played.
 */
export function CrosswordScreen({
  players,
  game,
  onGame,
  onBack,
  onPlayers,
}: {
  players: readonly NightPlayer[];
  game: CrosswordGame;
  onGame: (game: CrosswordGame) => void;
  onBack: () => void;
  onPlayers: () => void;
}) {
  const seats: readonly Pick<NightPlayer, "id" | "name">[] = players.length > 0 ? players : [{ id: "p1", name: "Player 1" }, { id: "p2", name: "Player 2" }];
  const [words, setWords] = useState<readonly Draft[]>([EMPTY_DRAFT]);
  const [bingo, setBingo] = useState(false);
  const [dictionary, setDictionary] = useState<Set<string> | null | "loading">("loading");
  const [confirmNew, setConfirmNew] = useState(false);

  useEffect(() => {
    let live = true;
    void loadWords().then((d) => live && setDictionary(d));
    return () => {
      live = false;
    };
  }, []);

  const played: PlayedWord[] = words.filter((w) => w.letters.length > 0).map((w) => ({ letters: w.letters, multiplier: w.multiplier }));
  const turn = scoreTurn(played, bingo);
  const tiles = tilesUsed(played);
  const scores = scoresOf(game);
  const player = seats[game.turn % seats.length]!;
  const bag = bagLeft(game);

  // Seven new tiles is a bingo: switch it on for them (they can switch it off).
  useEffect(() => {
    if (tiles === RACK_SIZE) setBingo(true);
  }, [tiles]);

  const setWord = (index: number, next: Draft) => setWords((ws) => ws.map((w, i) => (i === index ? next : w)));
  const reset = () => {
    setWords([EMPTY_DRAFT]);
    setBingo(false);
  };

  const record = (points: number, word: string, used: number) => {
    clack(points > 0 ? "double" : "soft");
    onGame(recordTurn(game, { word, points, tiles: used }));
    reset();
  };

  return (
    <>
      <ScreenHeader glyph="夜" title="Crossword Tiles" onBack={onBack} backLabel="Back to Game Night" />

      {/* The scores; tap a name to say whose turn it is. */}
      <div role="radiogroup" aria-label="Whose turn" style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(seats.length, 4)}, minmax(0, 1fr))`, gap: 8 }}>
        {seats.map((p, i) => {
          const on = i === game.turn % seats.length;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={on}
              className="ojk-btn"
              onClick={() => onGame({ ...game, turn: i })}
              style={{ minHeight: 60, borderRadius: 14, border: `1px solid ${on ? GOLD_DEEP : "rgba(var(--th-hi-rgb, 255,255,255), 0.14)"}`, background: on ? "rgba(242,177,52,0.16)" : "rgba(var(--th-lo-rgb, 0,0,0), 0.18)", color: INK, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 4 }}
            >
              <span style={{ fontSize: 12, color: on ? "var(--th-gold-soft, #ffe3a1)" : INK_DIM, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
              <span style={{ fontFamily: SERIF, fontSize: 24, color: CREAM, lineHeight: 1.1 }}>{scores[i] ?? 0}</span>
            </button>
          );
        })}
      </div>
      {players.length === 0 && (
        <TextButton onClick={onPlayers} style={{ alignSelf: "center" }}>
          + Add tonight's players
        </TextButton>
      )}

      <p style={{ margin: "14px 2px 8px", fontSize: 15 }}>
        <strong>{player.name}</strong> played
      </p>

      {words.map((w, index) => (
        <WordEntry
          key={index}
          index={index}
          draft={w}
          dictionary={dictionary}
          onChange={(next) => setWord(index, next)}
          onRemove={index > 0 ? () => setWords((ws) => ws.filter((_, i) => i !== index)) : undefined}
        />
      ))}
      {words[0]!.letters.length > 0 && (
        <TextButton onClick={() => setWords((ws) => [...ws, EMPTY_DRAFT])} style={{ alignSelf: "center" }}>
          + Add a crossing word
        </TextButton>
      )}

      {/* The turn's score. */}
      <Glass as="div" style={{ marginTop: 10, padding: "14px 18px", display: "flex", alignItems: "center", gap: 12 }} label="Turn score">
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, fontSize: 13.5, color: INK_DIM }}>
          {turn.words.length === 0 && <span>Type the word that went down</span>}
          {turn.words.map((w, i) =>
            w.notes.map((note, j) => (
              <span key={`${i}-${j}`}>
                {j === 0 && words.length > 1 ? `${cleanWord(words[i]?.text ?? "").toUpperCase()}: ` : ""}
                {note}
                {j === w.notes.length - 1 && words.length > 1 ? ` = ${w.total}` : ""}
              </span>
            )),
          )}
          {bingo && <span>All seven tiles +{BINGO_BONUS}</span>}
        </div>
        <span aria-live="polite" style={{ fontFamily: SERIF, fontSize: 44, fontWeight: 700, color: "var(--th-gold, #ffd978)", lineHeight: 1 }}>
          {turn.total}
        </span>
      </Glass>

      <div style={{ marginTop: 6 }}>
        <Toggle label={`Used all seven tiles +${BINGO_BONUS}`} checked={bingo} onChange={setBingo} />
      </div>

      {/* The bag. */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4 }} aria-label={`${bag} tiles left in the bag`}>
        <span style={{ fontSize: 14 }}>In the bag</span>
        <div style={{ flex: 1, height: 8, borderRadius: 4, background: "rgba(var(--th-hi-rgb, 255,255,255), 0.12)", overflow: "hidden" }}>
          <div style={{ width: `${(bag / (BAG_SIZE - RACK_SIZE * seats.length)) * 100}%`, maxWidth: "100%", height: "100%", background: GOLD_DEEP, borderRadius: 4 }} />
        </div>
        <span style={{ fontFamily: SERIF, fontSize: 22, color: CREAM }}>{bag} left</span>
      </div>

      <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        <GoldButton disabled={played.length === 0} onClick={() => record(turn.total, cleanWord(words[0]!.text).toUpperCase(), tiles)}>
          Add {turn.total} to {player.name}
        </GoldButton>
        <div style={{ display: "flex", gap: 8 }}>
          <GlassButton style={{ flex: 1 }} onClick={() => record(0, "", 0)}>
            Pass or swap
          </GlassButton>
          <GlassButton style={{ flex: 1 }} disabled={game.log.length === 0} onClick={() => onGame(undoTurn(game))}>
            Undo last turn
          </GlassButton>
        </div>
      </div>

      {game.log.length > 0 && (
        <Glass as="div" style={{ marginTop: 14, padding: "10px 16px" }} label="Turns">
          <ol reversed style={{ margin: 0, paddingLeft: 22, display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
            {game.log
              .slice(-8)
              .reverse()
              .map((e, i) => (
                <li key={i}>
                  {seats[e.player]?.name ?? "?"} · {e.word || <em style={{ color: INK_DIM }}>passed</em>}
                  <span style={{ float: "right", fontFamily: HAND, fontSize: 20, color: "var(--th-gold-soft, #ffe3a1)" }}>{e.points > 0 ? `+${e.points}` : "0"}</span>
                </li>
              ))}
          </ol>
        </Glass>
      )}

      <TextButton
        onClick={() => {
          if (!confirmNew) return setConfirmNew(true);
          setConfirmNew(false);
          onGame({ players: seats.length, turn: 0, log: [] });
          reset();
        }}
        style={{ alignSelf: "center", marginTop: 8, color: confirmNew ? "var(--th-danger, #fecaca)" : undefined }}
      >
        {confirmNew ? "Tap again to start a new game" : "New game"}
      </TextButton>
    </>
  );
}

function WordEntry({ index, draft, dictionary, onChange, onRemove }: { index: number; draft: Draft; dictionary: Set<string> | null | "loading"; onChange: (d: Draft) => void; onRemove?: () => void }) {
  const word = cleanWord(draft.text);
  const label = index === 0 ? "The word" : `Crossing word ${index}`;
  return (
    <Glass as="div" style={{ padding: 12, marginTop: index > 0 ? 10 : 0, display: "flex", flexDirection: "column", gap: 10 }} label={label}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <label htmlFor={`cw-word-${index}`} className="ojk-sr">
          {label}
        </label>
        <input
          id={`cw-word-${index}`}
          className="ojk-input ojk-focus"
          value={draft.text}
          placeholder={index === 0 ? "Type the word" : "Type the crossing word"}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          onChange={(e) => onChange({ ...draft, text: e.target.value, letters: lettersOf(e.target.value, draft.letters) })}
          style={{ flex: 1, minWidth: 0, height: 46, borderRadius: 12, border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.16)", background: "rgba(var(--th-lo-rgb, 0,0,0), 0.22)", color: INK, fontFamily: SANS, fontSize: 18, letterSpacing: "2px", textTransform: "uppercase", padding: "0 12px" }}
        />
        {onRemove && (
          <button type="button" className="ojk-btn" onClick={onRemove} aria-label={`Remove ${label.toLowerCase()}`} style={{ width: 40, height: 40, border: 0, background: "transparent", color: INK_DIM, fontSize: 18, cursor: "pointer" }}>
            ✕
          </button>
        )}
      </div>

      {draft.letters.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {draft.letters.map((l, i) => {
            const look = SQUARE_LOOK[l.square];
            return (
              <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <LetterTile letter={l.letter} blank={l.square === "blank"} board={l.square === "board"} />
                <button
                  type="button"
                  className="ojk-btn"
                  aria-label={`${l.letter.toUpperCase()}: ${look.name}. Tap to change`}
                  onClick={() => onChange({ ...draft, letters: draft.letters.map((x, j) => (j === i ? { ...x, square: nextSquare(x.square) } : x)) })}
                  style={{ ...squareButton, background: look.bg, color: look.fg, borderStyle: l.square === "plain" ? "dashed" : "solid" }}
                >
                  {look.label}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <Segmented<WordMultiplier>
        label="Word bonus"
        value={draft.multiplier}
        onChange={(multiplier) => onChange({ ...draft, multiplier })}
        tone={draft.multiplier === 3 || draft.multiplier === 9 ? "#e86a7a" : draft.multiplier > 1 ? "#f2a0aa" : undefined}
        choices={[
          { value: 1, label: "None" },
          { value: 2, label: "Double", hint: "Double word" },
          { value: 3, label: "Triple", hint: "Triple word" },
          { value: 4, label: "×4", hint: "Two double-word squares" },
          { value: 9, label: "×9", hint: "Two triple-word squares" },
        ]}
      />

      {word.length > 1 && (
        <div aria-live="polite" style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
          {dictionary === "loading" ? (
            <span style={{ color: INK_DIM }}>Checking the word list…</span>
          ) : dictionary === null ? (
            <span style={{ color: INK_DIM }}>The word list couldn't load, so this word isn't checked</span>
          ) : dictionary.has(word) ? (
            <>
              <Mark ok /> {word.toUpperCase()} is in the word list
            </>
          ) : (
            <>
              <Mark ok={false} /> {word.toUpperCase()} isn't in the word list
            </>
          )}
        </div>
      )}
    </Glass>
  );
}

function LetterTile({ letter, blank, board }: { letter: string; blank: boolean; board: boolean }) {
  return (
    <div
      role="img"
      aria-label={`${letter.toUpperCase()}${blank ? ", blank" : ""}`}
      style={{ position: "relative", width: 42, height: 46, borderRadius: 7, background: IVORY, boxShadow: `0 3px 0 ${IVORY_EDGE}, 0 5px 8px rgba(var(--th-lo-rgb, 0,0,0), 0.28)`, display: "flex", alignItems: "center", justifyContent: "center", opacity: board ? 0.72 : 1 }}
    >
      <span style={{ fontFamily: SANS, fontSize: 22, fontWeight: 800, color: blank ? "#8a8070" : "#1f2430" }}>{letter.toUpperCase()}</span>
      {!blank && <span style={{ position: "absolute", right: 4, bottom: 2, fontSize: 9, fontWeight: 700, color: "#1f2430" }}>{LETTER_VALUES[letter]}</span>}
    </div>
  );
}

function Mark({ ok }: { ok: boolean }) {
  return (
    <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 12, background: ok ? "#4ade80" : "#f87171", color: "var(--th-pick-ink, #0b2a21)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 14 }}>
      {ok ? "✓" : "✕"}
    </span>
  );
}

const squareButton: CSSProperties = {
  width: 42,
  height: 24,
  borderRadius: 6,
  border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.3)",
  fontFamily: SANS,
  fontSize: 10.5,
  fontWeight: 800,
  cursor: "pointer",
  padding: 0,
};
