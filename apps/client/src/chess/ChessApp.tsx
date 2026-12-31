import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { agreeDraw, current, fromUci, move as playMove, moveList, newGame, openingName, resign, takeBack, timeOut, toPgn, toFen, toUci } from "@ourjong/chess";
import type { ChessLevel, Game, Move, Side } from "@ourjong/chess";
import { getSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { Coin } from "../ui/kit";
import { GOLD_GRADIENT, INK, INK_DIM, SANS } from "../ui/theme";
import { BoardStage } from "../ui/BoardStage";
import { GameMenu, MenuChoice, MenuToggle } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { BoardOptions } from "../ui/BoardOptions";
import { ChessBoard, kindOf } from "./ChessBoard";
import { PieceIcon } from "./Pieces";
import { askBot } from "./botClient";
import { CLOCK_CHOICES, formatClock, newClock, press, remaining, resume, stop } from "./clock";
import type { ChessClock, ClockChoice } from "./clock";
import { chessDuel } from "@ourjong/duels";
import type { DuelAdapter } from "@ourjong/duels";
import { DuelLobby } from "../components/DuelLobby";
import { lanHost } from "../network/lanHost";
import { DrawOfferPanel, RECONNECTING, rematchLabel, useTogether } from "../ui/duel/together";

const LEVEL_NAMES: Record<ChessLevel, string> = {
  1: "Novice",
  2: "Intermediate",
  3: "Expert",
};

interface ChessSetup {
  readonly opponent: "bot" | "person" | "together";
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
  const [setup, setSetup] = useState<ChessSetup>(() => ({
    opponent: "bot",
    level: getSettings().botLevel as ChessLevel,
    colour: "w",
    clock: "none",
    flip: false,
  }));
  const [localMatch, setMatch] = useState<Match | null>(null);
  const [view, setView] = useState<"setup" | "board" | "together">("setup");
  const together = useTogether(chessDuel);
  const online = together.live;
  const onlineGame = together.net.game;
  const onlineSide = together.net.mySide;
  const onlineMatch = useMemo<Match | null>(() => (onlineGame ? { game: onlineGame, you: onlineSide, level: 2, clock: null, flip: false } : null), [onlineGame, onlineSide]);
  // Over the network the game is the room's: the moves the host accepted, replayed here.
  const match: Match | null = online ? onlineMatch : localMatch;

  /** The game as it is now, for answers that arrive late (a coach tip, a reply to a draw offer):
   *  one asked about a game that has moved on since (a move, an undo, a new game) is dropped. */
  const liveGame = useRef<unknown>(null);
  liveGame.current = match?.game ?? null;
  useEffect(() => {
    if (together.invite || together.resumed) setView("together");
  }, [together.invite, together.resumed]);
  useEffect(() => {
    if (online && view === "together") setView("board");
  }, [online, view]);
  const [thinking, setThinking] = useState(false);
  const [hint, setHint] = useState<{ move: Move; reason: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [confirm, setConfirm] = useState<"resign" | "draw" | null>(null);
  const [boardOptions, setBoardOptions] = useState(false);
  const ask = useRef(0);

  useEffect(() => onResumable?.(match !== null && match.game.ending === null), [match, onResumable]);

  const game = match?.game ?? null;
  const pos = game ? current(game) : null;
  const botSide: Side | null = match && match.you ? (match.you === "w" ? "b" : "w") : null;
  const botToMove = !online && !!(match && pos && botSide === pos.turn && !match.game.ending);

  /* ---------- Starting ---------- */

  const start = (s: ChessSetup = setup) => {
    if (s.opponent === "together") {
      setView("together");
      return;
    }
    const you: Side | null = s.opponent === "person" ? null : s.colour === "random" ? (Math.random() < 0.5 ? "w" : "b") : s.colour;
    const choice = CLOCK_CHOICES.find((c) => c.id === s.clock)!;
    setMatch({
      game: newGame(),
      you,
      level: s.level,
      clock: choice.minutes > 0 ? newClock(choice.minutes, choice.increment) : null,
      flip: s.flip,
    });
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
    void askBot({
      kind: "move",
      fen: toFen(pos),
      level: match.level,
      seed: `${started}-${match.game.moves.length}`,
    }).then((reply) => {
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
  const running = online ? together.running !== null && !match?.game.ending : !!(match?.clock?.running && !match.game.ending);
  useEffect(() => {
    if (!running || !active) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running, active]);
  useEffect(() => {
    if (!match?.clock || !match.clock.running || match.game.ending) return;
    const side = match.clock.running;
    if (remaining(match.clock, side, now) <= 0) {
      setMatch((mt) =>
        mt
          ? {
              ...mt,
              game: timeOut(mt.game, side),
              clock: mt.clock ? stop(mt.clock, Date.now()) : null,
            }
          : mt,
      );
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

  const leaveTable = () => {
    if (together.target?.kind === "lan-host") lanHost.stop();
    together.leave();
    setView("setup");
  };
  if (view === "together" && !online) {
    return (
      <DuelLobby
        adapter={chessDuel as DuelAdapter<unknown>}
        net={together.net as never}
        target={together.target}
        onTarget={together.setTarget}
        title="Chess"
        glyph="♞"
        invite={together.invite}
        serverUrl={together.serverUrl}
        onBack={() => setView("setup")}
      />
    );
  }
  if (view !== "board" || !match || !game || !pos) {
    return <ChessSetupScreen setup={setup} onSetup={setSetup} onStart={() => start()} onHall={onExit} onResume={match && !match.game.ending ? () => setView("board") : null} />;
  }

  /* ---------- The table ---------- */

  const pass = match.you === null;
  const bottom: Side = pass ? (match.flip ? pos.turn : "w") : match.you!;
  const top: Side = bottom === "w" ? "b" : "w";
  const nameOf = (side: Side) => (online ? together.nameOf(side) : pass ? (side === "w" ? "White" : "Black") : side === match.you ? "You" : `${LEVEL_NAMES[match.level]} bot`);
  const opening = openingName(game.moves.map((m) => m.san));
  const lastMove = game.moves[game.moves.length - 1]?.move ?? null;
  const yourTurn = !game.ending && (pass || pos.turn === match.you);
  const status = (side: Side) => {
    const parts: string[] = [side === "w" ? "White" : "Black"];
    if (game.ending || pos.turn !== side) return parts[0]!;
    parts.push(thinking && side === botSide ? "thinking…" : "to move");
    if (isCheck(game)) parts.push("check!");
    return parts.join(" · ");
  };
  // The opening's name rides on Black's bar (or White's, when Black is at the bottom... whichever is on top).
  const subOf = (side: Side) => (side === top && opening ? `${status(side)} · ${opening}` : status(side));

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
    const asked = match?.game;
    void askBot({ kind: "draw", fen: toFen(pos), side: botSide! }).then((r) => {
      if (liveGame.current !== asked) return;
      if (r.accept)
        setMatch((mt) =>
          mt && mt.game === asked
            ? {
                ...mt,
                game: agreeDraw(mt.game),
                clock: mt.clock ? stop(mt.clock, Date.now()) : null,
              }
            : mt,
        );
      else setNote("The bot declines: it likes its position.");
    });
  };

  const showPlan = () => {
    setNote("The coach is looking…");
    const asked = match?.game;
    void askBot({ kind: "coach", fen: toFen(pos) }).then((r) => {
      if (liveGame.current !== asked) return;
      const m = r.uci ? fromUci(pos, r.uci) : null;
      setNote(null);
      if (m) setHint({ move: m, reason: r.reason ?? "" });
    });
  };

  const clockOf = (side: Side) => (online ? together.clockOf(side, now) : match.clock ? remaining(match.clock, side, now) : null);
  const opponent = match.you === "w" ? "b" : "w";

  /** Over the network: the move goes to the host (and shows here at once). */
  const sendMove = (m: Move) => {
    together.net.act(toUci(m));
    clack(m.captured ? "double" : "place");
    haptic(8);
    setNote(null);
  };

  const seat = (side: Side) => {
    const clock = clockOf(side);
    const live = online ? together.running === side && !game.ending : match.clock?.running === side;
    return (
      <SeatBar
        icon={<PieceIcon kind="k" white={side === "w"} />}
        name={nameOf(side)}
        sub={subOf(side)}
        active={!game.ending && pos.turn === side}
        label={`${nameOf(side)}, ${side === "w" ? "White" : "Black"}`}
        right={
          clock !== null ? (
            <span
              role="timer"
              aria-label={`${nameOf(side)}'s clock ${formatClock(clock)}`}
              style={{
                minWidth: 88,
                padding: "8px 12px",
                borderRadius: 12,
                textAlign: "center",
                fontFamily: SANS,
                fontSize: 22,
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                background: live ? GOLD_GRADIENT : "rgba(var(--th-lo-rgb, 0,0,0), 0.4)",
                color: live ? "#2a1a08" : clock < 20_000 ? "#fca5a5" : INK,
              }}
            >
              {formatClock(clock)}
            </span>
          ) : undefined
        }
      />
    );
  };

  const corner = <Coin glyph="♞" size={52} onClick={() => setView("setup")} label="Chess menu" />;
  const message =
    online && !together.connected ? (
      RECONNECTING
    ) : hint ? (
      <>
        <strong style={{ color: "var(--th-gold-soft, #ffe3a1)" }}>Coach.</strong> {hint.reason}.
      </>
    ) : (
      note
    );

  const confirmCard = confirm && !game.ending && (
    <ConfirmCard
      kind={confirm}
      pass={pass}
      turn={pos.turn}
      opponent={online ? nameOf(opponent) : undefined}
      onCancel={() => setConfirm(null)}
      onConfirm={() => {
        if (online) {
          if (confirm === "resign") together.net.resign();
          setConfirm(null);
          return;
        }
        const side = pass ? pos.turn : match.you!;
        const kind = confirm;
        setMatch((mt) =>
          mt
            ? {
                ...mt,
                game: kind === "resign" ? resign(mt.game, side) : agreeDraw(mt.game),
                clock: mt.clock ? stop(mt.clock, Date.now()) : null,
              }
            : mt,
        );
        setConfirm(null);
      }}
    />
  );
  const endCard = game.ending && (
    <EndCard
      match={match}
      nameOf={nameOf}
      online={online}
      rematchLabel={online ? rematchLabel(together as never) : undefined}
      onRematch={() =>
        online
          ? together.incoming === "rematch"
            ? together.net.answer(true)
            : together.outgoing !== "rematch" && together.net.offer("rematch")
          : start({
              ...setup,
              colour: match.you === "w" ? "b" : match.you === "b" ? "w" : setup.colour,
            })
      }
      onUndo={undo}
      onSetup={online ? leaveTable : () => setView("setup")}
      onHall={onExit}
    />
  );

  return (
    <>
      <BoardStage
        label="Chess"
        options={{
          reserve: (w) => (w < 560 ? 430 : 360),
          compactReserve: 300,
          tightReserve: 184,
          sideMin: 236,
          sideTight: 200,
          sideMax: 440,
          gap: 16,
          minBoard: 220,
        }}
      >
        {(L) => {
          const board = (
            <div style={{ width: L.board, height: L.board, flex: "none" }}>
              <ChessBoard
                pos={pos}
                flipped={bottom === "b"}
                canMove={yourTurn && !thinking && (!online || together.connected)}
                lastMove={lastMove}
                hint={hint?.move ?? null}
                onMove={online ? sendMove : apply}
              />
            </div>
          );
          const c = L.compact;
          const movesText = moveList(game);
          const panel = (
            <>
              <InfoCard label="Moves" live compact={c} style={c ? undefined : { flex: "1 1 auto", minHeight: 76 }}>
                {c && message ? (
                  <span role="status" style={{ color: hint ? INK : "var(--th-gold-soft, #ffe3a1)" }}>
                    {message}
                  </span>
                ) : game.moves.length === 0 ? (
                  <span style={{ color: INK_DIM }}>White to start</span>
                ) : (
                  <MoveText text={c ? movesText.split(" ").slice(-6).join(" ") : movesText} />
                )}
                {!c && message && (
                  <p role="status" style={{ margin: "8px 0 0", paddingTop: 8, borderTop: "1px solid rgba(var(--th-ink-rgb, 244,239,224), 0.12)", color: hint ? INK : "var(--th-gold-soft, #ffe3a1)" }}>
                    {message}
                  </p>
                )}
              </InfoCard>
              {online ? (
                <ButtonRow compact={c}>
                  <TableButton
                    onClick={() => {
                      together.net.offer("draw");
                      setNote("Draw offered: waiting for an answer.");
                    }}
                    disabled={!!game.ending || game.moves.length < 2 || together.outgoing === "draw"}
                    label={c ? "Offer a draw" : undefined}
                  >
                    {together.outgoing === "draw" ? "Draw offered" : c ? "Draw" : "Offer a draw"}
                  </TableButton>
                  <TableButton onClick={() => setConfirm("resign")} disabled={!!game.ending}>
                    Resign
                  </TableButton>
                </ButtonRow>
              ) : (
                <ButtonRow compact={c}>
                  <TableButton onClick={undo} disabled={game.moves.length === 0 || (!pass && game.moves.length === 1 && match.you === "b")}>
                    Undo
                  </TableButton>
                  <TableButton onClick={offerDraw} disabled={!!game.ending || game.moves.length < 2} label={c ? "Offer a draw" : undefined}>
                    {c ? "Draw" : "Offer a draw"}
                  </TableButton>
                  <TableButton onClick={() => setConfirm("resign")} disabled={!!game.ending}>
                    Resign
                  </TableButton>
                  <TableButton onClick={showPlan} disabled={!yourTurn || thinking} gold>
                    Coach
                  </TableButton>
                </ButtonRow>
              )}
              <TableLinks
                links={[
                  online ? { label: "Leave table", onClick: leaveTable } : { label: "New game", onClick: () => setView("setup") },
                  { label: "Board", onClick: () => setBoardOptions(true) },
                  { label: "Game Hall", onClick: onExit },
                ]}
              />
            </>
          );
          const topRow = (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                flex: "none",
              }}
            >
              {corner}
              <div style={{ flex: 1, minWidth: 0 }}>{seat(top)}</div>
            </div>
          );
          return L.mode === "portrait" ? (
            <div
              style={{
                width: L.board,
                maxHeight: "100%",
                display: "flex",
                flexDirection: "column",
                gap: 12,
                minHeight: 0,
              }}
            >
              {L.tight ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "none" }}>
                  <div style={{ flex: "1 1 0", minWidth: 0 }}>{topRow}</div>
                  <div style={{ flex: "1 1 0", minWidth: 0 }}>{seat(bottom)}</div>
                </div>
              ) : (
                topRow
              )}
              {board}
              {!L.tight && <div style={{ flex: "none" }}>{seat(bottom)}</div>}
              {panel}
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                gap: 16,
                height: L.board,
                maxWidth: "100%",
                flexDirection: L.boardRight ? "row-reverse" : "row",
              }}
            >
              {board}
              <div
                style={{
                  width: L.panel,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  minHeight: 0,
                  overflowY: "auto",
                }}
              >
                {topRow}
                {panel}
                <div style={{ marginTop: "auto", flex: "none" }}>{seat(bottom)}</div>
              </div>
            </div>
          );
        }}
      </BoardStage>
      {confirmCard}
      {endCard}
      {online && together.incoming === "draw" && !game.ending && <DrawOfferPanel glyph="♞" from={nameOf(opponent)} onAnswer={(accept) => together.net.answer(accept)} />}
      {boardOptions && <BoardOptions game="chess" onClose={() => setBoardOptions(false)} />}
    </>
  );
}

