import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { getSettings } from "../../settings";
import { chime, haptic } from "../../feedback";
import { clack } from "../../sfx";
import { Coin } from "../kit";
import { GOLD_GRADIENT, INK, INK_DIM, SANS } from "../theme";
import { BoardStage } from "../BoardStage";
import { GameMenu, MenuChoice, MenuToggle } from "../GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../TableParts";
import { CLOCK_CHOICES, formatClock, newClock, press, remaining, resume, stop } from "../../chess/clock";
import type { ChessClock, ClockChoice } from "../../chess/clock";
import type { DuelAdapter } from "@ourjong/duels";
import { DuelLobby } from "../../components/DuelLobby";
import { lanHost } from "../../network/lanHost";
import { DrawOfferPanel, RECONNECTING, rematchLabel, useTogether } from "./together";

/**
 * The table for a two-player board game with a bot — xiangqi and shogi (chess has its own, older
 * copy of the same design): the opponent's bar and clock above the board, yours below, the moves
 * so far, and Undo, Offer a draw, Resign and the coach. Against a bot or Pass & Play, with or
 * without a clock. The game lives in memory, like the other tables.
 *
 * Everything that is the game's own comes in through `DuelRules`; the board is drawn by the game.
 */
export type DuelSide = "w" | "b";
export type DuelLevel = 1 | 2 | 3;

export interface DuelEnding {
  readonly winner: DuelSide | null;
  readonly reason: string;
}

export interface DuelRules<G, P, M> {
  readonly newGame: () => G;
  readonly current: (game: G) => P;
  readonly turn: (pos: P) => DuelSide;
  readonly play: (game: G, move: M) => G;
  readonly takeBack: (game: G, plies: number) => G;
  readonly ending: (game: G) => DuelEnding | null;
  readonly resign: (game: G, side: DuelSide) => G;
  readonly agreeDraw: (game: G) => G;
  readonly timeOut: (game: G, side: DuelSide) => G;
  readonly plies: (game: G) => number;
  readonly lastMove: (game: G) => M | null;
  /** Was the last move a check? */
  readonly check: (game: G) => boolean;
  /** "1. C2=5 H8+7 …" */
  readonly moveList: (game: G) => string;
  readonly fen: (pos: P) => string;
  readonly fromText: (pos: P, text: string) => M | null;
  /** A move as the text sent over the network (the same notation fromText reads). */
  readonly toText: (move: M) => string;
  /** What "Copy moves" puts on the clipboard. */
  readonly record: (game: G, names: Record<DuelSide, string>) => string;
  /** Captured, said, mate and so on: why the game ended, as words after "by" or "with". */
  readonly endReasons: Record<string, string>;
  /** Whether a takeback makes sense after this ending (a mistake you'd like back). */
  readonly undoable: (reason: string) => boolean;
}

export interface BoardProps<P, M> {
  readonly pos: P;
  /** The second side at the bottom. */
  readonly flipped: boolean;
  readonly canMove: boolean;
  readonly lastMove: M | null;
  readonly hint: M | null;
  readonly onMove: (move: M) => void;
  /** The box the board may fill; it keeps its own proportions inside it. */
  readonly width: number;
  readonly height: number;
}

export type BotAsk = { kind: "move"; fen: string; level: DuelLevel; seed: string } | { kind: "coach"; fen: string } | { kind: "draw"; fen: string; side: DuelSide };
export type BotAnswer = { move?: string | null; reason?: string; accept?: boolean };

export interface DuelAppProps<G, P, M> {
  readonly active: boolean;
  readonly onExit: () => void;
  readonly onResumable?: (resumable: boolean) => void;
  /** The screen's name and the menu's coin. */
  readonly title: string;
  readonly glyph: string;
  readonly rules: DuelRules<G, P, M>;
  /** Each side's name: Red and Black, Sente and Gote. */
  readonly sideNames: Record<DuelSide, string>;
  /** Who moves first. */
  readonly first: DuelSide;
  readonly askBot: (ask: BotAsk) => Promise<BotAnswer>;
  readonly Board: (props: BoardProps<P, M>) => ReactNode;
  readonly seatIcon: (side: DuelSide) => ReactNode;
  readonly howItPlays: readonly string[];
  /** The board's width over its height, roughly (it fits itself inside the box it gets). */
  readonly aspect: number | { readonly portrait: number; readonly landscape: number };
  /** The board options card, if the game has one. */
  readonly BoardOptions?: (props: { onClose: () => void }) => ReactNode;
  /** The game's rules for Play Together (@ourjong/duels); its state type is the table's own. */
  readonly duel: DuelAdapter<G>;
}

