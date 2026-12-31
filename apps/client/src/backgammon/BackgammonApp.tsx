import { useEffect, useRef, useState } from "react";
import {
  applyStep,
  canDouble,
  diceList,
  drop,
  matchWinner,
  maxSteps,
  mustPass,
  newMatch,
  nextGame,
  nextSteps,
  offerDouble,
  openingRoll,
  other,
  pipCount,
  play,
  resign,
  rollDice,
  take,
} from "@ourjong/backgammon";
import type { BackgammonLevel, Match, Position, Side, Step } from "@ourjong/backgammon";
import { getSettings, updateSettings, useSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { Coin } from "../ui/kit";
import { INK, INK_DIM } from "../ui/theme";
import { BoardStage } from "../ui/BoardStage";
import { GameMenu, MenuChoice, MenuToggle } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { botClient } from "../ui/duel/botClient";
import { BOARD_ASPECT, BackgammonBoard, Checker } from "./BackgammonBoard";
import type { BgAnswer, BgAsk } from "./botWorker";
import { backgammonDuel, encodeSteps } from "@ourjong/duels";
import type { DuelAdapter } from "@ourjong/duels";
import { DuelLobby } from "../components/DuelLobby";
import { lanHost } from "../network/lanHost";
import { RECONNECTING, rematchLabel, useTogether } from "../ui/duel/together";

const askBot = botClient<BgAsk, BgAnswer>(
  () => new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
  () => import("./botWorker"),
);

const LEVEL_NAMES: Record<BackgammonLevel, string> = { 1: "Novice", 2: "Intermediate", 3: "Expert" };
const LEVEL_HINTS: Record<BackgammonLevel, string> = {
  1: "Loose play and late doubles: good for learning",
  2: "Plays the soundest move it sees",
  3: "Looks at your every reply before it moves",
};
const LENGTHS = [1, 3, 5, 7] as const;

interface Setup {
  readonly opponent: "bot" | "person" | "together";
  readonly level: BackgammonLevel;
  readonly length: (typeof LENGTHS)[number];
  readonly cube: boolean;
}

/**
 * Backgammon: you (white, at the bottom) against the bot, or two people passing the tablet. A
 * match to 1, 3, 5 or 7 points with the doubling cube (and the Crawford rule), or without it.
 *
 * Tap a checker, then where it goes; each tap plays one die. Undo takes a step back, Done ends the
 * turn once the dice are played. The bot thinks in a worker and plays its checkers one at a time.
 */
export function BackgammonApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const [setup, setSetup] = useState<Setup>(() => ({ opponent: "bot", level: getSettings().botLevel as BackgammonLevel, length: 3, cube: true }));
  const [localMatch, setMatch] = useState<Match | null>(null);
  const [view, setView] = useState<"setup" | "board" | "together">("setup");
  const together = useTogether(backgammonDuel);
  const online = together.live;
  const shared = together.net.game;
  const mySide: Side | null = together.net.mySide;
  // Over the network the match is the room's: the host's dice and the moves, replayed here.
  const match: Match | null = online ? (shared?.match ?? null) : localMatch;

  /** The game as it is now, for answers that arrive late (a coach tip, a reply to a draw offer):
   *  one asked about a game that has moved on since (a move, an undo, a new game) is dropped. */
  const liveGame = useRef<unknown>(null);
  liveGame.current = match?.game ?? null;
  const onlineEnding = online && shared ? backgammonDuel.ending(shared) : null;
  useEffect(() => {
    if (together.invite || together.resumed) setView("together");
  }, [together.invite, together.resumed]);
  useEffect(() => {
    if (online && view === "together") setView("board");
  }, [online, view]);
  const [steps, setSteps] = useState<Step[]>([]);
  /** The checkers you've moved so far this turn, for the same check on a late coach tip. */
  const liveSteps = useRef(steps);
  liveSteps.current = steps;
  const [selected, setSelected] = useState<number | null>(null);
  const [hint, setHint] = useState<{ steps: Step[]; reason: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [boardPanel, setBoardPanel] = useState(false);
  const { boardSide } = useSettings();
  /** Who plays this match: the bot's strength, or two people. */
  const [table, setTable] = useState<{ pass: boolean; level: BackgammonLevel }>({ pass: false, level: setup.level });
  const token = useRef(0);

  const game = match?.game ?? null;
  const champion = online ? (onlineEnding?.winner ?? null) : match ? matchWinner(match) : null;
  useEffect(() => onResumable?.(match !== null && champion === null), [match, champion, onResumable]);

  const pass = !online && table.pass;
  const botSide: Side | null = match && !pass && !online ? "b" : null;
  const level = table.level;
  const turn = game?.pos.turn ?? "w";
  const botTurn = !!game && botSide !== null && (game.phase === "doubled" ? other(turn) : turn) === botSide && game.phase !== "over" && game.phase !== "opening";

  const start = (s: Setup = setup) => {
    if (s.opponent === "together") {
      setView("together");
      return;
    }
    // Without the cube a match still runs to N points: each game counts 1, 2 or 3.
    setMatch(newMatch(s.length, s.cube));
    setTable({ pass: s.opponent === "person", level: s.level });
    setSteps([]);
    setSelected(null);
    setHint(null);
    setNote(null);
    setView("board");
    token.current++;
  };

  const update = (f: (m: Match) => Match) => setMatch((m) => (m ? f(m) : m));

  // The partial turn: the position after the steps taken so far.
  const partial: Position | null = game ? steps.reduce((p, s) => applyStep(p, s), game.pos) : null;
  const moving = game?.phase === "move" && !!game.dice;
  const total = moving ? maxSteps(game!.pos, diceList(game!.dice!)) : 0;
  const myMove = !online || (turn === mySide && together.connected);
  const options = moving && !botTurn && myMove ? nextSteps(game!.pos, game!.dice!, steps) : [];
  const targets = selected === null ? [] : [...new Set(options.filter((s) => s.from === selected).map((s) => s.to))];
  const movable = [...new Set(options.map((s) => s.from))];

  // The bot: doubles or rolls, answers a double, and plays its checkers one by one.
  useEffect(() => {
    if (!active || view !== "board" || !game || !botTurn || botSide === null) return;
    const t = ++token.current;
    const later = (ms: number, f: () => void) => setTimeout(() => t === token.current && f(), ms);
    if (game.phase === "roll") {
      void (async () => {
        const wants = canDouble(game) ? (await askBot({ kind: "double", pos: game.pos, level })).yes : false;
        later(450, () => {
          if (wants) {
            update((m) => ({ ...m, game: offerDouble(m.game) }));
            setNote(`The bot doubles to ${game.cube.value * 2}.`);
          } else {
            update((m) => ({ ...m, game: rollDice(m.game, Math.random) }));
            clack("soft");
          }
        });
      })();
    } else if (game.phase === "doubled") {
      void askBot({ kind: "take", pos: game.pos, level }).then((r) =>
        later(600, () => {
          update((m) => ({ ...m, game: r.yes ? take(m.game) : drop(m.game) }));
          setNote(r.yes ? "The bot takes." : "The bot drops: the game is yours.");
        }),
      );
    } else if (game.phase === "move") {
      if (mustPass(game)) {
        setNote("The bot can't move.");
        later(1100, () => update((m) => ({ ...m, game: play(m.game, []) })));
      } else {
        void askBot({ kind: "play", pos: game.pos, dice: [game.dice![0], game.dice![1]], level, seed: `${Date.now()}` }).then((r) => {
          const all = r.steps ?? [];
          all.forEach((_, k) =>
            later(380 * (k + 1), () => {
              setSteps(all.slice(0, k + 1));
              clack(all[k]!.hit ? "double" : "place");
            }),
          );
          later(380 * (all.length + 1) + 250, () => {
            setSteps([]);
            update((m) => ({ ...m, game: play(m.game, all) }));
          });
        });
      }
    }
    return () => {
      token.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, game, botTurn]);

  // Over the network: a new turn starts with no checkers moved.
  const onlineTurnKey = online && game ? `${game.log.length}|${game.phase}|${game.dice?.join("")}` : "";
  useEffect(() => {
    if (online) {
      setSteps([]);
      setSelected(null);
    }
  }, [online, onlineTurnKey]);

  // Your own forced pass (over the network the host passes for you).
  useEffect(() => {
    if (online || !active || view !== "board" || !game || botTurn || game.phase !== "move" || !mustPass(game)) return;
    setNote(`${pass ? (turn === "w" ? "White" : "Black") : "You"} can't move with ${game.dice![0]}–${game.dice![1]}.`);
    const id = setTimeout(() => update((m) => ({ ...m, game: play(m.game, []) })), 1500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, game, botTurn]);

  useEffect(() => {
    if (game?.phase === "over") chime();
  }, [game?.phase]);

  if (!active) return null;

  const leaveTable = () => {
    if (together.target?.kind === "lan-host") lanHost.stop();
    together.leave();
    setView("setup");
  };
  if (view === "together" && !online) {
    return (
      <DuelLobby
        adapter={backgammonDuel as DuelAdapter<unknown>}
        net={together.net as never}
        target={together.target}
        onTarget={together.setTarget}
        title="Backgammon"
        glyph="⚄"
        invite={together.invite}
        serverUrl={together.serverUrl}
        onBack={() => setView("setup")}
      />
    );
  }

  if (view !== "board" || !match || !game || !partial) {
    return (
      <>
        <GameMenu
          label="Backgammon"
          glyph="⚄"
          title="Backgammon"
          tagline={setup.length === 1 ? "One game" : `A match to ${setup.length} points`}
          primary={
            <MenuChoice<Setup["length"]>
              label="Match"
              showLabel={false}
              value={setup.length}
              onChange={(length) => setSetup({ ...setup, length })}
              options={LENGTHS.map((n) => ({ value: n, label: n === 1 ? "1 game" : `To ${n}` }))}
            />
          }
          startLabel="Start Game"
          onStart={() => start()}
          onResume={match && !champion ? () => setView("board") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Board", onClick: () => setBoardPanel(true) },
          ]}
        >
          <MenuChoice<Setup["opponent"]>
            label="Opponent"
            showLabel={false}
            value={setup.opponent}
            onChange={(opponent) => setSetup({ ...setup, opponent })}
            options={[
              { value: "bot", label: "Local Play", hint: "You against the bot" },
              { value: "person", label: "Pass & Play", hint: "Two people, one board" },
              { value: "together", label: "Play Together", hint: "Two devices: online or on this Wi-Fi" },
            ]}
          />
          {setup.opponent === "together" && (
            <p style={{ margin: "10px 4px 0", fontSize: 14, lineHeight: 1.45, color: INK_DIM, textAlign: "center" }}>Host a table or join one. The host picks the colours, the match and the cube.</p>
          )}
          {setup.opponent === "bot" && (
            <MenuChoice<BackgammonLevel>
              label="AI difficulty"
              value={setup.level}
              onChange={(lv) => setSetup({ ...setup, level: lv })}
              options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVEL_NAMES[l], hint: LEVEL_HINTS[l] }))}
              showHint
            />
          )}
          {setup.length > 1 && setup.opponent !== "together" && (
            <div style={{ marginTop: 10 }}>
              <MenuToggle label="Doubling cube" checked={setup.cube} onChange={(cube) => setSetup({ ...setup, cube })} />
            </div>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How backgammon plays" glyph="⚄" title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Each side races its fifteen checkers round the board to its home board (yours is bottom right), then bears them off. First to bear off all fifteen wins.",
                "Roll, then tap a checker and where it goes: each tap plays one die. Doubles play four times. Done ends your turn.",
                "You can't land on a point with two or more of theirs. Landing on a single one (a blot) hits it to the bar; it must come back in before anything else moves.",
                "You must play both dice if you can; if only one can be played, the larger.",
                "Bear off once all your checkers are home: a die takes a checker off its point, or off the highest point if the die is bigger.",
                "Win before they bear any off for a gammon (2 points); with one of theirs still on the bar or in your home board, a backgammon (3).",
                "The cube: before rolling, offer to double the stakes. They take (and own the cube) or drop and lose what it showed. No doubling in the game after someone first reaches match point (Crawford).",
              ]}
            />
          </Panel>
        )}
        {boardPanel && (
          <Panel label="Backgammon board options" glyph="⚄" title="Board" onDismiss={() => setBoardPanel(false)} actions={<PanelButton onClick={() => setBoardPanel(false)}>Done</PanelButton>}>
            <MenuToggle label="Board on the right when sideways" checked={boardSide === "right"} onChange={(right) => updateSettings({ boardSide: right ? "right" : "left" })} />
          </Panel>
        )}
      </>
    );
  }

  const isPass = pass;
  const nameOf = (side: Side) => (online ? together.nameOf(side) : isPass ? (side === "w" ? "White" : "Black") : side === "w" ? "You" : `${LEVEL_NAMES[level]} bot`);
  const yourTurn = !botTurn && myMove && (game.phase === "roll" || game.phase === "move" || game.phase === "opening");
  const responder = game.phase === "doubled" ? other(turn) : null;

  const tap = (where: number) => {
    if (!moving || botTurn) return;
    if (selected !== null && targets.includes(where)) {
      // Several dice may reach the same place (bearing off): play the smallest that does.
      const chosen = options.filter((s) => s.from === selected && s.to === where).sort((a, b) => a.die - b.die)[0]!;
      setSteps([...steps, chosen]);
      clack(chosen.hit ? "double" : "place");
      haptic(8);
      setSelected(null);
      setHint(null);
      return;
    }
    // Picking up: your own checker that can move.
    if (movable.includes(where)) setSelected(where === selected ? null : where);
    else setSelected(null);
  };

  const rollNow = () => {
    if (botTurn) return;
    if (online) {
      // The host rolls: ask it to.
      if (game.phase === "roll") together.net.act("roll");
      clack("soft");
      return;
    }
    setNote(null);
    setHint(null);
    if (game.phase === "opening") update((m) => ({ ...m, game: openingRoll(m.game, Math.random) }));
    else if (game.phase === "roll") update((m) => ({ ...m, game: rollDice(m.game, Math.random) }));
    clack("soft");
    haptic(12);
  };

  const done = () => {
    if (online) together.net.act(encodeSteps(steps));
    else update((m) => ({ ...m, game: play(m.game, steps) }));
    setSteps([]);
    setSelected(null);
    setHint(null);
  };

  const showHint = () => {
    if (!moving) return;
    setNote("The coach is looking…");
    const asked = game;
    const stepsAsked = steps;
    void askBot({ kind: "coach", pos: game.pos, dice: [game.dice![0], game.dice![1]] }).then((r) => {
      if (liveGame.current !== asked || liveSteps.current !== stepsAsked) return;
      setNote(null);
      if (r.steps && r.steps.length) {
        setSteps([]);
        setSelected(null);
        setHint({ steps: r.steps, reason: r.reason ?? "" });
      }
    });
  };

  const seat = (side: Side) => {
    const act = game.phase !== "over" && (game.phase === "doubled" ? responder === side : turn === side);
    const sub = `${side === "w" ? "White" : "Black"} · ${pipCount(side === turn ? partial : game.pos, side)} pips${match.length > 1 ? ` · ${match.score[side]} of ${match.length}` : ""}`;
    return (
      <SeatBar
        icon={
          <svg viewBox="-5 -5 10 10" width="100%" height="100%" aria-hidden="true">
            <Checker white={side === "w"} x={0} y={0} r={4.4} />
          </svg>
        }
        name={nameOf(side)}
        sub={act && botTurn && side === botSide ? `${sub} · thinking…` : sub}
        active={act}
        label={`${nameOf(side)}, ${side === "w" ? "white" : "black"}`}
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
  const status = (() => {
    if (game.phase === "opening") return "Roll one die each: the higher starts.";
    if (game.phase === "doubled") return `${nameOf(turn)} ${isPass || turn === "w" ? "double" : "doubles"} to ${game.cube.value * 2}.`;
    if (game.phase === "roll") return `${nameOf(turn)} to roll.`;
    if (game.phase === "move" && game.dice) return `${game.dice[0]}–${game.dice[1]}: ${steps.length} of ${total} played.`;
    return "";
  })();
  const lastLines = game.log.slice(-4);
  // Your own colour at the bottom (white's, with two people at one board).
  const bottomSide: Side = online && mySide ? mySide : "w";
  const topSide: Side = other(bottomSide);

  return (
    <>
      <BoardStage
        label="Backgammon"
        options={{ reserve: (w) => (w < 560 ? 400 : 330), compactReserve: 290, tightReserve: 184, sideMin: 236, sideTight: 200, sideMax: 420, gap: 16, minBoard: 240, aspect: BOARD_ASPECT }}
      >
        {(L) => {
          const board = (
            <div style={{ width: L.board, height: L.boardHeight, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", alignSelf: "center" }}>
              <BackgammonBoard
                pos={partial}
                view={online && mySide ? mySide : "w"}
                dice={game.dice}
                usedDice={steps.map((s) => s.die)}
                cube={game.cube}
                showCube={game.cubeAllowed}
                selected={selected}
                targets={targets}
                movable={yourTurn && selected === null ? movable : []}
                hint={hint?.steps ?? null}
                onTap={tap}
                onDice={yourTurn && (game.phase === "roll" || (game.phase === "opening" && !online)) ? rollNow : undefined}
                width={L.board}
                height={L.boardHeight}
              />
            </div>
          );
          const c = L.compact;
          const buttons = (() => {
            if (game.phase === "doubled" && !botTurn && (!online || responder === mySide)) {
              return (
                <ButtonRow compact={c}>
                  <TableButton onClick={() => (online ? together.net.act("drop") : update((m) => ({ ...m, game: drop(m.game) })))}>Drop</TableButton>
                  <TableButton gold onClick={() => (online ? together.net.act("take") : update((m) => ({ ...m, game: take(m.game) })))}>
                    Take
                  </TableButton>
                </ButtonRow>
              );
            }
            if ((game.phase === "roll" || (game.phase === "opening" && !online)) && !botTurn && myMove) {
              return (
                <ButtonRow compact={c}>
                  {game.phase === "roll" && game.cubeAllowed && (
                    <TableButton
                      onClick={() => (online ? together.net.act("double") : update((m) => ({ ...m, game: offerDouble(m.game) })))}
                      disabled={!canDouble(game) || (online && !!shared?.rolling)}
                    >
                      Double
                    </TableButton>
                  )}
                  <TableButton gold onClick={rollNow}>
                    {game.phase === "opening" ? "Roll to start" : "Roll"}
                  </TableButton>
                </ButtonRow>
              );
            }
            return (
              <ButtonRow compact={c}>
                <TableButton
                  onClick={() => {
                    setSteps(steps.slice(0, -1));
                    setSelected(null);
                  }}
                  disabled={botTurn || steps.length === 0}
                >
                  Undo
                </TableButton>
                {!online && (
                  <TableButton onClick={showHint} disabled={botTurn || !moving}>
                    Coach
                  </TableButton>
                )}
                <TableButton gold onClick={done} disabled={botTurn || !moving || !myMove || steps.length < total || total === 0}>
                  Done
                </TableButton>
              </ButtonRow>
            );
          })();
          const panel = (
            <>
              <InfoCard label="Play" live compact={c} style={c ? undefined : { flex: "1 1 auto", minHeight: 76 }}>
                <span style={{ color: INK }}>{status}</span>
                {message && (
                  <p role="status" style={{ margin: "6px 0 0", color: hint ? INK : "var(--th-gold-soft, #ffe3a1)" }}>
                    {message}
                  </p>
                )}
                {!c && lastLines.length > 0 && (
                  <p style={{ margin: "8px 0 0", paddingTop: 8, borderTop: "1px solid rgba(var(--th-ink-rgb, 244,239,224), 0.12)", color: INK_DIM, fontSize: 14, lineHeight: 1.5 }}>
                    {lastLines.map((l, i) => (
                      <span key={i} style={{ display: "block" }}>
                        {nameOf(l.side)} · {l.text}
                      </span>
                    ))}
                  </p>
                )}
              </InfoCard>
              {buttons}
              <TableLinks
                links={[
                  online ? { label: "Leave table", onClick: leaveTable } : { label: "New game", onClick: () => setView("setup") },
                  { label: "Resign", onClick: () => setConfirm(true) },
                  { label: "Board", onClick: () => setBoardPanel(true) },
                  { label: "Game Hall", onClick: onExit },
                ]}
              />
            </>
          );
          const topRow = (
            <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}>
              <Coin glyph="⚄" size={52} onClick={() => setView("setup")} label="Backgammon menu" />
              <div style={{ flex: 1, minWidth: 0 }}>{seat(topSide)}</div>
            </div>
          );
          return L.mode === "portrait" ? (
            <div style={{ width: L.panel, maxHeight: "100%", display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
              {L.tight ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "none" }}>
                  <div style={{ flex: "1 1 0", minWidth: 0 }}>{topRow}</div>
                  <div style={{ flex: "1 1 0", minWidth: 0 }}>{seat(bottomSide)}</div>
                </div>
              ) : (
                topRow
              )}
              {board}
              {!L.tight && <div style={{ flex: "none" }}>{seat(bottomSide)}</div>}
              {panel}
            </div>
          ) : (
            <div style={{ display: "flex", gap: 16, height: L.boardHeight, maxWidth: "100%", flexDirection: L.boardRight ? "row-reverse" : "row" }}>
              {board}
              <div style={{ width: L.panel, display: "flex", flexDirection: "column", gap: 12, minHeight: 0, overflowY: "auto" }}>
                {topRow}
                {panel}
                <div style={{ marginTop: "auto", flex: "none" }}>{seat(bottomSide)}</div>
              </div>
            </div>
          );
        }}
      </BoardStage>
      {confirm && game.phase !== "over" && (
        <Panel
          label="Resign?"
          glyph="⚄"
          title="Resign this game?"
          subtitle={`${isPass ? nameOf(turn) : "You"} give up ${game.cube.value} point${game.cube.value > 1 ? "s" : ""}.`}
          onDismiss={() => setConfirm(false)}
          actions={
            <>
              <PanelButton variant="pass" onClick={() => setConfirm(false)}>
                Keep playing
              </PanelButton>
              <PanelButton
                onClick={() => {
                  if (online) together.net.act("resign");
                  else update((m) => ({ ...m, game: resign(m.game, isPass ? turn : "w") }));
                  setConfirm(false);
                }}
              >
                Resign
              </PanelButton>
            </>
          }
        />
      )}
      {online && onlineEnding && (
        <Panel
          label="Match over"
          glyph="⚄"
          title={onlineEnding.winner === mySide ? "You win the match" : `${nameOf(onlineEnding.winner!)} wins the match`}
          subtitle={onlineEnding.reason === "resignation" ? "By resignation" : onlineEnding.reason === "time" ? "On time" : match.length > 1 ? `To ${match.length} points` : "One game"}
          actions={
            <PanelButton onClick={() => (together.incoming === "rematch" ? together.net.answer(true) : together.outgoing !== "rematch" && together.net.offer("rematch"))}>
              {rematchLabel(together as never)}
            </PanelButton>
          }
        >
          <PanelLinks>
            <PanelLink onClick={leaveTable}>Leave the table</PanelLink>
            <PanelLink onClick={onExit}>Game Hall</PanelLink>
          </PanelLinks>
        </Panel>
      )}
      {game.phase === "over" && game.result && !onlineEnding && (
        <EndCard
          match={match}
          nameOf={nameOf}
          onNext={() => {
            if (online) together.net.act("next");
            else update((m) => nextGame(m));
            setSteps([]);
            setNote(null);
          }}
          onNew={() => start()}
          onSetup={() => setView("setup")}
          onHall={onExit}
        />
      )}
      {boardPanel && (
        <Panel label="Backgammon board options" glyph="⚄" title="Board" onDismiss={() => setBoardPanel(false)} actions={<PanelButton onClick={() => setBoardPanel(false)}>Done</PanelButton>}>
          <MenuToggle label="Board on the right when sideways" checked={boardSide === "right"} onChange={(right) => updateSettings({ boardSide: right ? "right" : "left" })} />
        </Panel>
      )}
    </>
  );
}

function EndCard({ match, nameOf, onNext, onNew, onSetup, onHall }: { match: Match; nameOf: (s: Side) => string; onNext: () => void; onNew: () => void; onSetup: () => void; onHall: () => void }) {
  const r = match.game.result!;
  const after = nextGame(match);
  const champ = matchWinner(after);
  const how = r.kind === "drop" ? "the double was dropped" : r.kind === "single" ? "a single game" : `a ${r.kind}`;
  const who = nameOf(r.winner);
  const title = champ ? `${nameOf(champ)} ${nameOf(champ) === "You" ? "win" : "wins"} the match` : `${who} ${who === "You" ? "win" : "wins"} ${r.points} point${r.points > 1 ? "s" : ""}`;
  return (
    <Panel
      label="Game over"
      glyph="⚄"
      title={title}
      subtitle={`${how[0]!.toUpperCase()}${how.slice(1)}${match.length > 1 ? ` · ${after.score.w}–${after.score.b} (to ${match.length})` : ""}${after.game.cubeAllowed === false && !champ && match.length > 1 && after.crawfordDone && !match.crawfordDone ? " · next is the Crawford game: no doubling" : ""}`}
      actions={champ || match.length === 1 ? <PanelButton onClick={onNew}>Play again</PanelButton> : <PanelButton onClick={onNext}>Next game</PanelButton>}
    >
      <PanelLinks>
        <PanelLink onClick={onSetup}>New match</PanelLink>
        <PanelLink onClick={onHall}>Game Hall</PanelLink>
      </PanelLinks>
    </Panel>
  );
}
