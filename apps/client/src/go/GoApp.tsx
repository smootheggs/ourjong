import { useEffect, useMemo, useRef, useState } from "react";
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
import { Coin } from "../ui/kit";
import { CREAM, INK, INK_DIM, SERIF } from "../ui/theme";
import { BoardStage } from "../ui/BoardStage";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { BoardOptions } from "../ui/BoardOptions";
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
  const [boardOptions, setBoardOptions] = useState(false);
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

  const bottom: Stone = pass ? BLACK : match.you!;
  const top: Stone = bottom === BLACK ? WHITE : BLACK;
  const seat = (c: Stone) => {
    const who = nameOf(c);
    const name = who === stoneName(c) ? who : `${who} · ${stoneName(c)}`;
    const toMove = !game.ending && !counting && pos.turn === c;
    const sub = [match.you !== null && match.you !== c ? LEVEL_NAMES[match.level] : null, `${pos.captures[c]} captured`, toMove ? (thinking ? "thinking…" : "to play") : null]
      .filter(Boolean)
      .join(" · ");
    return <SeatBar icon={<StoneIcon colour={c} />} name={name} sub={sub} active={toMove} />;
  };
  const message = hint ? (
    <>
      <strong style={{ color: "var(--th-gold-soft, #ffe3a1)" }}>Coach.</strong> {hint.reason}.
    </>
  ) : (
    note
  );
  const facts = `${game.size}×${game.size} · komi ${game.komi} · move ${game.moves.length + 1}`;
  const links = (
    <TableLinks
      links={[
        { label: "New game", onClick: () => setView("setup") },
        { label: "Board", onClick: () => setBoardOptions(true) },
        { label: "Game Hall", onClick: onExit },
      ]}
    />
  );

  const playPanel = (c: boolean) => (
    <>
      <InfoCard label="Game" showLabel={false} live compact={c} style={c ? undefined : { flex: "1 1 auto", minHeight: 76 }}>
        {c ? (
          message ? (
            <span role="status" style={{ color: hint ? INK : "var(--th-gold-soft, #ffe3a1)" }}>
              {message}
            </span>
          ) : (
            <h2 style={{ display: "inline", margin: 0, fontSize: 15, fontWeight: 700, color: CREAM }}>
              {status} <span style={{ fontWeight: 400, color: INK_DIM }}>· {facts}</span>
            </h2>
          )
        ) : (
          <>
            <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 22, fontWeight: 700, color: CREAM }}>{status}</h2>
            <p style={{ margin: "2px 0 0", fontSize: 13, color: INK_DIM }}>{facts}</p>
            {message && (
              <p role="status" style={{ margin: "8px 0 0", paddingTop: 8, borderTop: "1px solid rgba(var(--th-ink-rgb, 244,239,224), 0.12)", color: hint ? INK : "var(--th-gold-soft, #ffe3a1)" }}>
                {message}
              </p>
            )}
          </>
        )}
      </InfoCard>
      <ButtonRow compact={c}>
        <TableButton onClick={() => apply(PASS, "you")} disabled={!yourTurn}>
          Pass
        </TableButton>
        <TableButton onClick={undo} disabled={game.moves.length === 0 || (!pass && game.moves.length === 1 && match.you === WHITE)}>
          Undo
        </TableButton>
        <TableButton onClick={() => setConfirmResign(true)} disabled={!!game.ending}>
          Resign
        </TableButton>
        <TableButton onClick={showPlan} disabled={!yourTurn} gold>
          Coach
        </TableButton>
      </ButtonRow>
      {links}
    </>
  );

  const countPanel = score && (
    <>
      <InfoCard label="Counting" showLabel={false} style={{ flex: "1 1 auto", minHeight: 0 }}>
        <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 22, fontWeight: 700, color: CREAM }}>Counting · 終局</h2>
        <p style={{ margin: "2px 0 10px", fontSize: 13, color: INK_DIM }}>
          {game.size}×{game.size} · area scoring · komi {game.komi}
        </p>
        <CountRow
          colour={BLACK}
          name={pass ? "Black" : `${nameOf(BLACK)} · Black${match.you !== BLACK ? ` · ${LEVEL_NAMES[match.level]}` : ""}`}
          detail={`${score.blackStones} stones + ${score.blackTerritory} points`}
          total={score.black}
          lead={score.winner === BLACK}
        />
        <CountRow
          colour={WHITE}
          name={pass ? "White" : `${nameOf(WHITE)} · White${match.you !== WHITE ? ` · ${LEVEL_NAMES[match.level]}` : ""}`}
          detail={`${score.whiteStones} stones + ${score.whiteTerritory} points + ${game.komi} komi`}
          total={score.white}
          lead={score.winner === WHITE}
        />
        <p style={{ margin: "10px 0 0", fontSize: 20, fontWeight: 700, color: "var(--th-gold-soft, #ffe3a1)" }}>{score.winner === null ? "A tie (jigo)" : `${stoneName(score.winner)} by ${score.margin}`}</p>
        <p style={{ margin: "4px 0 0", fontSize: 14, color: INK_DIM, lineHeight: 1.45 }}>
          Stones marked × are dead: the count takes them off. Tap any group to mark it dead or alive before you agree.
        </p>
      </InfoCard>
      <ButtonRow>
        <TableButton onClick={() => setMatch((mt) => (mt ? { ...mt, game: resumePlay(mt.game) } : mt))}>Resume play</TableButton>
        <TableButton onClick={() => setMatch((mt) => (mt ? { ...mt, game: agreeCount(mt.game, dead) } : mt))} gold>
          Agree to the count
        </TableButton>
      </ButtonRow>
    </>
  );

  return (
    <>
      <BoardStage label="Go" options={{ reserve: (w) => (w < 560 ? 430 : 360), compactReserve: 300, sideMin: 300, sideMax: 440, gap: 16, minBoard: 220 }}>
        {(L) => {
          const board = (
            <div style={{ width: L.board, height: L.board, flex: "none" }}>
              <GoBoard pos={pos} canPlay={yourTurn || counting} lastMove={lastMove} hint={hint?.point ?? null} owner={score?.owner ?? null} dead={counting ? dead : undefined} onPoint={onPoint} />
            </div>
          );
          const topRow = (
            <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}>
              <Coin glyph="碁" size={52} onClick={() => setView("setup")} label="Go menu" />
              <div style={{ flex: 1, minWidth: 0 }}>{seat(top)}</div>
            </div>
          );
          const panel = counting && countPanel ? countPanel : playPanel(L.compact);
          return L.mode === "portrait" ? (
            <div style={{ width: L.board, maxHeight: "100%", display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
              {topRow}
              {board}
              {!counting && <div style={{ flex: "none" }}>{seat(bottom)}</div>}
              {panel}
            </div>
          ) : (
            <div style={{ display: "flex", gap: 16, height: L.board, maxWidth: "100%", flexDirection: L.boardRight ? "row-reverse" : "row" }}>
              {board}
              <div style={{ width: L.panel, display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
                {topRow}
                {panel}
                {!counting && <div style={{ marginTop: "auto", flex: "none" }}>{seat(bottom)}</div>}
              </div>
            </div>
          );
        }}
      </BoardStage>

      {boardOptions && <BoardOptions game="go" onClose={() => setBoardOptions(false)} />}
      {confirmResign && !game.ending && (
        <Panel
          label="Resign?"
          glyph="碁"
          title="Resign this game?"
          subtitle={pass ? `${stoneName(pos.turn)} resigns, and ${stoneName(pos.turn === BLACK ? WHITE : BLACK)} wins.` : "The bot wins, and you can start again."}
          onDismiss={() => setConfirmResign(false)}
          actions={
            <>
              <PanelButton variant="pass" onClick={() => setConfirmResign(false)}>
                Keep playing
              </PanelButton>
              <PanelButton
                onClick={() => {
                  setMatch((mt) => (mt ? { ...mt, game: resign(mt.game, pass ? currentPosition(mt.game).turn : mt.you!) } : mt));
                  setConfirmResign(false);
                }}
              >
                Resign
              </PanelButton>
            </>
          }
        />
      )}

      {game.ending && (
        <EndCard
          match={match}
          nameOf={nameOf}
          onRematch={() => start({ ...setup, colour: match.you === BLACK ? "w" : match.you === WHITE ? "b" : setup.colour })}
          onSetup={() => setView("setup")}
          onHall={onExit}
        />
      )}
    </>
  );
}

function CountRow({ colour, name, detail, total, lead }: { colour: Stone; name: string; detail: string; total: number; lead: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", borderBottom: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }}>
      <StoneIcon colour={colour} />
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize: 16, fontWeight: 600 }}>{name}</span>
        <span style={{ fontSize: 13, color: INK_DIM }}>{detail}</span>
      </span>
      <span style={{ fontSize: 26, fontWeight: 700, color: lead ? "var(--th-gold, #ffd978)" : INK, fontVariantNumeric: "tabular-nums" }}>{total}</span>
    </div>
  );
}

