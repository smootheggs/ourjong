import { useEffect, useState } from "react";
import { tiengow as tg } from "@ourjong/dominoes";
import { getSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DominoHand, MeasureBox } from "../ui/dominoes/DominoHand";
import { DominoTile } from "../ui/dominoes/DominoTile";
import { useSeatPlay } from "../ui/seats/together";
import { RECONNECTING } from "../ui/duel/together";
import { TIENGOW_HANDS, tienGowSeats } from "@ourjong/seats";

const GLYPH = "天";
const LOCAL_NAMES = ["You", "West", "North", "East"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;

interface Game {
  readonly hand: tg.TienGowHand;
  readonly level: tg.TienGowLevel;
  readonly hands: number;
  readonly handNo: number;
}

const describe = (tiles: readonly tg.Tile[]) => {
  const c = tg.combo(tiles);
  return c && tiles.length > 1 ? c.name : tiles.map((t) => `${t.name} ${t.a}-${t.b}`).join(", ");
};

/**
 * Tien Gow (天九): you against three bots with Chinese dominoes. Choose tiles (one to four) and
 * Play them face up to lead or beat, or Discard face down when you can't — or would rather not.
 */
export function TienGowApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const [level, setLevel] = useState<tg.TienGowLevel>(() => getSettings().botLevel as tg.TienGowLevel);
  const [length, setLength] = useState(8);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(tienGowSeats, {
    title: "Tien Gow",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Hands" value={o.hands ?? 8} onChange={(n) => set({ hands: n })} options={TIENGOW_HANDS.map((n) => ({ value: n, label: `${n} hands` }))} />,
    summary: (o) => `${o.hands ?? 8} hands`,
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const NAMES = online ? table.together.names : LOCAL_NAMES;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [pause, setPause] = useState(false);
  const [rules, setRules] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const gameOver = !!game && !!game.hand.over && game.handNo >= game.hands;
  const localOver = !!localGame && !!localGame.hand.over && localGame.handNo >= localGame.hands;
  useEffect(() => onResumable?.((localGame !== null && !localOver) || online), [localGame, localOver, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  const h = game?.hand ?? null;
  const last = h?.lastTrick ? JSON.stringify(h.lastTrick) : "";
  useEffect(() => {
    if (!last) return;
    setPause(true);
    const id = setTimeout(() => setPause(false), 1200);
    return () => clearTimeout(id);
  }, [last]);

  useEffect(() => {
    if (online || !active || view !== "table" || !h || h.over || pause || h.turn === 0) return;
    const id = setTimeout(() => {
      setGame((g) => {
        if (!g || g.hand.over || g.hand.turn === 0) return g;
        const p = tg.tienGowBot(g.hand, g.level, Math.random);
        clack(p.down ? "soft" : "place");
        return { ...g, hand: tg.playTienGow(g.hand, p) };
      });
    }, 650);
    return () => clearTimeout(id);
  }, [active, view, h, pause]);

  useEffect(() => {
    if (h?.over) chime();
  }, [h?.over]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const leaveTable = () => {
    table.leave();
    setChosen(new Set());
    setView("setup");
  };
  const start = () => {
    setGame({ hand: tg.dealTienGow(0, [0, 0, 0, 0], Math.random), level, hands: length, handNo: 1 });
    setChosen(new Set());
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !h) {
    return (
      <>
        <GameMenu
          label="Chinese dominoes"
          glyph={GLYPH}
          title="Tien Gow"
          tagline="天九 · thirty-two tiles, four players, tricks"
          primary={table.modeChoice}
          startLabel="Start Game"
          onStart={table.mode === "together" ? table.openLobby : start}
          onResume={localGame && !localOver && table.mode === "local" ? () => setView("table") : null}
          onHall={onExit}
          links={[{ label: "How it plays", onClick: () => setRules(true) }]}
        >
          {table.mode === "local" && (
            <>
              <MenuChoice<number> label="Hands" value={length} onChange={setLength} options={TIENGOW_HANDS.map((n) => ({ value: n, label: `${n} hands` }))} />
              <MenuChoice<tg.TienGowLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How Tien Gow plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Eight tiles each. Civil tiles (in pairs) rank Heaven 6-6, Earth 1-1, Man 4-4, Goose 1-3, then 5-5, 3-3, 2-2, 5-6, 4-6, 1-6, 1-5.",
                "Military tiles rank by their total: nines (6-3, 5-4), eights, sevens, the six 4-2, fives, the three 2-1. Equal tiles: the first played wins.",
                "Lead one to four tiles. Everyone plays the same number: a higher play of the same kind, face up, or a discard face down. Best play takes the trick.",
                "Pairs: two matching civil tiles, two military of a rank, or Heaven–nine, Earth–eight, Man–seven, Goose–five. 4-2 with 2-1 is the Supreme pair: unbeatable.",
                "Triplet: Heaven, Earth, Man or Goose pair with its matching military tile; quartet with both.",
                "Each tile you win with counts a trick. Four break even; each above or below is a point won or lost; none costs five. The banker counts double. The last trick's winner banks next.",
              ]}
            />
          </Panel>
        )}
      </>
    );
  }

  const mine = h.hands[0]!;
  const yourTurn = h.turn === 0 && !h.over && !pause && linked;
  const leading = h.trick.length === 0;
  const need = leading ? null : h.trick[0]!.tiles.length;
  const picked = mine.filter((t) => chosen.has(t.id));
  const faceUp = yourTurn && picked.length > 0 && tg.legalPlay(h, { tiles: picked, down: false }) === null;
  const faceDown = yourTurn && !leading && picked.length === need;
  const shown = h.trick.length === 0 && pause && h.lastTrick ? h.lastTrick.plays : h.trick;
  const best = tg.trickBest(shown);

  const play = (down: boolean) => {
    if (online) table.act(`${down ? "down" : "play"} ${picked.map((t) => t.id).join(" ")}`);
    else setGame((g) => (g ? { ...g, hand: tg.playTienGow(g.hand, { tiles: picked, down }) } : g));
    setChosen(new Set());
    setNote(null);
    clack(down ? "soft" : "place");
    haptic(8);
  };
  const pick = (t: tg.Tile) => {
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(t.id)) n.delete(t.id);
      else {
        if (need !== null && n.size >= need) n.clear();
        if (n.size >= 4) n.clear();
        n.add(t.id);
      }
      return n;
    });
    setNote(null);
  };
  const coach = () => {
    const p = tg.tienGowBot(h, 3, Math.random);
    setChosen(new Set(p.tiles.map((t) => t.id)));
    setNote(p.down ? `Discard ${describe(p.tiles)} face down.` : `${leading ? "Lead" : "Beat it with"} ${describe(p.tiles)}.`);
  };

  const status = (() => {
    if (!linked) return RECONNECTING;
    if (h.over) return "The hand is over.";
    if (pause && h.lastTrick) return `${NAMES[h.lastTrick.winner]} ${h.lastTrick.winner === 0 ? "take" : "takes"} the trick.`;
    if (h.turn !== 0) return `${NAMES[h.turn]} to play…`;
    if (leading) return "Your lead: a single, pair, triplet or quartet.";
    const lead = h.trick[0]!;
    const beaters = tg.beaters(h).length;
    return `Play ${need} tile${need! > 1 ? "s" : ""} — beat ${describe(trickBestTiles(h.trick) ?? lead.tiles)}${beaters ? "" : " (you can't: discard)"}.`;
  })();

  return (
    <>
      <CardStage label="Tien Gow">
        {(L) => {
          const seatOf = (seat: number) => (["south", "west", "north", "east"] as const)[seat]!;
          const middle = (
            <MeasureBox label="The trick">
              {({ w, h: H }) => {
                const s = Math.max(12, Math.min(30, Math.floor(w / 15), Math.floor(H / 8.4)));
                const area = (seat: number) => {
                  const p = shown.find((x) => x.seat === seat);
                  if (!p) return null;
                  const top = best === p;
                  return (
                    <div
                      aria-label={`${NAMES[seat]}: ${p.down ? `${p.tiles.length} face down` : describe(p.tiles)}${top ? ", winning" : ""}`}
                      style={{ display: "flex", gap: 3, animation: "oj-card-play 220ms ease-out both" }}
                    >
                      {p.tiles.map((t) => (
                        <DominoTile key={t.id} a={t.a} b={t.b} size={s} vertical look="chinese" down={p.down} glow={top ? "gold" : undefined} />
                      ))}
                    </div>
                  );
                };
                const pos: Record<string, { gridColumn: number; gridRow: number }> = {
                  south: { gridColumn: 2, gridRow: 3 },
                  west: { gridColumn: 1, gridRow: 2 },
                  north: { gridColumn: 2, gridRow: 1 },
                  east: { gridColumn: 3, gridRow: 2 },
                };
                return (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr auto 1fr",
                      gridTemplateRows: "1fr 1fr 1fr",
                      width: Math.min(w, s * 24),
                      height: H,
                      alignItems: "center",
                      justifyItems: "center",
                    }}
                  >
                    {[0, 1, 2, 3].map((seat) => (
                      <div key={seat} style={pos[seatOf(seat)]}>
                        {area(seat)}
                      </div>
                    ))}
                  </div>
                );
              }}
            </MeasureBox>
          );
          const panel = (
            <>
              <InfoCard label={`Hand ${game.handNo} of ${game.hands} · ${NAMES[h.banker]} ${h.banker === 0 ? "bank" : "banks"}`} live compact={L.compact}>
                <span>{status}</span>
                {note && <p style={{ margin: "6px 0 0", color: "var(--th-gold-soft, #ffe3a1)", fontSize: 14 }}>{note}</p>}
              </InfoCard>
              <ButtonRow compact={L.compact}>
                {!online && (
                  <TableButton onClick={coach} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                )}
                <TableButton onClick={() => play(true)} disabled={!faceDown}>
                  Discard
                </TableButton>
                <TableButton gold onClick={() => play(false)} disabled={!faceUp}>
                  Play
                </TableButton>
              </ButtonRow>
              <TableLinks
                bubbleTitle="Tien Gow"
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
              coin={<MenuCoin glyph={GLYPH} label="Tien Gow menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={[1, 2, 3].map((s) => (
                <OppChip
                  key={s}
                  name={`${NAMES[s]}${h.banker === s ? " · bank" : ""}`}
                  sub={`${h.taken[s]} tricks · ${h.scores[s]} pts`}
                  cards={0}
                  active={h.turn === s && !h.over}
                  label={`${NAMES[s]}${h.banker === s ? ", the banker" : ""}: ${h.taken[s]} tricks, ${h.scores[s]} points`}
                />
              ))}
              middle={middle}
              hand={
                <DominoHand
                  tiles={mine}
                  width={L.width}
                  landscape={L.mode === "landscape"}
                  look="chinese"
                  selected={chosen}
                  playable={null}
                  onPick={pick}
                  maxSize={L.mode === "landscape" ? 44 : L.width >= 600 ? 52 : 36}
                />
              }
              panel={panel}
              you={
                <SeatBar
                  icon={<DominoTile a={6} b={6} size={12} vertical look="chinese" />}
                  name={`${online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}${h.banker === 0 ? " · bank" : ""}`}
                  sub={`${h.taken[0]} tricks · ${h.scores[0]} pts`}
                  active={yourTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {h.over && !pause && (
        <Panel
          label={gameOver ? "Game over" : "Hand over"}
          glyph={GLYPH}
          title={
            gameOver
              ? (() => {
                  const top = Math.max(...h.scores);
                  const w = NAMES.filter((_, i) => h.scores[i] === top);
                  return w.length > 1 ? `A tie: ${w.join(" and ")}` : w[0] === "You" ? "You win!" : `${w[0]} wins`;
                })()
              : `${NAMES[h.over.winner]} ${h.over.winner === 0 ? "take" : "takes"} the last trick`
          }
          subtitle={NAMES.map((n, i) => `${n} ${h.taken[i]} tricks (${h.over!.delta[i]! > 0 ? "+" : ""}${h.over!.delta[i]}) · ${h.scores[i]}`).join(" · ")}
          actions={
            gameOver ? (
              online ? (
                <PanelButton onClick={table.together.net.again} disabled={!table.together.isHost}>
                  {table.together.isHost ? "Play again" : "The host deals again"}
                </PanelButton>
              ) : (
                <PanelButton onClick={start}>Play again</PanelButton>
              )
            ) : (
              <PanelButton
                onClick={() => {
                  if (online) table.act("next");
                  else setGame((g) => (g ? { ...g, handNo: g.handNo + 1, hand: tg.dealTienGow(g.hand.over!.winner, g.hand.scores, Math.random) } : g));
                  setChosen(new Set());
                  setNote(null);
                }}
              >
                Next hand
              </PanelButton>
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

function trickBestTiles(trick: readonly tg.TrickPlay[]) {
  return tg.trickBest(trick)?.tiles ?? null;
}
