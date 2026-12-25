import { useEffect, useMemo, useState } from "react";
import { chinese as cc } from "@ourjong/boardgames";
import { chineseSeats } from "@ourjong/seats";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { updateSettings, useSettings } from "../settings";
import { BoardStage } from "../ui/BoardStage";
import { GameMenu, MenuChoice, MenuToggle } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, TableButton, TableLinks } from "../ui/TableParts";
import { Coin } from "../ui/kit";
import { RECONNECTING } from "../ui/duel/together";
import { useSeatPlay } from "../ui/seats/together";
import { CAMP_COLOURS, STAR_BOARDS, StarBoard, starBoardStyle } from "./StarBoard";

const GLYPH = "跳";
const BOT_NAMES = ["Jade bot", "Amber bot", "Pearl bot", "Sapphire bot", "Amethyst bot"];
const LEVELS = [
  { value: 1 as const, label: "Easy" },
  { value: 2 as const, label: "Medium" },
  { value: 3 as const, label: "Hard" },
];
type Mode = "bots" | "people" | "together";

/** A marble of a player's colour, as an icon. */
function MarbleIcon({ camp, size = 22 }: { camp: number; size?: number }) {
  return (
    <svg viewBox="-6 -6 12 12" width={size} height={size} aria-hidden="true" style={{ display: "block", flex: "none" }}>
      <defs>
        <radialGradient id={`cc-icon-${camp}`} cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor={CAMP_COLOURS[camp]!.light} />
          <stop offset="0.45" stopColor={CAMP_COLOURS[camp]!.mid} />
          <stop offset="1" stopColor={CAMP_COLOURS[camp]!.dark} />
        </radialGradient>
      </defs>
      <circle cx={0} cy={0.6} r={5} fill="rgba(0,0,0,0.35)" />
      <circle cx={0} cy={0} r={5} fill={`url(#cc-icon-${camp})`} />
    </svg>
  );
}

/**
 * Chinese Checkers: two, three, four or six players on the star, against bots, passing one
 * device, or across devices. Tap a marble, then a lit hole: a step, or the whole chain of hops.
 */