function EndCard({ match, nameOf, onRematch, onSetup, onHall }: { match: Match; nameOf: (c: Stone) => string; onRematch: () => void; onSetup: () => void; onHall: () => void }) {
  const end = match.game.ending!;
  const [copied, setCopied] = useState(false);
  const title = end.winner === null ? "A tie (jigo)" : match.you === null ? `${stoneName(end.winner)} wins` : end.winner === match.you ? "You win!" : "The bot wins";
  const how = end.reason !== "count" ? (end.reason === "resignation" ? "by resignation" : "on time") : end.winner === null ? "on the count" : `by ${end.score.margin} on the count`;
  return (
    <Panel
      label="Game over"
      glyph="碁"
      title={title}
      subtitle={`${resultText(end)} · ${how} · ${match.game.moves.length} moves`}
      actions={
        <>
          <PanelButton
            variant="pass"
            onClick={() => {
              const sgf = toSgf(match.game, { black: nameOf(BLACK), white: nameOf(WHITE) });
              void navigator.clipboard?.writeText(sgf).then(
                () => setCopied(true),
                () => setCopied(false),
              );
            }}
          >
            {copied ? "SGF copied" : "Copy SGF"}
          </PanelButton>
          <PanelButton onClick={onRematch}>{match.you ? "Rematch" : "Play again"}</PanelButton>
        </>
      }
    >
      <PanelLinks>
        <PanelLink onClick={onSetup}>New game</PanelLink>
        <PanelLink onClick={onHall}>Game Hall</PanelLink>
      </PanelLinks>
    </Panel>
  );
}

