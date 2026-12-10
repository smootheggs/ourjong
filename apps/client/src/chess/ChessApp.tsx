import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { agreeDraw, current, fromUci, move as playMove, moveList, newGame, openingName, resign, takeBack, timeOut, toPgn, toFen } from "@ourjong/chess";
import type { ChessLevel, Game, Move, Side } from "@ourjong/chess";
import { getSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { Coin, Glass, GlassButton, GoldButton, Screen, SectionLabel, Segmented, TextButton, Toggle } from "../ui/kit";
import { CREAM, GOLD_DEEP, GOLD_GRADIENT, INK, INK_DIM, SANS, SERIF } from "../ui/theme";
import { ChessBoard, kindOf } from "./ChessBoard";
import { PieceIcon } from "./Pieces";
import { askBot } from "./botClient";
import { CLOCK_CHOICES, formatClock, newClock, press, remaining, resume, stop } from "./clock";
import type { ChessClock, ClockChoice } from "./clock";

const LEVEL_NAMES: Record<ChessLevel, string> = { 1: "Novice", 2: "Intermediate", 3: "Expert" };

interface ChessSetup {
  readonly opponent: "bot" | "person";
  readonly level: ChessLevel;
  readonly colour: "w" | "b" | "random";
  readonly clock: ClockChoice;
  /** Pass & Play: turn the board round for each player. */
  readonly flip: boolean;
}

interface Match {
  readonly game: Game;
  /** The person's side against a bot; null for Pass & Play. */
  readonly you: Side | null;
  readonly level: ChessLevel;
  readonly clock: ChessClock | null;
  readonly flip: boolean;
}

/**
 * Chess (mockup "Chess"): the opponent's bar and clock above the board, yours below, the moves
 * so far, and Undo, Offer a draw, Resign and the coach. Against a bot or Pass & Play, with or
 * without a clock. The game lives in memory, like the other tables.
 */
export function ChessApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const [setup, setSetup] = useState<ChessSetup>(() => ({ opponent: "bot", level: getSettings().botLevel as ChessLevel, colour: "w", clock: "none", flip: false }));
  const [match, setMatch] = useState<Match | null>(null);
  const [view, setView] = useState<"setup" | "board">("setup");
  const [thinking, setThinking] = useState(false);
  const [hint, setHint] = useState<{ move: Move; reason: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [confirm, setConfirm] = useState<"resign" | "draw" | null>(null);
  const ask = useRef(0);

  useEffect(() => onResumable?.(match !== null && match.game.ending === null), [match, onResumable]);

  const game = match?.game ?? null;
  const pos = game ? current(game) : null;
  const botSide: Side | null = match && match.you ? (match.you === "w" ? "b" : "w") : null;
  const botToMove = !!(match && pos && botSide === pos.turn && !match.game.ending);

  /* ---------- Starting ---------- */

  const start = (s: ChessSetup = setup) => {
    const you: Side | null = s.opponent === "person" ? null : s.colour === "random" ? (Math.random() < 0.5 ? "w" : "b") : s.colour;
    const choice = CLOCK_CHOICES.find((c) => c.id === s.clock)!;
    setMatch({ game: newGame(), you, level: s.level, clock: choice.minutes > 0 ? newClock(choice.minutes, choice.increment) : null, flip: s.flip });
    setHint(null);
    setNote(null);
    setConfirm(null);
    setView("board");
    ask.current++;
  };

  /* ---------- Moves ---------- */

  const apply = useCallback((m: Move) => {
    setMatch((mt) => {
      if (!mt || mt.game.ending) return mt;
      const mover = current(mt.game).turn;
      const game = playMove(mt.game, m);
      let clock = mt.clock ? press(mt.clock, mover, Date.now()) : null;
      if (clock && game.ending) clock = stop(clock, Date.now());
      return { ...mt, game, clock };
    });
    clack(m.captured ? "double" : "place");
    haptic(8);
    setHint(null);
    setNote(null);
  }, []);

  // The bot moves when it's its turn, thinking in the background.
  useEffect(() => {
    if (!active || view !== "board" || !match || !botToMove || !pos) return;
    const token = ++ask.current;
    setThinking(true);
    const started = Date.now();
    void askBot({ kind: "move", fen: toFen(pos), level: match.level, seed: `${started}-${match.game.moves.length}` }).then((reply) => {
      if (token !== ask.current) return; // the game moved on (undo, new game, left)
      const wait = Math.max(0, 450 - (Date.now() - started)); // never instant: people like to see it come
      setTimeout(() => {
        if (token !== ask.current) return;
        setThinking(false);
        const m = reply.uci ? fromUci(pos, reply.uci) : null;
        if (m) apply(m);
      }, wait);
    });
    return () => {
      ask.current++;
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, match?.game, botToMove]);

  // The clocks: tick while running; a flag falls at zero.
  const running = !!(match?.clock?.running && !match.game.ending);
  useEffect(() => {
    if (!running || !active) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running, active]);
  useEffect(() => {
    if (!match?.clock || !match.clock.running || match.game.ending) return;
    const side = match.clock.running;
    if (remaining(match.clock, side, now) <= 0) {
      setMatch((mt) => (mt ? { ...mt, game: timeOut(mt.game, side), clock: mt.clock ? stop(mt.clock, Date.now()) : null } : mt));
      chime();
    }
  }, [now, match]);
  // The first move starts the clock (white's clock starts once white has moved, black's runs).
  useEffect(() => {
    setMatch((mt) => (mt && mt.clock && mt.clock.running === null && mt.game.moves.length > 0 && !mt.game.ending ? { ...mt, clock: resume(mt.clock, current(mt.game).turn, Date.now()) } : mt));
  }, [match?.game.moves.length, active]);
  // Away in the hall, both clocks stop.
  useEffect(() => {
    if (!active) setMatch((mt) => (mt?.clock?.running ? { ...mt, clock: stop(mt.clock, Date.now()) } : mt));
  }, [active]);

  useEffect(() => {
    if (game?.ending) chime();
  }, [game?.ending]);

  if (!active) return null;

  if (view === "setup" || !match || !game || !pos) {
    return <ChessSetupScreen setup={setup} onSetup={setSetup} onStart={() => start()} onHall={onExit} onResume={match && !match.game.ending ? () => setView("board") : null} />;
  }

  /* ---------- The table ---------- */

  const pass = match.you === null;
  const bottom: Side = pass ? (match.flip ? pos.turn : "w") : match.you!;
  const top: Side = bottom === "w" ? "b" : "w";
  const nameOf = (side: Side) => (pass ? (side === "w" ? "White" : "Black") : side === match.you ? "You" : `${LEVEL_NAMES[match.level]} bot`);
  const opening = openingName(game.moves.map((m) => m.san));
  const lastMove = game.moves[game.moves.length - 1]?.move ?? null;
  const yourTurn = !game.ending && (pass || pos.turn === match.you);
  const status = (side: Side) => {
    const parts: string[] = [side === "w" ? "White" : "Black"];
    if (game.ending || pos.turn !== side) return parts[0]!;
    parts.push(thinking && side === botSide ? "thinking…" : "to move");
    if (isCheck(game)) parts.push("check!");
    if (hint && side !== botSide) parts.push(hint.reason);
    return parts.join(" · ");
  };

  const undo = () => {
    ask.current++;
    setThinking(false);
    setHint(null);
    setMatch((mt) => {
      if (!mt) return mt;
      // Against a bot, take back your move and its reply.
      const plies = mt.you === null ? 1 : current(mt.game).turn === mt.you ? 2 : 1;
      const game = takeBack(mt.game, plies);
      const t = Date.now();
      const clock = mt.clock ? (game.moves.length > 0 ? resume(stop(mt.clock, t), current(game).turn, t) : stop(mt.clock, t)) : null;
      return { ...mt, game, clock };
    });
    clack("soft");
  };

  const offerDraw = () => {
    if (pass) {
      setConfirm("draw");
      return;
    }
    setNote("The bot is thinking about your offer…");
    void askBot({ kind: "draw", fen: toFen(pos), side: botSide! }).then((r) => {
      if (r.accept) setMatch((mt) => (mt ? { ...mt, game: agreeDraw(mt.game), clock: mt.clock ? stop(mt.clock, Date.now()) : null } : mt));
      else setNote("The bot declines: it likes its position.");
    });
  };

  const showPlan = () => {
    setNote("The coach is looking…");
    void askBot({ kind: "coach", fen: toFen(pos) }).then((r) => {
      const m = r.uci ? fromUci(pos, r.uci) : null;
      setNote(null);
      if (m) setHint({ move: m, reason: r.reason ?? "" });
    });
  };

  const clockOf = (side: Side) => (match.clock ? remaining(match.clock, side, now) : null);

  return (
    <Screen felt="table" maxWidth={1240} label="Chess">
      <style>{CHESS_CSS}</style>
      <div className="chess-layout">
        <div className="chess-board-col">
          <PlayerBar side={top} name={nameOf(top)} sub={top === "b" && opening ? `${status(top)} · ${opening}` : status(top)} clock={clockOf(top)} live={match.clock?.running === top} onCoin={() => setView("setup")} coin />
          <ChessBoard pos={pos} flipped={bottom === "b"} canMove={yourTurn && !thinking} lastMove={lastMove} hint={hint?.move ?? null} onMove={apply} />
          <PlayerBar side={bottom} name={nameOf(bottom)} sub={bottom === "w" && opening && top !== "b" ? `${status(bottom)} · ${opening}` : status(bottom)} clock={clockOf(bottom)} live={match.clock?.running === bottom} />
        </div>
        <div className="chess-side-col">
          <Glass style={{ padding: "12px 18px" }} label="Moves">
            <span style={{ fontSize: 12, letterSpacing: "1.3px", color: INK_DIM, fontWeight: 600 }}>MOVES</span>
            <p aria-live="polite" style={{ margin: "6px 0 0", fontSize: 15, lineHeight: 1.6, maxHeight: 160, overflowY: "auto", wordSpacing: 2 }}>
              {game.moves.length === 0 ? <span style={{ color: INK_DIM }}>White to start{opening ? "" : ""}</span> : <MoveText text={moveList(game)} />}
            </p>
          </Glass>
          {note && (
            <p role="status" style={{ margin: 0, fontSize: 14, color: "#ffe3a1" }}>
              {note}
            </p>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <Pill onClick={undo} disabled={game.moves.length === 0 || (!pass && game.moves.length === 1 && match.you === "b")}>
              Undo
            </Pill>
            <Pill onClick={offerDraw} disabled={!!game.ending || game.moves.length < 2}>
              Offer a draw
            </Pill>
            <Pill onClick={() => setConfirm("resign")} disabled={!!game.ending}>
              Resign
            </Pill>
            <span style={{ flex: 1 }} />
            <Pill onClick={showPlan} disabled={!yourTurn || thinking} gold>
              Coach: show a plan
            </Pill>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <TextButton onClick={() => setView("setup")}>New game</TextButton>
            <TextButton onClick={onExit}>Game Hall</TextButton>
          </div>
        </div>
      </div>

      {confirm && !game.ending && (
        <Dialog label={confirm === "resign" ? "Resign?" : "Accept a draw?"} onClose={() => setConfirm(null)}>
          <p style={{ margin: 0, fontSize: 16 }}>
            {confirm === "resign" ? `${pass ? (pos.turn === "w" ? "White" : "Black") : "You"} resign${pass ? "s" : ""} this game?` : `${pos.turn === "w" ? "Black" : "White"}, ${pos.turn === "w" ? "White" : "Black"} offers a draw. Accept?`}
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <GlassButton style={{ flex: 1 }} onClick={() => setConfirm(null)}>
              {confirm === "resign" ? "Keep playing" : "Decline"}
            </GlassButton>
            <GoldButton
              style={{ flex: 1 }}
              onClick={() => {
                const side = pass ? pos.turn : match.you!;
                setMatch((mt) => (mt ? { ...mt, game: confirm === "resign" ? resign(mt.game, side) : agreeDraw(mt.game), clock: mt.clock ? stop(mt.clock, Date.now()) : null } : mt));
                setConfirm(null);
              }}
            >
              {confirm === "resign" ? "Resign" : "Accept the draw"}
            </GoldButton>
          </div>
        </Dialog>
      )}

      {game.ending && <EndCard match={match} nameOf={nameOf} onRematch={() => start({ ...setup, colour: match.you === "w" ? "b" : match.you === "b" ? "w" : setup.colour })} onUndo={undo} onSetup={() => setView("setup")} onHall={onExit} />}
    </Screen>
  );
}

function isCheck(game: Game): boolean {
  return /[+#]$/.test(game.moves[game.moves.length - 1]?.san ?? "");
}

/** The move list, the latest move in gold. */
function MoveText({ text }: { text: string }) {
  const parts = text.split(" ");
  return (
    <>
      {parts.map((p, i) => (
        <span key={i} style={i === parts.length - 1 ? { color: "#ffd978", fontWeight: 700 } : /^\d+\./.test(p) ? { color: INK_DIM } : undefined}>
          {p}{" "}
        </span>
      ))}
    </>
  );
}

function PlayerBar({ side, name, sub, clock, live, coin, onCoin }: { side: Side; name: string; sub: string; clock: number | null; live: boolean; coin?: boolean; onCoin?: () => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      {coin && <Coin glyph="♞" size={52} onClick={onCoin} label="Chess menu" />}
      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, padding: "8px 10px 8px 12px", borderRadius: 18, background: "linear-gradient(180deg, rgba(20,40,34,0.82), rgba(8,20,16,0.82))", border: "1px solid rgba(255,255,255,0.10)" }}>
        <span style={{ width: 38, height: 38, borderRadius: "50%", background: "rgba(0,0,0,0.3)", display: "flex", alignItems: "center", justifyContent: "center", padding: 5, boxSizing: "border-box", flex: "none" }}>
          <PieceIcon kind="k" white={side === "w"} />
        </span>
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 16, fontWeight: 600 }}>{name}</span>
          <span style={{ fontSize: 13, color: INK_DIM, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</span>
        </span>
        {clock !== null && (
          <span role="timer" aria-label={`${name}'s clock ${formatClock(clock)}`} style={{ minWidth: 92, padding: "8px 14px", borderRadius: 12, textAlign: "center", fontFamily: SANS, fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums", background: live ? GOLD_GRADIENT : "rgba(0,0,0,0.4)", color: live ? "#2a1a08" : clock < 20_000 ? "#fca5a5" : INK }}>
            {formatClock(clock)}
          </span>
        )}
      </div>
    </div>
  );
}

function EndCard({ match, nameOf, onRematch, onUndo, onSetup, onHall }: { match: Match; nameOf: (s: Side) => string; onRematch: () => void; onUndo: () => void; onSetup: () => void; onHall: () => void }) {
  const end = match.game.ending!;
  const [copied, setCopied] = useState(false);
  const winner: Side | null = end.result === "1-0" ? "w" : end.result === "0-1" ? "b" : null;
  const title = winner ? (match.you === null ? `${winner === "w" ? "White" : "Black"} wins` : winner === match.you ? "You win!" : `The ${nameOf(winner)} wins`) : "A draw";
  const how: Record<string, string> = {
    checkmate: "by checkmate",
    resignation: "by resignation",
    time: "on time",
    stalemate: "by stalemate",
    repetition: "by threefold repetition",
    "fifty moves": "by the fifty-move rule",
    "insufficient material": "with not enough pieces left to mate",
    agreement: "by agreement",
    "time vs. insufficient material": "a flag fell, but the other side couldn't mate",
  };
  return (
    <Dialog label="Game over">
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <Coin glyph="♞" size={52} />
        <div>
          <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 28, color: CREAM }}>{title}</h2>
          <p style={{ margin: "2px 0 0", fontSize: 14, color: INK_DIM }}>
            {end.result} · {how[end.reason]} · {Math.ceil(match.game.moves.length / 2)} moves
          </p>
        </div>
      </div>
      <GoldButton onClick={onRematch}>{match.you ? "Rematch, colours swapped" : "Play again"}</GoldButton>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <TextButton
          onClick={() => {
            const pgn = toPgn(match.game, { white: nameOf("w"), black: nameOf("b") });
            void navigator.clipboard?.writeText(pgn).then(() => setCopied(true), () => setCopied(false));
          }}
        >
          {copied ? "PGN copied" : "Copy PGN"}
        </TextButton>
        {match.you !== null && (end.reason === "checkmate" || end.reason === "stalemate" || end.reason === "repetition") && <TextButton onClick={onUndo}>Take back and play on</TextButton>}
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

/* ---------- Setup ---------- */

function ChessSetupScreen({ setup, onSetup, onStart, onHall, onResume }: { setup: ChessSetup; onSetup: (s: ChessSetup) => void; onStart: () => void; onHall: () => void; onResume: (() => void) | null }) {
  const set = (patch: Partial<ChessSetup>) => onSetup({ ...setup, ...patch });
  return (
    <Screen label="Chess" maxWidth={560}>
      <header style={{ display: "flex", alignItems: "center", minHeight: 56 }}>
        <TextButton onClick={onHall} label="Back to the Game Hall" style={{ color: INK, fontWeight: 600 }}>
          ‹ Game Hall
        </TextButton>
      </header>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center" }}>
        <Coin glyph="♞" size={84} />
        <h1 style={{ margin: "12px 0 0", fontFamily: SERIF, fontSize: "clamp(32px, 7vw, 44px)", fontWeight: 700, color: CREAM }}>Chess</h1>
        <p style={{ margin: 0, fontSize: 15, color: INK_DIM }}>Every rule, a clock if you want one, and a coach for when you're stuck.</p>
      </div>

      <SectionLabel>Opponent</SectionLabel>
      <Segmented<ChessSetup["opponent"]>
        label="Opponent"
        value={setup.opponent}
        onChange={(opponent) => set({ opponent })}
        choices={[
          { value: "bot", label: "A bot" },
          { value: "person", label: "Pass & Play" },
        ]}
      />
      {setup.opponent === "bot" ? (
        <>
          <SectionLabel>Bot strength</SectionLabel>
          <Segmented<ChessLevel> label="Bot strength" value={setup.level} onChange={(level) => set({ level })} choices={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVEL_NAMES[l] }))} />
          <SectionLabel>You play</SectionLabel>
          <Segmented<ChessSetup["colour"]>
            label="You play"
            value={setup.colour}
            onChange={(colour) => set({ colour })}
            choices={[
              { value: "w", label: "White" },
              { value: "b", label: "Black" },
              { value: "random", label: "Either" },
            ]}
          />
        </>
      ) : (
        <Glass as="div" style={{ padding: "4px 16px", marginTop: 10 }}>
          <Toggle label="Turn the board for each player" hint="For playing across the table; off when you sit side by side" checked={setup.flip} onChange={(flip) => set({ flip })} />
        </Glass>
      )}
      <SectionLabel>Clock</SectionLabel>
      <Segmented<ClockChoice> label="Clock" value={setup.clock} onChange={(clock) => set({ clock })} choices={CLOCK_CHOICES.map((c) => ({ value: c.id, label: c.label }))} />

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 24 }}>
        <GoldButton onClick={onStart}>Start</GoldButton>
        {onResume && <GlassButton onClick={onResume}>Back to the game in progress</GlassButton>}
      </div>
    </Screen>
  );
}

const CHESS_CSS = `
.chess-layout { display: flex; flex-direction: column; gap: 14px; max-width: 760px; margin: 0 auto; }
.chess-board-col { display: flex; flex-direction: column; gap: 12px; container-type: inline-size; }
.chess-side-col { display: flex; flex-direction: column; gap: 12px; }
@media (min-aspect-ratio: 5/4) {
  .chess-layout { flex-direction: row; max-width: none; align-items: flex-start; }
  .chess-board-col { width: min(calc(100dvh - 210px), 62vw); flex: none; }
  .chess-side-col { flex: 1; min-width: 260px; padding-top: 64px; }
}
`;

export { kindOf };