const LEVEL_NAMES: Record<DuelLevel, string> = { 1: "Novice", 2: "Intermediate", 3: "Expert" };
const LEVEL_HINTS: Record<DuelLevel, string> = {
  1: "Plays fast and misses tactics: good for learning",
  2: "Looks a few moves ahead and takes what you leave",
  3: "Thinks deepest and punishes mistakes",
};
const CLOCK_TAGLINES: Record<ClockChoice, string> = {
  none: "Every rule, no clock",
  "5+0": "Blitz · five minutes each",
  "10+5": "Rapid · ten minutes, five seconds a move",
  "15+10": "Rapid · fifteen minutes, ten seconds a move",
};

interface Setup {
  readonly opponent: "bot" | "person" | "together";
  readonly level: DuelLevel;
  readonly colour: DuelSide | "random";
  readonly clock: ClockChoice;
  readonly flip: boolean;
}

interface Match<G> {
  readonly game: G;
  readonly you: DuelSide | null;
  readonly level: DuelLevel;
  readonly clock: ChessClock | null;
  readonly flip: boolean;
}

export function DuelApp<G, P, M>(props: DuelAppProps<G, P, M>) {
  const { active, onExit, onResumable, title, glyph, rules, sideNames, first, askBot, Board, seatIcon } = props;
  const second: DuelSide = first === "w" ? "b" : "w";
  const [setup, setSetup] = useState<Setup>(() => ({ opponent: "bot", level: getSettings().botLevel as DuelLevel, colour: first, clock: "none", flip: false }));
  const [localMatch, setMatch] = useState<Match<G> | null>(null);
  const [view, setView] = useState<"setup" | "board" | "together">("setup");
  const together = useTogether(props.duel);
  const online = together.live;
  // Over the network the game is the room's: the moves the host accepted, replayed here.
  const onlineGame = together.net.game;
  const onlineSide = together.net.mySide;
  const onlineMatch = useMemo<Match<G> | null>(() => (onlineGame !== null ? { game: onlineGame as G, you: onlineSide, level: 2, clock: null, flip: false } : null), [onlineGame, onlineSide]);
  const match: Match<G> | null = online ? onlineMatch : localMatch;

  /** The game as it is now, for answers that arrive late (a coach tip, a reply to a draw offer):
   *  one asked about a game that has moved on since (a move, an undo, a new game) is dropped. */
  const liveGame = useRef<unknown>(null);
  liveGame.current = match?.game ?? null;
  // Opened from a host's code: straight to the table. The host starts (or a rematch deals): the board.
  useEffect(() => {
    if (together.invite || together.resumed) setView("together");
  }, [together.invite, together.resumed]);
  useEffect(() => {
    if (online && view === "together") setView("board");
  }, [online, view]);
  const [thinking, setThinking] = useState(false);
  const [hint, setHint] = useState<{ move: M; reason: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [confirm, setConfirm] = useState<"resign" | "draw" | null>(null);
  const [boardOptions, setBoardOptions] = useState(false);
  const ask = useRef(0);

  const game = match?.game ?? null;
  const ending = game ? rules.ending(game) : null;
  useEffect(() => onResumable?.(match !== null && ending === null), [match, ending, onResumable]);

  const pos = game ? rules.current(game) : null;
  const turn = pos ? rules.turn(pos) : first;
  const botSide: DuelSide | null = match && match.you ? (match.you === "w" ? "b" : "w") : null;
  const botToMove = !online && !!(match && pos && botSide === turn && !ending);

  const start = (s: Setup = setup) => {
    if (s.opponent === "together") {
      setView("together");
      return;
    }
    const you: DuelSide | null = s.opponent === "person" ? null : s.colour === "random" ? (Math.random() < 0.5 ? "w" : "b") : s.colour;
    const choice = CLOCK_CHOICES.find((c) => c.id === s.clock)!;
    setMatch({ game: rules.newGame(), you, level: s.level, clock: choice.minutes > 0 ? newClock(choice.minutes, choice.increment) : null, flip: s.flip });
    setHint(null);
    setNote(null);
    setConfirm(null);
    setView("board");
    ask.current++;
  };

  const apply = useCallback(
    (m: M) => {
      const capture = !!(m as { captured?: number }).captured;
      setMatch((mt) => {
        if (!mt || rules.ending(mt.game)) return mt;
        const mover = rules.turn(rules.current(mt.game));
        const next = rules.play(mt.game, m);
        let clock = mt.clock ? press(mt.clock, mover, Date.now()) : null;
        if (clock && rules.ending(next)) clock = stop(clock, Date.now());
        return { ...mt, game: next, clock };
      });
      clack(capture ? "double" : "place");
      haptic(8);
      setHint(null);
      setNote(null);
    },
    [rules],
  );

  // The bot moves when it's its turn, thinking in a worker.
  useEffect(() => {
    if (!active || view !== "board" || !match || !botToMove || !pos) return;
    const token = ++ask.current;
    setThinking(true);
    const started = Date.now();
    void askBot({ kind: "move", fen: rules.fen(pos), level: match.level, seed: `${started}-${rules.plies(match.game)}` }).then((reply) => {
      if (token !== ask.current) return;
      const wait = Math.max(0, 450 - (Date.now() - started));
      setTimeout(() => {
        if (token !== ask.current) return;
        setThinking(false);
        const m = reply.move ? rules.fromText(pos, reply.move) : null;
        if (m) apply(m);
      }, wait);
    });
    return () => {
      ask.current++;
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, match?.game, botToMove]);

  const running = online ? together.running !== null && !ending : !!(match?.clock?.running && !ending);
  useEffect(() => {
    if (!running || !active) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running, active]);
  useEffect(() => {
    if (!match?.clock || !match.clock.running || rules.ending(match.game)) return;
    const side = match.clock.running;
    if (remaining(match.clock, side, now) <= 0) {
      setMatch((mt) => (mt ? { ...mt, game: rules.timeOut(mt.game, side), clock: mt.clock ? stop(mt.clock, Date.now()) : null } : mt));
      chime();
    }
  }, [now, match, rules]);
  useEffect(() => {
    setMatch((mt) =>
      mt && mt.clock && mt.clock.running === null && rules.plies(mt.game) > 0 && !rules.ending(mt.game) ? { ...mt, clock: resume(mt.clock, rules.turn(rules.current(mt.game)), Date.now()) } : mt,
    );
  }, [game, active, rules]);
  useEffect(() => {
    if (!active) setMatch((mt) => (mt?.clock?.running ? { ...mt, clock: stop(mt.clock, Date.now()) } : mt));
  }, [active]);
  useEffect(() => {
    if (ending) chime();
  }, [ending]);

  if (!active) return null;

  const BoardOptions = props.BoardOptions;
  const leaveTable = () => {
    if (together.target?.kind === "lan-host") lanHost.stop();
    together.leave();
    setView("setup");
  };
  if (view === "together" && !online) {
    return (
      <DuelLobby
        adapter={props.duel as DuelAdapter<unknown>}
        net={together.net as never}
        target={together.target}
        onTarget={together.setTarget}
        title={title}
        glyph={glyph}
        invite={together.invite}
        serverUrl={together.serverUrl}
        onBack={() => setView("setup")}
      />
    );
  }
  if (view !== "board" || !match || !game || !pos) {
    return (
      <>
        <SetupScreen
          title={title}
          glyph={glyph}
          sideNames={sideNames}
          first={first}
          setup={setup}
          onSetup={setSetup}
          onStart={() => start()}
          onHall={onExit}
          onResume={match && !ending ? () => setView("board") : null}
          canTogether
          howItPlays={props.howItPlays}
          onBoard={BoardOptions ? () => setBoardOptions(true) : null}
        />
        {boardOptions && BoardOptions && <BoardOptions onClose={() => setBoardOptions(false)} />}
      </>
    );
  }

  const pass = match.you === null;
  const bottom: DuelSide = pass ? (match.flip ? turn : first) : match.you!;
  const top: DuelSide = bottom === "w" ? "b" : "w";
  const nameOf = (side: DuelSide) => (online ? together.nameOf(side) : pass ? sideNames[side] : side === match.you ? "You" : `${LEVEL_NAMES[match.level]} bot`);
  const plies = rules.plies(game);
  const yourTurn = !ending && (pass || turn === match.you);
  const status = (side: DuelSide) => {
    if (ending || turn !== side) return sideNames[side];
    const parts = [sideNames[side], thinking && side === botSide ? "thinking…" : "to move"];
    if (rules.check(game)) parts.push("check!");
    return parts.join(" · ");
  };

  const undo = () => {
    ask.current++;
    setThinking(false);
    setHint(null);
    setMatch((mt) => {
      if (!mt) return mt;
      const t0 = rules.turn(rules.current(mt.game));
      const n = mt.you === null ? 1 : t0 === mt.you ? 2 : 1;
      const g = rules.takeBack(mt.game, n);
      const t = Date.now();
      const clock = mt.clock ? (rules.plies(g) > 0 ? resume(stop(mt.clock, t), rules.turn(rules.current(g)), t) : stop(mt.clock, t)) : null;
      return { ...mt, game: g, clock };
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
    void askBot({ kind: "draw", fen: rules.fen(pos), side: botSide! }).then((r) => {
      if (liveGame.current !== asked) return;
      if (r.accept) setMatch((mt) => (mt && mt.game === asked ? { ...mt, game: rules.agreeDraw(mt.game), clock: mt.clock ? stop(mt.clock, Date.now()) : null } : mt));
      else setNote("The bot declines: it likes its position.");
    });
  };

  /** Over the network: the move goes to the host (and shows here at once). */
  const sendMove = (m: M) => {
    together.net.act(rules.toText(m));
    clack((m as { captured?: number }).captured ? "double" : "place");
    haptic(8);
    setNote(null);
  };

  const offerOnline = () => {
    together.net.offer("draw");
    setNote("Draw offered: waiting for an answer.");
  };

  const showPlan = () => {
    setNote("The coach is looking…");
    const asked = match?.game;
    void askBot({ kind: "coach", fen: rules.fen(pos) }).then((r) => {
      if (liveGame.current !== asked) return;
      const m = r.move ? rules.fromText(pos, r.move) : null;
      setNote(null);
      if (m) setHint({ move: m, reason: r.reason ?? "" });
    });
  };

  const seat = (side: DuelSide) => {
    const clock = online ? together.clockOf(side, now) : match.clock ? remaining(match.clock, side, now) : null;
    const live = online ? together.running === side && !ending : match.clock?.running === side;
    return (
      <SeatBar
        icon={seatIcon(side)}
        name={nameOf(side)}
        sub={status(side)}
        active={!ending && turn === side}
        label={`${nameOf(side)}, ${sideNames[side]}`}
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

  const names = { w: nameOf("w"), b: nameOf("b") };

  return (
    <>
      <BoardStage
        label={title}
        options={{ reserve: (w) => (w < 560 ? 430 : 360), compactReserve: 300, tightReserve: 184, sideMin: 236, sideTight: 200, sideMax: 440, gap: 16, minBoard: 220, aspect: props.aspect }}
      >
        {(L) => {
          const board = (
            <div style={{ width: L.board, height: L.boardHeight, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", alignSelf: "center" }}>
              <Board
                pos={pos}
                flipped={bottom === second}
                canMove={yourTurn && !thinking && (!online || together.connected)}
                lastMove={rules.lastMove(game)}
                hint={hint?.move ?? null}
                onMove={online ? sendMove : apply}
                width={L.board}
                height={L.boardHeight}
              />
            </div>
          );
          const c = L.compact;
          const movesText = rules.moveList(game);
          const panel = (
            <>
              <InfoCard label="Moves" live compact={c} style={c ? undefined : { flex: "1 1 auto", minHeight: 76 }}>
                {c && message ? (
                  <span role="status" style={{ color: hint ? INK : "var(--th-gold-soft, #ffe3a1)" }}>
                    {message}
                  </span>
                ) : plies === 0 ? (
                  <span style={{ color: INK_DIM }}>{sideNames[first]} to start</span>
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
                  <TableButton onClick={offerOnline} disabled={!!ending || plies < 2 || together.outgoing === "draw"} label={c ? "Offer a draw" : undefined}>
                    {together.outgoing === "draw" ? "Draw offered" : c ? "Draw" : "Offer a draw"}
                  </TableButton>
                  <TableButton onClick={() => setConfirm("resign")} disabled={!!ending}>
                    Resign
                  </TableButton>
                </ButtonRow>
              ) : (
                <ButtonRow compact={c}>
                  <TableButton onClick={undo} disabled={plies === 0 || (!pass && plies === 1 && match.you === second)}>
                    Undo
                  </TableButton>
                  <TableButton onClick={offerDraw} disabled={!!ending || plies < 2} label={c ? "Offer a draw" : undefined}>
                    {c ? "Draw" : "Offer a draw"}
                  </TableButton>
                  <TableButton onClick={() => setConfirm("resign")} disabled={!!ending}>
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
                  ...(BoardOptions ? [{ label: "Board", onClick: () => setBoardOptions(true) }] : []),
                  { label: "Game Hall", onClick: onExit },
                ]}
              />
            </>
          );
          const topRow = (
            <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}>
              <Coin glyph={glyph} size={52} onClick={() => setView("setup")} label={`${title} menu`} />
              <div style={{ flex: 1, minWidth: 0 }}>{seat(top)}</div>
            </div>
          );
          return L.mode === "portrait" ? (
            <div style={{ width: L.panel, maxHeight: "100%", display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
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
            <div style={{ display: "flex", gap: 16, height: L.boardHeight, maxWidth: "100%", flexDirection: L.boardRight ? "row-reverse" : "row" }}>
              {board}
              <div style={{ width: L.panel, display: "flex", flexDirection: "column", gap: 12, minHeight: 0, overflowY: "auto" }}>
                {topRow}
                {panel}
                <div style={{ marginTop: "auto", flex: "none" }}>{seat(bottom)}</div>
              </div>
            </div>
          );
        }}
      </BoardStage>
      {confirm && !ending && (
        <ConfirmCard
          glyph={glyph}
          kind={confirm}
          pass={pass}
          opponent={online && match.you ? nameOf(match.you === "w" ? "b" : "w") : undefined}
          mover={sideNames[turn]}
          other={sideNames[turn === "w" ? "b" : "w"]}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (online) {
              if (confirm === "resign") together.net.resign();
              setConfirm(null);
              return;
            }
            const side = pass ? turn : match.you!;
            const kind = confirm;
            setMatch((mt) => (mt ? { ...mt, game: kind === "resign" ? rules.resign(mt.game, side) : rules.agreeDraw(mt.game), clock: mt.clock ? stop(mt.clock, Date.now()) : null } : mt));
            setConfirm(null);
          }}
        />
      )}
      {ending && (
        <EndCard
          glyph={glyph}
          ending={ending}
          how={rules.endReasons[ending.reason] ?? ending.reason}
          moves={Math.ceil(plies / 2)}
          you={match.you}
          sideNames={sideNames}
          nameOf={nameOf}
          canUndo={!online && match.you !== null && rules.undoable(ending.reason)}
          record={() => rules.record(game, names)}
          online={online}
          rematchLabel={online ? rematchLabel(together as never) : undefined}
          onRematch={() =>
            online
              ? together.incoming === "rematch"
                ? together.net.answer(true)
                : together.outgoing !== "rematch" && together.net.offer("rematch")
              : start({ ...setup, colour: match.you === "w" ? "b" : match.you === "b" ? "w" : setup.colour })
          }
          onUndo={undo}
          onSetup={online ? leaveTable : () => setView("setup")}
          onHall={onExit}
        />
      )}
      {online && together.incoming === "draw" && !ending && match.you && (
        <DrawOfferPanel glyph={glyph} from={nameOf(match.you === "w" ? "b" : "w")} onAnswer={(accept) => together.net.answer(accept)} />
      )}
      {boardOptions && BoardOptions && <BoardOptions onClose={() => setBoardOptions(false)} />}
    </>
  );
}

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
  glyph,
  kind,
  pass,
  opponent,
  mover,
  other,
  onCancel,
  onConfirm,
}: {
  glyph: string;
  kind: "resign" | "draw";
  pass: boolean;
  /** Over the network: the other player's name. */
  opponent?: string | undefined;
  mover: string;
  other: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Panel
      label={kind === "resign" ? "Resign?" : "Accept a draw?"}
      glyph={glyph}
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

function EndCard(p: {
  glyph: string;
  ending: DuelEnding;
  how: string;
  moves: number;
  you: DuelSide | null;
  sideNames: Record<DuelSide, string>;
  nameOf: (s: DuelSide) => string;
  canUndo: boolean;
  record: () => string;
  online?: boolean;
  rematchLabel?: string | undefined;
  onRematch: () => void;
  onUndo: () => void;
  onSetup: () => void;
  onHall: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const w = p.ending.winner;
  const title = w ? (p.you === null ? `${p.sideNames[w]} wins` : w === p.you ? "You win!" : p.online ? `${p.nameOf(w)} wins` : `The ${p.nameOf(w)} wins`) : "A draw";
  return (
    <Panel
      label="Game over"
      glyph={p.glyph}
      title={title}
      subtitle={`${p.how} · ${p.moves} moves`}
      actions={
        <>
          <PanelButton
            variant="pass"
            onClick={() =>
              void navigator.clipboard?.writeText(p.record()).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? "Moves copied" : "Copy moves"}
          </PanelButton>
          <PanelButton onClick={p.onRematch}>{p.rematchLabel ?? (p.you ? "Rematch" : "Play again")}</PanelButton>
        </>
      }
    >
      <PanelLinks>
        {p.canUndo && <PanelLink onClick={p.onUndo}>Take back and play on</PanelLink>}
        <PanelLink onClick={p.onSetup}>{p.online ? "Leave the table" : "New game"}</PanelLink>
        <PanelLink onClick={p.onHall}>Game Hall</PanelLink>
      </PanelLinks>
    </Panel>
  );
}

function SetupScreen(p: {
  title: string;
  glyph: string;
  sideNames: Record<DuelSide, string>;
  first: DuelSide;
  setup: Setup;
  onSetup: (s: Setup) => void;
  onStart: () => void;
  onHall: () => void;
  onResume: (() => void) | null;
  howItPlays: readonly string[];
  onBoard: (() => void) | null;
  /** Offer Play Together (two devices). */
  canTogether?: boolean;
}) {
  const { setup } = p;
  const set = (patch: Partial<Setup>) => p.onSetup({ ...setup, ...patch });
  const [rules, setRules] = useState(false);
  const second: DuelSide = p.first === "w" ? "b" : "w";
  return (
    <>
      <GameMenu
        label={p.title}
        glyph={p.glyph}
        title={p.title}
        tagline={CLOCK_TAGLINES[setup.clock]}
        primary={
          <MenuChoice<ClockChoice> label="Clock" showLabel={false} value={setup.clock} onChange={(clock) => set({ clock })} options={CLOCK_CHOICES.map((c) => ({ value: c.id, label: c.label }))} />
        }
        startLabel="Start Game"
        onStart={p.onStart}
        onResume={p.onResume}
        onHall={p.onHall}
        links={[{ label: "How it plays", onClick: () => setRules(true) }, ...(p.onBoard ? [{ label: "Board", onClick: p.onBoard }] : [])]}
      >
        <MenuChoice<Setup["opponent"]>
          label="Opponent"
          showLabel={false}
          value={setup.opponent}
          onChange={(opponent) => set({ opponent })}
          options={[
            { value: "bot", label: "Local Play", hint: "You against the bot" },
            { value: "person", label: "Pass & Play", hint: "Two people, one board" },
            ...(p.canTogether ? [{ value: "together" as const, label: "Play Together", hint: "Two devices: online or on this Wi-Fi" }] : []),
          ]}
        />
        {setup.opponent === "together" ? (
          <p style={{ margin: "10px 4px 0", fontSize: 14, lineHeight: 1.45, color: INK_DIM, textAlign: "center" }}>Host a table or join one. The host picks the sides and the clock.</p>
        ) : setup.opponent === "bot" ? (
          <>
            <MenuChoice<DuelLevel>
              label="AI difficulty"
              value={setup.level}
              onChange={(level) => set({ level })}
              options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVEL_NAMES[l], hint: LEVEL_HINTS[l] }))}
              showHint
            />
            <MenuChoice<Setup["colour"]>
              label="You play"
              value={setup.colour}
              onChange={(colour) => set({ colour })}
              options={[
                { value: p.first, label: p.sideNames[p.first] },
                { value: second, label: p.sideNames[second] },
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
      {rules && (
        <Panel label={`How ${p.title} plays`} glyph={p.glyph} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
          <RuleList items={p.howItPlays} />
        </Panel>
      )}
    </>
  );
}