const SIZE_TAGLINES: Record<BoardSize, string> = {
  9: "9×9 · a quick game",
  13: "13×13 · the middle board",
  19: "19×19 · the full board",
};

const LEVEL_HINTS: Record<GoLevel, string> = {
  1: "Plays quickly and leaves groups weak: good for learning",
  2: "Reads the fights and counts the board",
  3: "Thinks longest: strongest on 9×9",
};

function GoSetupScreen({ setup, onSetup, onStart, onHall, onResume }: { setup: GoSetup; onSetup: (s: GoSetup) => void; onStart: () => void; onHall: () => void; onResume: (() => void) | null }) {
  const set = (patch: Partial<GoSetup>) => onSetup({ ...setup, ...patch });
  const [rules, setRules] = useState(false);
  const [boardOptions, setBoardOptions] = useState(false);
  return (
    <>
      <GameMenu
        label="Go"
        glyph="碁"
        title="Go"
        tagline={`${SIZE_TAGLINES[setup.size]} · komi ${DEFAULT_KOMI}`}
        primary={
          <MenuChoice<BoardSize>
            label="Board"
            showLabel={false}
            value={setup.size}
            onChange={(size) => set({ size })}
            options={[
              { value: 9, label: "9×9" },
              { value: 13, label: "13×13" },
              { value: 19, label: "19×19" },
            ]}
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
        <MenuChoice<GoSetup["opponent"]>
          label="Opponent"
          showLabel={false}
          value={setup.opponent}
          onChange={(opponent) => set({ opponent })}
          options={[
            { value: "bot", label: "Local Play", hint: "You against the bot" },
            { value: "person", label: "Pass & Play", hint: "Two people, one board" },
          ]}
        />
        {setup.opponent === "bot" && (
          <>
            <MenuChoice<GoLevel>
              label="AI difficulty"
              value={setup.level}
              onChange={(level) => set({ level })}
              options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVEL_NAMES[l], hint: LEVEL_HINTS[l] }))}
              showHint
            />
            <MenuChoice<GoSetup["colour"]>
              label="You play"
              value={setup.colour}
              onChange={(colour) => set({ colour })}
              showHint
              options={[
                { value: "b", label: "Black", hint: "Black plays first" },
                { value: "w", label: "White", hint: "White gets the komi" },
                { value: "random", label: "Either" },
              ]}
            />
          </>
        )}
      </GameMenu>
      {boardOptions && <BoardOptions game="go" onClose={() => setBoardOptions(false)} />}
      {rules && (
        <Panel label="How Go plays" glyph="碁" title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
          <RuleList
            items={[
              "Take turns placing a stone on an empty point; Black goes first.",
              "A group with no empty point beside it is captured and taken off.",
              "Ko: you can't retake a single stone straight back. Play elsewhere first.",
              "Two passes in a row end the game. Mark the dead stones, then count: your stones plus the points you surround. White adds the komi.",
              "Undo takes back your move and the bot's answer. The coach shows a good move and why.",
            ]}
          />
        </Panel>
      )}
    </>
  );
}
