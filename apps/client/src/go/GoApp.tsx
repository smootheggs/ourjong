import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  BLACK,
  DEFAULT_KOMI,
  PASS,
  WHITE,
  agreeCount,
  currentPosition,
  isCounting,
  newGoGame,
  playMove,
  resign,
  resultText,
  resumePlay,
  scoreArea,
  toSgf,
  toggleDead,
  tryPlay,
  undoMoves,
} from "@ourjong/go";
import type { BoardSize, GoGame, GoLevel, Stone } from "@ourjong/go";
import { getSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { Coin, Glass, GlassButton, GoldButton, Screen, SectionLabel, Segmented, TextButton } from "../ui/kit";
import { CREAM, GOLD_DEEP, INK, INK_DIM, SANS, SERIF } from "../ui/theme";
import { GoBoard, StoneIcon } from "./GoBoard";
import { askBot } from "./botClient";
import { toWire } from "./wire";

const LEVEL_NAMES: Record<GoLevel, string> = { 1: "Novice", 2: "Intermediate", 3: "Expert" };

interface GoSetup {
  readonly opponent: "bot" | "person";
  readonly level: GoLevel;
  readonly colour: "b" | "w" | "random";
  readonly size: BoardSize;
}

interface Match {
  readonly game: GoGame;
  /** Your colour against a bot; null for Pass & Play. */
  readonly you: Stone | null;
  readonly level: GoLevel;
}

const stoneName = (c: Stone) => (c === BLACK ? "Black" : "White");

/**
 * Go (mockup "Go: counting the board"): the board, the players with their captures, Pass, Undo,
 * Resign and the coach, and when both players pass, counting: dead stones marked (the bot's guess
 * first), the area count with komi, and "Agree to the count" or "Resume play".
 */
export function GoApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const [setup, setSetup] = useState<GoSetup>(() => ({ opponent: "bot", level: getSettings().botLevel as GoLevel, colour: "b", size: 9 }));
  const [match, setMatch] = useState<Match | null>(null);
  const [view, setView] = useState<"setup" | "board">("setup");
  const [thinking, setThinking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [hint, setHint] = useState<{ point: number; reason: string } | null>(null);
  const [dead, setDead] = useState<ReadonlySet<number>>(new Set());
  const [confirmResign, setConfirmResign] = useState(false);
  const ask = useRef(0);

  useEffect(() => onResumable?.(match !== null && match.game.ending === null), [match, onResumable]);

  const game = match?.game ?? null;
  const pos = game ? currentPosition(game) : null;
  const counting = game ? isCounting(game) : false;
  const botSide: Stone | null = match?.you ? (match.you === BLACK ? WHITE : BLACK) : null;
  const botToMove = !!(match && pos && !counting && !match.game.ending && botSide === pos.turn);

  const start = (s: GoSetup = setup) => {
    const you: Stone | null = s.opponent === "person" ? null : s.colour === "random" ? (Math.random() < 0.5 ? BLACK : WHITE) : s.colour === "b" ? BLACK : WHITE;
    setMatch({ game: newGoGame(s.size, DEFAULT_KOMI), you, level: s.level });
    setDead(new Set());
    setHint(null);
    setNote(null);
    setConfirmResign(false);
    setView("board");
    ask.current++;
  };

  const apply = (point: number, by: "you" | "bot") => {
    setMatch((mt) => {
      if (!mt) return mt;
      const next = playMove(mt.game, point);
      return next ? { ...mt, game: next } : mt;
    });
    if (point === PASS) {
      setNote(by === "bot" ? "The bot passes." : null);
    } else {
      setNote(null);
      const r = pos ? tryPlay(pos, point) : null;
      clack(r && r.captured.length > 0 ? "double" : "place");
      haptic(8);
    }
    setHint(null);
  };

  // The bot plays when it is its turn.
  useEffect(() => {
    if (!active || view !== "board" || !match || !botToMove || !pos) return;
    const token = ++ask.current;
    setThinking(true);
    const started = Date.now();
    void askBot({ kind: "move", pos: toWire(pos), level: match.level, seed: `${started}-${match.game.moves.length}`, komi: match.game.komi, moveNumber: match.game.moves.length }).then((reply) => {
      if (token !== ask.current) return;
      const wait = Math.max(0, 350 - (Date.now() - started));
      setTimeout(() => {
        if (token !== ask.current) return;
        setThinking(false);
        if (reply.decision === "resign") {
          setMatch((mt) => (mt ? { ...mt, game: resign(mt.game, botSide!) } : mt));
          return;
        }
        apply(reply.decision === "move" && reply.point !== undefined ? reply.point : PASS, "bot");
      }, wait);
    });
    return () => {
      ask.current++;
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, match?.game, botToMove]);

  // Counting starts: the bot's guess at the dead stones.
  useEffect(() => {
    if (!counting || !pos) return;
    setDead(new Set());
    let live = true;
    void askBot({ kind: "dead", pos: toWire(pos), seed: `dead-${match?.game.moves.length}` }).then((r) => {
      if (live) setDead(new Set(r.dead ?? []));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counting, match?.game.moves.length]);

  useEffect(() => {
    if (game?.ending) chime();
  }, [game?.ending]);

  const score = useMemo(() => (counting && pos && game ? scoreArea(pos, dead, game.komi) : null), [counting, pos, dead, game]);

  if (!active) return null;
  if (view === "setup" || !match || !game || !pos) {
    return <GoSetupScreen setup={setup} onSetup={setSetup} onStart={() => start()} onHall={onExit} onResume={match && !match.game.ending ? () => setView("board") : null} />;
  }

  const pass = match.you === null;
  const nameOf = (c: Stone) => (pass ? stoneName(c) : c === match.you ? "You" : "Bot");
  const yourTurn = !game.ending && !counting && (pass || pos.turn === match.you) && !thinking;
  const lastMove = game.moves.length > 0 ? game.moves[game.moves.length - 1]! : null;

  const onPoint = (p: number) => {
    if (counting) {
      if (pos.board[p] !== 0) setDead((d) => toggleDead(pos, d, p));
      return;
    }
    if (!yourTurn) return;
    if (!tryPlay(pos, p)) {
      setNote(pos.board[p] !== 0 ? null : p === pos.ko ? "Ko: you can't take back right away. Play elsewhere first." : "That would be suicide: the stone would have no liberties.");
      return;
    }
    apply(p, "you");
  };

  const undo = () => {
    ask.current++;
    setThinking(false);
    setHint(null);
    setNote(null);
    setMatch((mt) => {
      if (!mt) return mt;
      const plies = mt.you === null ? 1 : currentPosition(mt.game).turn === mt.you ? 2 : 1;
      return { ...mt, game: undoMoves(mt.game, plies) };
    });
  };

  const showPlan = () => {
    setNote("The coach is looking…");
    void askBot({ kind: "coach", pos: toWire(pos), seed: `coach-${game.moves.length}`, komi: game.komi }).then((r) => {
      setNote(null);
      if (r.point !== undefined) setHint({ point: r.point, reason: r.reason ?? "" });
      else setNote("The coach would pass here.");
    });
  };

  const status = (() => {
    if (game.ending) return "Game over";
    if (counting) return "Counting";
    if (thinking) return pass ? `${stoneName(pos.turn)} is thinking…` : "The bot is thinking…";
    return pass ? `${stoneName(pos.turn)} to play` : pos.turn === match.you ? "Your move" : "Bot to play";
  })();

  return (
    <Screen felt="table" maxWidth={1240} label="Go">
      <style>{GO_CSS}</style>
      <div className="go-layout">
        <div className="go-board-col">
          <GoBoard pos={pos} canPlay={yourTurn || counting} lastMove={lastMove} hint={hint?.point ?? null} owner={score?.owner ?? null} dead={counting ? dead : undefined} onPoint={onPoint} />
        </div>
        <div className="go-side-col">
          {counting && score ? (
            <Glass style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }} label="Counting">
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Coin glyph="碁" size={46} />
                <div>
                  <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 24, color: CREAM }}>Counting · 終局</h2>
                  <p style={{ margin: 0, fontSize: 13, color: INK_DIM }}>
                    {game.size}×{game.size} · area scoring · komi {game.komi}
                  </p>
                </div>
              </div>
              <CountRow colour={BLACK} name={pass ? "Black" : `${nameOf(BLACK)} · Black${match.you !== BLACK ? ` · ${LEVEL_NAMES[match.level]}` : ""}`} detail={`${score.blackStones} stones + ${score.blackTerritory} points`} total={score.black} lead={score.winner === BLACK} />
              <CountRow colour={WHITE} name={pass ? "White" : `${nameOf(WHITE)} · White${match.you !== WHITE ? ` · ${LEVEL_NAMES[match.level]}` : ""}`} detail={`${score.whiteStones} stones + ${score.whiteTerritory} points + ${game.komi} komi`} total={score.white} lead={score.winner === WHITE} />
              <div>
                <p style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "#ffe3a1" }}>{score.winner === null ? "A tie (jigo)" : `${stoneName(score.winner)} by ${score.margin}`}</p>
                <p style={{ margin: "4px 0 0", fontSize: 14, color: INK_DIM, lineHeight: 1.45 }}>
                  Stones marked × are dead: the count takes them off. Tap any group to mark it dead or alive before you agree.
                </p>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <GlassButton style={{ flex: 1 }} onClick={() => setMatch((mt) => (mt ? { ...mt, game: resumePlay(mt.game) } : mt))}>
                  Resume play
                </GlassButton>
                <GoldButton style={{ flex: 1.4 }} onClick={() => setMatch((mt) => (mt ? { ...mt, game: agreeCount(mt.game, dead) } : mt))}>
                  Agree to the count
                </GoldButton>
              </div>
            </Glass>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Coin glyph="碁" size={50} onClick={() => setView("setup")} label="Go menu" />
                <div>
                  <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 24, color: CREAM }}>{status}</h2>
                  <p style={{ margin: 0, fontSize: 13, color: INK_DIM }}>
                    {game.size}×{game.size} · komi {game.komi} · move {game.moves.length + 1}
                  </p>
                </div>
              </div>
              <PlayerRow colour={BLACK} name={nameOf(BLACK)} sub={match.you !== null && match.you !== BLACK ? LEVEL_NAMES[match.level] : null} captures={pos.captures[BLACK]} toMove={!game.ending && pos.turn === BLACK} />
              <PlayerRow colour={WHITE} name={nameOf(WHITE)} sub={match.you !== null && match.you !== WHITE ? LEVEL_NAMES[match.level] : null} captures={pos.captures[WHITE]} toMove={!game.ending && pos.turn === WHITE} />
              {(hint || note) && (
                <Glass style={{ padding: "12px 16px", display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <span aria-hidden="true" style={{ width: 26, height: 26, flex: "none", borderRadius: "50%", background: "rgba(242,177,52,0.16)", color: GOLD_DEEP, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>
                    ✦
                  </span>
                  <p role="status" style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>
                    {hint ? (
                      <>
                        <strong style={{ color: "#ffe3a1" }}>Coach.</strong> {hint.reason}.
                      </>
                    ) : (
                      note
                    )}
                  </p>
                </Glass>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Pill onClick={() => apply(PASS, "you")} disabled={!yourTurn}>
                  Pass
                </Pill>
                <Pill onClick={undo} disabled={game.moves.length === 0 || (!pass && game.moves.length === 1 && match.you === WHITE)}>
                  Undo
                </Pill>
                <Pill onClick={() => setConfirmResign(true)} disabled={!!game.ending}>
                  Resign
                </Pill>
                <span style={{ flex: 1 }} />
                <Pill onClick={showPlan} disabled={!yourTurn} gold>
                  Coach: show a move
                </Pill>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <TextButton onClick={() => setView("setup")}>New game</TextButton>
                <TextButton onClick={onExit}>Game Hall</TextButton>
              </div>
            </>
          )}
        </div>
      </div>

      {confirmResign && !game.ending && (
        <Dialog label="Resign?" onClose={() => setConfirmResign(false)}>
          <p style={{ margin: 0, fontSize: 16 }}>{pass ? `${stoneName(pos.turn)} resigns this game?` : "Resign this game?"}</p>
          <div style={{ display: "flex", gap: 8 }}>
            <GlassButton style={{ flex: 1 }} onClick={() => setConfirmResign(false)}>
              Keep playing
            </GlassButton>
            <GoldButton
              style={{ flex: 1 }}
              onClick={() => {
                setMatch((mt) => (mt ? { ...mt, game: resign(mt.game, pass ? currentPosition(mt.game).turn : mt.you!) } : mt));
                setConfirmResign(false);
              }}
            >
              Resign
            </GoldButton>
          </div>
        </Dialog>
      )}

      {game.ending && <EndCard match={match} nameOf={nameOf} onRematch={() => start({ ...setup, colour: match.you === BLACK ? "w" : match.you === WHITE ? "b" : setup.colour })} onSetup={() => setView("setup")} onHall={onExit} />}
    </Screen>
  );
}

function PlayerRow({ colour, name, sub, captures, toMove }: { colour: Stone; name: string; sub: string | null; captures: number; toMove: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderRadius: 18, background: "linear-gradient(180deg, rgba(20,40,34,0.82), rgba(8,20,16,0.82))", border: `1px solid ${toMove ? "rgba(242,177,52,0.6)" : "rgba(255,255,255,0.1)"}` }}>
      <StoneIcon colour={colour} />
      <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize: 16, fontWeight: 600 }}>
          {name === stoneName(colour) ? name : `${name} · ${stoneName(colour)}`}
          {sub ? ` · ${sub}` : ""}
        </span>
        <span style={{ fontSize: 13, color: INK_DIM }}>
          {captures} captured{toMove ? " · to play" : ""}
        </span>
      </span>
    </div>
  );
}

