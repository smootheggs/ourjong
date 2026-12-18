import { useEffect, useState } from "react";
import { yacht as y } from "@ourjong/boardgames";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, TableButton, TableLinks } from "../ui/TableParts";
import { useSeatPlay } from "../ui/seats/together";
import { RECONNECTING } from "../ui/duel/together";
import { yachtSeats } from "@ourjong/seats";
import { CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";

const GLYPH = "⚅";
const BOT_NAMES = ["Ada", "Bo", "Cleo"];

/** One die face, drawn: pips on ivory, gold-rimmed when held. */
export function DieFace({ value, size, held, rolling }: { value: number; size: number; held?: boolean; rolling?: boolean }) {
  const pips: Record<number, [number, number][]> = {
    1: [[0, 0]],
    2: [
      [-1, -1],
      [1, 1],
    ],
    3: [
      [-1, -1],
      [0, 0],
      [1, 1],
    ],
    4: [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ],
    5: [
      [-1, -1],
      [1, -1],
      [0, 0],
      [-1, 1],
      [1, 1],
    ],
    6: [
      [-1, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [1, 1],
    ],
  };
  return (
    <svg viewBox="-12 -12 24 24" width={size} height={size} aria-hidden="true" style={{ display: "block", animation: rolling ? "oj-die-roll 380ms ease-out" : undefined }}>
      <rect x={-11} y={-10} width={22} height={22} rx={4.5} fill="rgba(0,0,0,0.35)" />
      <rect x={-11} y={-11} width={22} height={22} rx={4.5} fill="#fbf6ea" stroke={held ? "#e0a326" : "#bfae8a"} strokeWidth={held ? 2 : 0.6} />
      {pips[value]!.map(([px, py], i) => (
        <circle key={i} cx={px * 5.6} cy={py * 5.6} r={2.2} fill={value === 1 ? "#b3202a" : "#1f1a17"} />
      ))}
    </svg>
  );
}

/**
 * Yacht: one to four players (you and bots, or people passing the tablet), twelve turns. Roll,
 * tap dice to keep them, roll again (three rolls in all), then tap the box to score in.
 */
export function YachtApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const [mode, setMode] = useState<"bots" | "people" | "together">("bots");
  const [count, setCount] = useState(2);
  const [localGame, setGame] = useState<y.YachtGame | null>(null);
  const table = useSeatPlay(yachtSeats, { title: "Yacht", glyph: GLYPH, hint: "Two to four devices", summary: () => "Twelve turns · three rolls a turn" });
  const online = table.online;
  const shared = table.together.view;
  // Across devices: the room's names, you first; every other seat is "not you" (bot), so only your turn is yours.
  const game: y.YachtGame | null = online && shared ? { ...shared, players: shared.players.map((p, i) => ({ ...p, name: table.together.names[i] ?? p.name })) } : localGame;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [rolling, setRolling] = useState(0);
  const [rules, setRules] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  useEffect(() => onResumable?.((localGame !== null && !localGame.over) || online), [localGame, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  // A bot's turn plays out roll by roll.
  const botUp = !online && !!game && !game.over && game.players[game.turn]!.bot;
  useEffect(() => {
    if (!active || view !== "table" || !game || !botUp) return;
    const { steps, final } = y.botTurn(game, rng);
    const timers: ReturnType<typeof setTimeout>[] = [];
    steps.forEach((s, i) =>
      timers.push(
        setTimeout(
          () => {
            setGame((g) => (g && g.turn === game.turn ? { ...s, players: g.players } : g));
            setRolling((n) => n + 1);
            clack("soft");
          },
          650 * (i + 1),
        ),
      ),
    );
    timers.push(
      setTimeout(
        () => {
          const name = game.players[game.turn]!.name;
          const before = y.total(game.players[game.turn]!);
          setGame(final);
          const scored = y.CATEGORIES.find((c) => final.players[game.turn]!.card[c.id] !== undefined && game.players[game.turn]!.card[c.id] === undefined)!;
          setNote(`${name} scored ${y.total(final.players[game.turn]!) - before} in ${scored.label}.`);
        },
        650 * (steps.length + 1) + 400,
      ),
    );
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, game?.turn, botUp, game?.players]);

  useEffect(() => {
    if (game?.over) chime();
  }, [game?.over]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const leaveTable = () => {
    table.leave();
    setView("setup");
  };
  const start = () => {
    const players = Array.from({ length: count }, (_, i) =>
      mode === "bots" ? (i === 0 ? { name: "You", bot: false } : { name: BOT_NAMES[i - 1]!, bot: true }) : { name: `Player ${i + 1}`, bot: false },
    );
    setGame(y.newYacht(players));
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game) {
    return (
      <>
        <GameMenu
          label="Yacht"
          glyph={GLYPH}
          title="Yacht"
          tagline="Five dice, twelve boxes, three rolls a turn"
          primary={
            <MenuChoice<number> label="Players" showLabel={false} value={count} onChange={setCount} options={[1, 2, 3, 4].map((n) => ({ value: n, label: n === 1 ? "Solo" : `${n} players` }))} />
          }
          startLabel="Start Game"
          onStart={count > 1 && mode === "together" ? table.openLobby : start}
          onResume={localGame && !localGame.over && mode !== "together" ? () => setView("table") : null}
          onHall={onExit}
          links={[{ label: "How it plays", onClick: () => setRules(true) }]}
        >
          {count > 1 && (
            <MenuChoice<"bots" | "people" | "together">
              label="Opponents"
              showLabel={false}
              value={mode}
              onChange={setMode}
              options={[
                { value: "bots", label: "Local Play", hint: "You against bots" },
                { value: "people", label: "Pass & Play", hint: "People taking turns" },
                { value: "together", label: "Play Together", hint: "Two to four devices" },
              ]}
            />
          )}
        </GameMenu>
        {rules && (
          <Panel label="How Yacht plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Each turn: roll five dice up to three times. Between rolls, tap dice to keep them.",
                "Then score in one empty box — even a zero if nothing fits. Every box is used once; twelve turns.",
                "Ones to Sixes: that face's total. Full House (three and two): the dice. Four of a Kind: the four. Choice: the dice.",
                "Little Straight 1-2-3-4-5 and Big Straight 2-3-4-5-6 score 30; a Yacht (five alike) scores 50.",
                "Highest total wins. (Yacht, the original, has no upper bonus.)",
              ]}
            />
          </Panel>
        )}
      </>
    );
  }

  const g = game;
  const me = g.players[g.turn]!;
  const yourTurn = !g.over && !me.bot && linked;
  const open = y.openCategories(me);
  const doRoll = () => {
    if (online) table.act(g.rolls > 0 ? `roll ${g.held.map((h) => (h ? 1 : 0)).join("")}` : "roll");
    else setGame((x) => (x ? y.roll(x, rng) : x));
    setRolling((n) => n + 1);
    setNote(null);
    clack("soft");
    haptic(10);
  };
  const scoreIn = (c: y.Category) => {
    if (online) table.act(`score ${c}`);
    else setGame((x) => (x ? y.scoreIn(x, c) : x));
    clack("place");
    setNote(null);
  };
  const hint = () => {
    if (g.rolls === 0) return setNote("Roll first.");
    const best = y.bestBox(g.dice, open);
    if (g.rolls < 3) {
      const held = y.chooseHolds(g.dice, 3 - g.rolls, open, rng, 80);
      setGame((x) => (x ? { ...x, held } : x));
      setNote(`Keep the lit dice and roll${best.value >= 15 ? ` — or take ${y.score(g.dice, best.cat)} in ${y.CATEGORIES.find((c) => c.id === best.cat)!.label} now` : ""}.`);
    } else setNote(`Score ${y.score(g.dice, best.cat)} in ${y.CATEGORIES.find((c) => c.id === best.cat)!.label}.`);
  };
  const totals = g.players.map(y.total);

  return (
    <>
      <style>{"@keyframes oj-die-roll { 0% { transform: rotate(-30deg) scale(.7); opacity: .4 } 100% { transform: none; opacity: 1 } }"}</style>
      <CardStage label="Yacht">
        {(L) => {
          const dieSize = Math.floor(Math.min(L.width / 6.5, L.height * (L.mode === "landscape" ? (L.height < 560 ? 0.13 : 0.16) : 0.1), L.height >= 700 && L.width >= 700 ? 116 : 96));
          // A short screen splits the sheet in two, upper boxes beside lower ones.
          const short = L.height < 560;
          // A big tablet: a bigger sheet and dice, so the table isn't mostly felt.
          const big = L.height >= 700 && L.width >= 700;
          const sheetTable = (cats: readonly (typeof y.CATEGORIES)[number][], withTotal: boolean, label: string) => (
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: short || L.compact ? 13 : big ? 17 : 15 }} aria-label={label}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "2px 6px" }} />
                  {g.players.map((p, i) => (
                    <th
                      key={i}
                      style={{
                        padding: "2px 4px",
                        color: i === g.turn && !g.over ? "var(--th-gold, #ffd978)" : "inherit",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        maxWidth: 64,
                      }}
                    >
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cats.map((c) => (
                  <tr key={c.id} style={{ borderTop: "1px solid rgba(var(--th-hi-rgb,255,255,255),0.08)" }}>
                    <td style={{ padding: short ? "1px 6px" : big ? "6px 8px" : "3px 6px", whiteSpace: "nowrap" }}>{c.label}</td>
                    {g.players.map((p, i) => {
                      const done = p.card[c.id];
                      const can = i === g.turn && yourTurn && g.rolls > 0 && done === undefined;
                      return (
                        <td key={i} style={{ textAlign: "center", padding: 1 }}>
                          {can ? (
                            <button
                              type="button"
                              className="ojk-btn"
                              onClick={() => scoreIn(c.id)}
                              aria-label={`Score ${y.score(g.dice, c.id)} in ${c.label}`}
                              style={{
                                minWidth: short ? 36 : 44,
                                minHeight: short ? 24 : 30,
                                borderRadius: 8,
                                border: "1px solid rgba(242,177,52,0.6)",
                                background: "rgba(242,177,52,0.15)",
                                color: "var(--th-gold-soft, #ffe3a1)",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              {y.score(g.dice, c.id)}
                            </button>
                          ) : (
                            <span style={{ opacity: done === undefined ? 0.35 : 1 }}>{done ?? "·"}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {withTotal && (
                  <tr style={{ borderTop: "2px solid rgba(var(--th-hi-rgb,255,255,255),0.2)", fontWeight: 800 }}>
                    <td style={{ padding: "4px 6px" }}>Total</td>
                    {totals.map((t, i) => (
                      <td key={i} style={{ textAlign: "center" }}>
                        {t}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          );
          const sheet = short ? (
            <div role="group" aria-label="Score sheet" style={{ display: "flex", gap: 12, width: "100%", alignItems: "flex-start" }}>
              <div style={{ flex: 1, minWidth: 0 }}>{sheetTable(y.CATEGORIES.slice(0, 6), false, "Score sheet: upper boxes")}</div>
              <div style={{ flex: 1, minWidth: 0 }}>{sheetTable(y.CATEGORIES.slice(6), true, "Score sheet: lower boxes")}</div>
            </div>
          ) : (
            sheetTable(y.CATEGORIES, true, "Score sheet")
          );
          const dice = (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, width: "100%" }}>
              <div role="group" aria-label="Dice" style={{ display: "flex", gap: Math.round(dieSize / 6) }}>
                {g.dice.map((d, i) => (
                  <button
                    key={`${i}-${rolling}`}
                    type="button"
                    className="ojk-btn"
                    aria-label={`Die ${i + 1}: ${d}${g.held[i] ? ", kept" : ""}`}
                    aria-pressed={g.held[i]}
                    disabled={!yourTurn || g.rolls === 0 || g.rolls >= 3}
                    onClick={() => (online ? table.act(`hold ${i}`) : setGame((x) => (x ? y.toggleHold(x, i) : x)))}
                    style={{
                      padding: 0,
                      border: 0,
                      background: "transparent",
                      cursor: "pointer",
                      transform: g.held[i] ? "translateY(-8px)" : undefined,
                      opacity: g.rolls === 0 ? 0.35 : 1,
                      transition: "transform 140ms ease",
                    }}
                  >
                    <DieFace value={d} size={dieSize} held={g.held[i]} rolling={!g.held[i] && g.rolls > 0} />
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 14, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.7)" }}>
                {g.over ? "Game over" : g.rolls === 0 ? `${me.name} to roll` : `Roll ${g.rolls} of 3${g.rolls < 3 ? " · tap dice to keep them" : ""}`}
              </span>
            </div>
          );
          const middle =
            L.mode === "landscape" && L.height >= 560 ? (
              <div style={{ display: "flex", gap: 20, alignItems: "center", width: "100%" }}>
                <div style={{ flex: 1 }}>{dice}</div>
                <div style={{ flex: 1, maxWidth: L.height >= 700 ? 520 : 420 }}>{sheet}</div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, width: "100%" }}>
                {sheet}
                {dice}
              </div>
            );
          const panel = (
            <>
              <InfoCard label="Table" live compact={L.compact}>
                <span>
                  {!linked
                    ? RECONNECTING
                    : g.over
                      ? "All boxes filled."
                      : yourTurn
                        ? g.rolls === 0
                          ? `${me.name}: roll the dice.`
                          : "Keep dice and roll, or score in a lit box."
                        : `${me.name} is rolling…`}
                </span>
                {note && (
                  <p role="status" style={{ margin: "6px 0 0", color: "var(--th-gold-soft, #ffe3a1)" }}>
                    {note}
                  </p>
                )}
              </InfoCard>
              <ButtonRow compact={L.compact}>
                {!online && (
                  <TableButton onClick={hint} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                )}
                <TableButton gold onClick={doRoll} disabled={!yourTurn || g.rolls >= 3}>
                  {g.rolls === 0 ? "Roll" : `Roll again (${3 - g.rolls})`}
                </TableButton>
              </ButtonRow>
              <TableLinks
                bubbleTitle="Yacht"
                links={
                  online
                    ? [{ label: "Leave table", onClick: leaveTable }]
                    : [
                        { label: "Menu", onClick: () => setView("setup") },
                        { label: "Game Hall", onClick: onExit },
                      ]
                }
              />
            </>
          );
          return (
            <CardTableLayout
              layout={L}
              coin={<MenuCoin glyph={GLYPH} label="Yacht menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={g.players.map((p, i) => (
                <OppChip key={i} name={p.name} sub={`${totals[i]} · ${Object.keys(p.card).length}/12`} cards={0} active={i === g.turn && !g.over} />
              ))}
              middle={middle}
              hand={null}
              panel={panel}
              you={null}
            />
          );
        }}
      </CardStage>
      {g.over && (
        <Panel
          label="Game over"
          glyph={GLYPH}
          title={(() => {
            const best = Math.max(...totals);
            const w = g.players.filter((_, i) => totals[i] === best).map((p) => p.name);
            return w.length > 1 ? `A tie: ${w.join(" and ")}` : w[0] === "You" ? "You win!" : g.players.length === 1 ? `${best} points` : `${w[0]} wins`;
          })()}
          subtitle={g.players.map((p, i) => `${p.name} ${totals[i]}`).join(" · ")}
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