export function ChineseCheckersApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const settings = useSettings();
  const [mode, setMode] = useState<Mode>("bots");
  const [count, setCount] = useState<cc.PlayerCount>(2);
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [longHops, setLongHops] = useState(false);
  const [history, setHistory] = useState<cc.CCGame[]>([]);
  const [localGame, setGame] = useState<cc.CCGame | null>(null);
  const [view, setView] = useState<"setup" | "table">("setup");
  const [selected, setSelected] = useState<number | null>(null);
  const [hint, setHint] = useState<readonly number[] | null>(null);
  const [rules, setRules] = useState(false);
  const [boards, setBoards] = useState(false);
  const table = useSeatPlay(chineseSeats, {
    title: "Chinese Checkers",
    glyph: GLYPH,
    hint: "Two to six devices",
    summary: (o) => (o.long === 1 ? "Long hops" : "Hops over one marble"),
    choices: (o, set) => <MenuToggle label="Long hops" checked={o.long === 1} onChange={(on) => set({ long: on ? 1 : 0 })} />,
  });
  const online = table.online;
  const shared = table.together.view;
  const game: cc.CCGame | null = online && shared ? { ...shared, players: shared.players.map((p, i) => ({ ...p, name: table.together.names[i] ?? p.name })) } : localGame;
  const linked = !online || table.together.connected;
  const look = starBoardStyle(settings.starBoard);

  useEffect(() => onResumable?.((localGame !== null && !localGame.over) || online), [localGame, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);
  useEffect(() => {
    setSelected(null);
    setHint(null);
  }, [game?.moves, game?.turn]);
  useEffect(() => {
    if (game?.over) chime();
  }, [game?.over]);

  // A bot's turn (at home): it thinks a moment, then hops.
  const mover = game && !game.over ? game.players[game.turn]! : null;
  const botUp = !online && !!mover && mover.bot > 0;
  useEffect(() => {
    if (!active || view !== "table" || !localGame || !botUp) return undefined;
    const delay = 520 + (localGame.last ? localGame.last.length * 150 : 0);
    const id = setTimeout(() => {
      setGame((g) => {
        if (!g || g.over || g.players[g.turn]!.bot === 0) return g;
        const m = cc.botMove(g, Math.random, g.players[g.turn]!.bot as 1 | 2 | 3);
        if (!m) return g;
        clack("soft");
        return cc.play(g, m);
      });
    }, delay);
    return () => clearTimeout(id);
  }, [active, view, localGame, botUp]);

  const yourTurn = !!game && !!mover && !game.over && mover.bot === 0 && linked;
  const targets = useMemo(() => (game && selected !== null && yourTurn ? cc.movesFrom(game, selected).map((m) => m[m.length - 1]!) : []), [game, selected, yourTurn]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const start = () => {
    const players = Array.from({ length: count }, (_, i) =>
      mode === "bots" ? (i === 0 ? { name: "You", bot: 0 as const } : { name: BOT_NAMES[i - 1]!, bot: level }) : { name: `Player ${i + 1}`, bot: 0 as const },
    );
    setGame(cc.newGame(players, longHops));
    setHistory([]);
    setView("table");
  };
  const leaveTable = () => {
    table.leave();
    setView("setup");
  };

  if ((view === "setup" && !online) || !game) {
    return (
      <>
        <GameMenu
          label="Chinese Checkers"
          glyph={GLYPH}
          title="Chinese Checkers"
          tagline="Hop your marbles to the point opposite"
          primary={<MenuChoice<cc.PlayerCount> label="Players" showLabel={false} value={count} onChange={setCount} options={cc.PLAYER_COUNTS.map((n) => ({ value: n, label: `${n} players` }))} />}
          startLabel="Start Game"
          onStart={mode === "together" ? table.openLobby : start}
          onResume={localGame && !localGame.over && mode !== "together" ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Board", onClick: () => setBoards(true) },
          ]}
        >
          <MenuChoice<Mode>
            label="Opponents"
            showLabel={false}
            value={mode}
            onChange={setMode}
            options={[
              { value: "bots", label: "Local Play", hint: "You against bots" },
              { value: "people", label: "Pass & Play", hint: "People taking turns" },
              { value: "together", label: "Play Together", hint: "Two to six devices" },
            ]}
          />
          {mode === "bots" && <MenuChoice<1 | 2 | 3> label="Bots" value={level} onChange={setLevel} options={LEVELS} />}
          {mode !== "together" && <MenuToggle label="Long hops (jump a marble from afar)" checked={longHops} onChange={setLongHops} />}
        </GameMenu>
        {rules && <RulesCard onClose={() => setRules(false)} />}
        {boards && <BoardsCard onClose={() => setBoards(false)} />}
      </>
    );
  }

  const g = game;
  // The star turns so your point is at the bottom (at home: the first player's; Pass & Play: whoever moves).
  const bottomCamp = mode === "people" && !online ? g.players[g.turn]!.camp : g.players[0]!.camp;
  const play = (path: readonly number[]) => {
    if (online) {
      table.act(`move ${path.join(" ")}`);
    } else {
      setHistory((h) => [...h, g]);
      setGame(cc.play(g, path));
    }
    clack("soft");
    haptic(10);
  };
  const onHole = (hole: number) => {
    if (!yourTurn) return;
    if (g.board[hole] === g.turn) {
      setSelected(selected === hole ? null : hole);
      return;
    }
    if (selected !== null && targets.includes(hole)) {
      const path = cc.movesFrom(g, selected).find((m) => m[m.length - 1] === hole);
      if (path) play(path);
    }
  };
  const undo = () => {
    // Back to your last turn (past the bots' replies), or one move in Pass & Play.
    let h = [...history];
    let back = h.pop();
    while (back && mode === "bots" && back.players[back.turn]!.bot > 0 && h.length > 0) back = h.pop();
    if (!back) return;
    setHistory(h);
    setGame(back);
  };
  const coach = () => {
    const m = cc.hintMove(g, Math.random);
    if (m) {
      setHint(m);
      setSelected(m[0]!);
    }
  };
  const status = g.over
    ? g.winner === null
      ? "The game is over"
      : `${g.players[g.winner]!.name === "You" ? "You win" : `${g.players[g.winner]!.name} wins`}`
    : yourTurn
      ? selected === null
        ? mode === "people" && !online
          ? `${g.players[g.turn]!.name}: pick a marble`
          : "Your move: pick a marble"
        : targets.length
          ? "Tap a lit hole: a step, or the whole chain of hops"
          : "That marble can't move: pick another"
      : !linked
        ? RECONNECTING
        : `${g.players[g.turn]!.name} is thinking…`;
  const players = g.players.map((p, i) => ({ p, i, home: cc.homeCount(g, i) }));

  return (
    <>
      <BoardStage
        label="Chinese Checkers"
        options={{ reserve: (w) => (w < 560 ? 320 : 290), compactReserve: 240, tightReserve: 184, sideMin: 236, sideTight: 200, sideMax: 400, gap: 16, minBoard: 220 }}
      >
        {(L) => {
          const board = (
            <div style={{ width: L.board, height: L.board, flex: "none" }}>
              <StarBoard game={g} look={look} bottomCamp={bottomCamp} selected={selected} targets={targets} hint={hint} canPlay={yourTurn} onHole={onHole} size={L.board} />
            </div>
          );
          const strip = (
            <div role="list" aria-label="Players" style={{ display: "flex", gap: 6, flex: 1, minWidth: 0, overflow: "hidden" }}>
              {players.map(({ p, i, home }) => {
                const on = !g.over && i === g.turn;
                return (
                  <div
                    key={i}
                    role="listitem"
                    aria-label={`${p.name}, ${home} of 10 home${on ? ", to move" : ""}`}
                    aria-current={on ? "true" : undefined}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      minWidth: 0,
                      flex: on ? "1 1 auto" : "0 0 auto",
                      height: 44,
                      padding: on ? "0 10px 0 8px" : "0 7px",
                      borderRadius: 14,
                      background: "var(--th-glass, rgba(10, 28, 22, 0.78))",
                      border: `1px solid ${on ? "rgba(242,177,52,0.75)" : "rgba(var(--th-hi-rgb, 255,255,255), 0.14)"}`,
                    }}
                  >
                    <MarbleIcon camp={p.camp} />
                    {on && <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{p.name}</span>}
                    {(on || players.length <= 3) && (
                      <span style={{ fontSize: 13, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.75)", fontVariantNumeric: "tabular-nums", marginLeft: "auto", whiteSpace: "nowrap" }}>
                        {on ? `${home}/10` : home}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          );
          const topRow = (
            <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}>
              <Coin glyph={GLYPH} size={52} onClick={() => (online ? leaveTable() : setView("setup"))} label="Chinese Checkers menu" />
              {strip}
            </div>
          );
          const panel = (
            <>
              <InfoCard label="Game" showLabel={false} live compact={L.compact}>
                <span role="status" style={{ fontWeight: 600 }}>
                  {status}
                </span>
                {!L.compact && (
                  <span style={{ display: "block", fontSize: 13, opacity: 0.72 }}>
                    {g.longHops ? "Long hops on" : "Hop over one marble at a time"} · move {g.moves + 1}
                  </span>
                )}
              </InfoCard>
              <ButtonRow compact={L.compact}>
                {!online && (
                  <TableButton onClick={undo} disabled={history.length === 0 || botUp}>
                    Undo
                  </TableButton>
                )}
                <TableButton onClick={() => setSelected(null)} disabled={selected === null}>
                  Clear
                </TableButton>
                {!online && (
                  <TableButton gold onClick={coach} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                )}
              </ButtonRow>
              <TableLinks
                bubbleTitle="Chinese Checkers"
                links={[
                  online ? { label: "Leave table", onClick: leaveTable } : { label: "New game", onClick: () => setView("setup") },
                  { label: "Board", onClick: () => setBoards(true) },
                  { label: "Game Hall", onClick: onExit },
                ]}
              />
            </>
          );
          return L.mode === "portrait" ? (
            <div style={{ width: L.board, maxHeight: "100%", display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
              {topRow}
              {board}
              {panel}
            </div>
          ) : (
            <div style={{ display: "flex", gap: 16, height: L.board, maxWidth: "100%", flexDirection: L.boardRight ? "row-reverse" : "row" }}>
              {board}
              <div style={{ width: L.panel, display: "flex", flexDirection: "column", gap: 12, minHeight: 0, overflowY: "auto" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "none" }}>
                  <Coin glyph={GLYPH} size={52} onClick={() => (online ? leaveTable() : setView("setup"))} label="Chinese Checkers menu" />
                  <span style={{ fontFamily: "var(--serif, 'Noto Serif TC', serif)", fontSize: 20, fontWeight: 700, color: "var(--th-cream, #fff3c4)" }}>Chinese Checkers</span>
                </div>
                <div role="list" aria-label="Players" style={{ display: "flex", flexDirection: "column", gap: 6, flex: "none" }}>
                  {players.map(({ p, i, home }) => {
                    const on = !g.over && i === g.turn;
                    return (
                      <div
                        key={i}
                        role="listitem"
                        aria-current={on ? "true" : undefined}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          minHeight: 44,
                          padding: "0 12px",
                          borderRadius: 14,
                          background: "var(--th-glass, rgba(10, 28, 22, 0.78))",
                          border: `1px solid ${on ? "rgba(242,177,52,0.75)" : "rgba(var(--th-hi-rgb, 255,255,255), 0.14)"}`,
                        }}
                      >
                        <MarbleIcon camp={p.camp} size={26} />
                        <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: on ? 700 : 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
                        <span style={{ fontSize: 14, fontVariantNumeric: "tabular-nums", opacity: 0.8 }}>{home}/10</span>
                      </div>
                    );
                  })}
                </div>
                {panel}
              </div>
            </div>
          );
        }}
      </BoardStage>
      {boards && <BoardsCard onClose={() => setBoards(false)} />}
      {g.over && (
        <Panel
          label="Game over"
          glyph={GLYPH}
          title={status}
          subtitle={[...players]
            .sort((a, b) => b.home - a.home)
            .map(({ p, home }) => `${p.name} ${home}/10`)
            .join(" · ")}
          actions={
            online ? (
              <PanelButton onClick={table.together.net.again} disabled={!table.together.isHost}>
                {table.together.isHost ? "Play again" : "The host starts again"}
              </PanelButton>
            ) : (
              <PanelButton onClick={start}>Play again</PanelButton>
            )
          }
        >
          <PanelLinks>
            {online ? (
              <PanelLink onClick={leaveTable}>Leave table</PanelLink>
            ) : (
              <>
                <PanelLink onClick={() => setView("setup")}>Menu</PanelLink>
                <PanelLink onClick={onExit}>Game Hall</PanelLink>
              </>
            )}
          </PanelLinks>
        </Panel>
      )}
    </>
  );
}

function RulesCard({ onClose }: { onClose: () => void }) {
  return (
    <Panel label="How Chinese Checkers plays" glyph={GLYPH} title="How it plays" onDismiss={onClose} actions={<PanelButton onClick={onClose}>Got it</PanelButton>}>
      <RuleList
        items={[
          "Each player starts with ten marbles in one point of the star. Be the first to fill the point opposite.",
          "A turn moves one marble: one step to an empty hole next to it, or a hop over a marble next to it (anyone's) into the empty hole just past.",
          "After a hop you may keep hopping, as far as the chain goes. You can't step and hop in the same turn.",
          "Long hops (if chosen): jump a marble further away too, when the holes before and after it are empty and equally many.",
          "A marble left at home doesn't block your win: its point counts as filled.",
        ]}
      />
    </Panel>
  );
}

function BoardsCard({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  return (
    <Panel label="Chinese Checkers board" glyph={GLYPH} title="Board" subtitle="Changes show at once" onDismiss={onClose} actions={<PanelButton onClick={onClose}>Done</PanelButton>}>
      <div role="radiogroup" aria-label="Board style" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, width: "100%" }}>
        {STAR_BOARDS.map((b) => {
          const on = s.starBoard === b.id;
          return (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => updateSettings({ starBoard: b.id })}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: 6,
                borderRadius: 14,
                border: on ? "2px solid var(--th-gold-deep, #e0a326)" : "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14)",
                background: on ? "rgba(242,177,52,0.12)" : "transparent",
                color: "inherit",
                font: "inherit",
                cursor: "pointer",
                textAlign: "left",
                minWidth: 0,
              }}
            >
              <svg viewBox="-12 -12 24 24" width={40} height={40} aria-hidden="true" style={{ flex: "none" }}>
                <circle r={11} fill={b.disc[1]} stroke={b.rim} strokeWidth={1.2} />
                {[-4, 0, 4].map((x) => (
                  <circle key={x} cx={x} cy={2} r={1.4} fill={b.hole} />
                ))}
                <circle cx={-2} cy={-2} r={1.4} fill={b.hole} />
                <circle cx={2} cy={-2} r={1.4} fill={b.hole} />
                <circle cx={0} cy={-6} r={2.2} fill="#e2453c" />
              </svg>
              <span style={{ fontSize: 14, fontWeight: on ? 700 : 500 }}>{b.label}</span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