function CountRow({ colour, name, detail, total, lead }: { colour: Stone; name: string; detail: string; total: number; lead: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, paddingBottom: 10, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
      <StoneIcon colour={colour} />
      <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize: 16, fontWeight: 600 }}>{name}</span>
        <span style={{ fontSize: 13, color: INK_DIM }}>{detail}</span>
      </span>
      <span style={{ fontSize: 26, fontWeight: 700, color: lead ? "#ffd978" : INK, fontVariantNumeric: "tabular-nums" }}>{total}</span>
    </div>
  );
}

function EndCard({ match, nameOf, onRematch, onSetup, onHall }: { match: Match; nameOf: (c: Stone) => string; onRematch: () => void; onSetup: () => void; onHall: () => void }) {
  const end = match.game.ending!;
  const [copied, setCopied] = useState(false);
  const title = end.winner === null ? "A tie (jigo)" : match.you === null ? `${stoneName(end.winner)} wins` : end.winner === match.you ? "You win!" : "The bot wins";
  const how = end.reason !== "count" ? (end.reason === "resignation" ? "by resignation" : "on time") : end.winner === null ? "on the count" : `by ${end.score.margin} on the count`;
  return (
    <Dialog label="Game over">
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <Coin glyph="碁" size={52} />
        <div>
          <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 28, color: CREAM }}>{title}</h2>
          <p style={{ margin: "2px 0 0", fontSize: 14, color: INK_DIM }}>
            {resultText(end)} · {how} · {match.game.moves.length} moves
          </p>
        </div>
      </div>
      <GoldButton onClick={onRematch}>{match.you ? "Rematch, colours swapped" : "Play again"}</GoldButton>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <TextButton
          onClick={() => {
            const sgf = toSgf(match.game, { black: nameOf(BLACK), white: nameOf(WHITE) });
            void navigator.clipboard?.writeText(sgf).then(() => setCopied(true), () => setCopied(false));
          }}
        >
          {copied ? "SGF copied" : "Copy SGF"}
        </TextButton>
        <TextButton onClick={onSetup}>New game</TextButton>
        <TextButton onClick={onHall}>Game Hall</TextButton>
      </div>
    </Dialog>
  );
}