function isCheck(game: Game): boolean {
  return /[+#]$/.test(game.moves[game.moves.length - 1]?.san ?? "");
}

/** The move list: numbers dimmed, the latest move in gold. */
function MoveText({ text }: { text: string }) {
  const parts = text.split(" ");
  return (
    <span>
      {parts.map((p, i) => (
        <span key={i} style={i === parts.length - 1 ? { color: "var(--th-gold, #ffd978)", fontWeight: 700 } : /^\d+\./.test(p) ? { color: INK_DIM } : undefined}>
          {p}
          {i < parts.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}

function ConfirmCard({
  kind,
  pass,
  turn,
  opponent,
  onCancel,
  onConfirm,
}: {
  kind: "resign" | "draw";
  pass: boolean;
  turn: Side;
  opponent?: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const mover = turn === "w" ? "White" : "Black";
  const other = turn === "w" ? "Black" : "White";
  return (
    <Panel
      label={kind === "resign" ? "Resign?" : "Accept a draw?"}
      glyph="♞"
      title={kind === "resign" ? "Resign this game?" : `${other}, accept a draw?`}
      subtitle={kind === "resign" ? (opponent ? `${opponent} wins the game.` : pass ? `${mover} resigns, and ${other} wins.` : "The bot wins, and you can start again.") : `${mover} offers a draw.`}
      onDismiss={onCancel}
      actions={
        <>
          <PanelButton variant="pass" onClick={onCancel}>
            {kind === "resign" ? "Keep playing" : "Decline"}
          </PanelButton>
          <PanelButton onClick={onConfirm}>{kind === "resign" ? "Resign" : "Accept the draw"}</PanelButton>
        </>
      }
    />
  );
}

function EndCard({
  match,
  nameOf,
  online,
  rematchLabel: rematchText,
  onRematch,
  onUndo,
  onSetup,
  onHall,
}: {
  match: Match;
  nameOf: (s: Side) => string;
  online?: boolean;
  rematchLabel?: string | undefined;
  onRematch: () => void;
  onUndo: () => void;
  onSetup: () => void;
  onHall: () => void;
}) {
  const end = match.game.ending!;
  const [copied, setCopied] = useState(false);
  const winner: Side | null = end.result === "1-0" ? "w" : end.result === "0-1" ? "b" : null;
  const title = winner
    ? match.you === null
      ? `${winner === "w" ? "White" : "Black"} wins`
      : winner === match.you
        ? "You win!"
        : online
          ? `${nameOf(winner)} wins`
          : `The ${nameOf(winner)} wins`
    : "A draw";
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
    <Panel
      label="Game over"
      glyph="♞"
      title={title}
      subtitle={`${end.result} · ${how[end.reason]} · ${Math.ceil(match.game.moves.length / 2)} moves`}
      actions={
        <>
          <PanelButton
            variant="pass"
            onClick={() => {
              const pgn = toPgn(match.game, {
                white: nameOf("w"),
                black: nameOf("b"),
              });
              void navigator.clipboard?.writeText(pgn).then(
                () => setCopied(true),
                () => setCopied(false),
              );
            }}
          >
            {copied ? "PGN copied" : "Copy PGN"}
          </PanelButton>
          <PanelButton onClick={onRematch}>{rematchText ?? (match.you ? "Rematch" : "Play again")}</PanelButton>
        </>
      }
    >
      <PanelLinks>
        {!online && match.you !== null && (end.reason === "checkmate" || end.reason === "stalemate" || end.reason === "repetition") && <PanelLink onClick={onUndo}>Take back and play on</PanelLink>}
        <PanelLink onClick={onSetup}>{online ? "Leave the table" : "New game"}</PanelLink>
        <PanelLink onClick={onHall}>Game Hall</PanelLink>
      </PanelLinks>
    </Panel>
  );
}

const CLOCK_TAGLINES: Record<ClockChoice, string> = {
  none: "Every rule, no clock",
  "5+0": "Blitz · five minutes each",
  "10+5": "Rapid · ten minutes, five seconds a move",
  "15+10": "Rapid · fifteen minutes, ten seconds a move",
};

const LEVEL_HINTS: Record<ChessLevel, string> = {
  1: "Plays fast and misses tactics: good for learning",
  2: "Looks a few moves ahead and takes what you leave",
  3: "Thinks deepest and punishes mistakes",
};

function ChessSetupScreen({
  setup,
  onSetup,
  onStart,
  onHall,
  onResume,
}: {
  setup: ChessSetup;
  onSetup: (s: ChessSetup) => void;
  onStart: () => void;
  onHall: () => void;
  onResume: (() => void) | null;
}) {
  const set = (patch: Partial<ChessSetup>) => onSetup({ ...setup, ...patch });
  const [rules, setRules] = useState(false);
  const [boardOptions, setBoardOptions] = useState(false);
  return (
    <>
      <GameMenu
        label="Chess"
        glyph="♞"
        title="Chess"
        tagline={CLOCK_TAGLINES[setup.clock]}
        primary={
          <MenuChoice<ClockChoice>
            label="Clock"
            showLabel={false}
            value={setup.clock}
            onChange={(clock) => set({ clock })}
            options={CLOCK_CHOICES.map((c) => ({
              value: c.id,
              label: c.label,
            }))}
          />
        }
        startLabel="Start Game"
        onStart={onStart}
        onResume={onResume}
        onHall={onHall}
        links={[
          { label: "How it plays", onClick: () => setRules(true) },
          { label: "Board", onClick: () => setBoardOptions(true) },
        ]}
      >
        <MenuChoice<ChessSetup["opponent"]>
          label="Opponent"
          showLabel={false}
          value={setup.opponent}
          onChange={(opponent) => set({ opponent })}
          options={[
            { value: "bot", label: "Local Play", hint: "You against the bot" },
            {
              value: "person",
              label: "Pass & Play",
              hint: "Two people, one board",
            },
            { value: "together", label: "Play Together", hint: "Two devices: online or on this Wi-Fi" },
          ]}
        />
        {setup.opponent === "together" ? (
          <p style={{ margin: "10px 4px 0", fontSize: 14, lineHeight: 1.45, color: INK_DIM, textAlign: "center" }}>Host a table or join one. The host picks the sides and the clock.</p>
        ) : setup.opponent === "bot" ? (
          <>
            <MenuChoice<ChessLevel>
              label="AI difficulty"
              value={setup.level}
              onChange={(level) => set({ level })}
              options={([1, 2, 3] as const).map((l) => ({
                value: l,
                label: LEVEL_NAMES[l],
                hint: LEVEL_HINTS[l],
              }))}
              showHint
            />
            <MenuChoice<ChessSetup["colour"]>
              label="You play"
              value={setup.colour}
              onChange={(colour) => set({ colour })}
              options={[
                { value: "w", label: "White" },
                { value: "b", label: "Black" },
                { value: "random", label: "Either" },
              ]}
            />
          </>
        ) : (
          <div style={{ marginTop: 10 }}>
            <MenuToggle label="Turn the board for each player" checked={setup.flip} onChange={(flip) => set({ flip })} />
          </div>
        )}
      </GameMenu>
      {boardOptions && <BoardOptions game="chess" onClose={() => setBoardOptions(false)} />}
      {rules && (
        <Panel label="How chess plays" glyph="♞" title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
          <RuleList
            items={[
              "Tap a piece to see where it can go (dots), then tap a square, or drag it there.",
              "Every rule is in: castling, en passant, promotion, check, mate and stalemate, the fifty-move rule and threefold repetition.",
              "With a clock, yours runs while you think; the increment is added after each move.",
              "Undo takes back your move and the bot's answer. The coach shows the bot's best move and why.",
            ]}
          />
        </Panel>
      )}
    </>
  );
}

export { kindOf };