function Dialog({ label, children, onClose }: { label: string; children: ReactNode; onClose?: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={label} onClick={(e) => onClose && e.target === e.currentTarget && onClose()} style={{ position: "fixed", inset: 0, zIndex: 40, background: "rgba(4,14,10,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18, fontFamily: SANS, color: INK }}>
      <Glass style={{ width: "min(460px, 100%)", padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>{children}</Glass>
    </div>
  );
}

function Pill({ children, onClick, disabled, gold }: { children: ReactNode; onClick: () => void; disabled?: boolean; gold?: boolean }) {
  const style: CSSProperties = {
    height: 46,
    padding: "0 18px",
    borderRadius: 999,
    border: `1px solid ${gold ? GOLD_DEEP : "rgba(255,255,255,0.16)"}`,
    background: gold ? "rgba(242,177,52,0.14)" : "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.02))",
    color: gold ? "#ffe3a1" : INK,
    fontFamily: SANS,
    fontSize: 15,
    fontWeight: 500,
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.45 : 1,
    whiteSpace: "nowrap",
  };
  return (
    <button type="button" className="ojk-btn" onClick={onClick} disabled={disabled} style={style}>
      {children}
    </button>
  );
}

function GoSetupScreen({ setup, onSetup, onStart, onHall, onResume }: { setup: GoSetup; onSetup: (s: GoSetup) => void; onStart: () => void; onHall: () => void; onResume: (() => void) | null }) {
  const set = (patch: Partial<GoSetup>) => onSetup({ ...setup, ...patch });
  return (
    <Screen label="Go" maxWidth={560}>
      <header style={{ display: "flex", alignItems: "center", minHeight: 56 }}>
        <TextButton onClick={onHall} label="Back to the Game Hall" style={{ color: INK, fontWeight: 600 }}>
          ‹ Game Hall
        </TextButton>
      </header>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}>
        <Coin glyph="碁" size={84} />
        <h1 style={{ margin: "12px 0 0", fontFamily: SERIF, fontSize: "clamp(32px, 7vw, 44px)", fontWeight: 700, color: CREAM }}>Go</h1>
        <p style={{ margin: 0, fontSize: 15, color: INK_DIM }}>Surround more of the board than your opponent. Area scoring, komi {DEFAULT_KOMI}.</p>
      </div>

      <SectionLabel>Board</SectionLabel>
      <Segmented<BoardSize>
        label="Board"
        value={setup.size}
        onChange={(size) => set({ size })}
        choices={[
          { value: 9, label: "9×9", hint: "A quick game, where the bot is strongest" },
          { value: 13, label: "13×13", hint: "Medium" },
          { value: 19, label: "19×19", hint: "The full board" },
        ]}
      />
      <SectionLabel>Opponent</SectionLabel>
      <Segmented<GoSetup["opponent"]>
        label="Opponent"
        value={setup.opponent}
        onChange={(opponent) => set({ opponent })}
        choices={[
          { value: "bot", label: "A bot" },
          { value: "person", label: "Pass & Play" },
        ]}
      />
      {setup.opponent === "bot" && (
        <>
          <SectionLabel>Bot strength</SectionLabel>
          <Segmented<GoLevel> label="Bot strength" value={setup.level} onChange={(level) => set({ level })} choices={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVEL_NAMES[l] }))} />
          <SectionLabel>You play</SectionLabel>
          <Segmented<GoSetup["colour"]>
            label="You play"
            value={setup.colour}
            onChange={(colour) => set({ colour })}
            choices={[
              { value: "b", label: "Black", hint: "Black plays first" },
              { value: "w", label: "White", hint: "White gets the komi" },
              { value: "random", label: "Either" },
            ]}
          />
        </>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 24 }}>
        <GoldButton onClick={onStart}>Start</GoldButton>
        {onResume && <GlassButton onClick={onResume}>Back to the game in progress</GlassButton>}
      </div>
    </Screen>
  );
}

const GO_CSS = `
.go-layout { display: flex; flex-direction: column; gap: 16px; max-width: 760px; margin: 0 auto; }
.go-board-col { width: 100%; }
.go-side-col { display: flex; flex-direction: column; gap: 12px; }
@media (min-aspect-ratio: 5/4) {
  .go-layout { flex-direction: row; max-width: none; align-items: flex-start; }
  .go-board-col { width: min(calc(100dvh - 72px), 60vw); flex: none; }
  .go-side-col { flex: 1; min-width: 300px; }
}
`;

