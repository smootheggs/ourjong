import { useEffect, useState } from "react";
import { doppelkopf as dk } from "@ourjong/cardgames";
import type { SuitCard } from "@ourjong/cards";
import { cardName } from "@ourjong/cards";
import { getSettings, useSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardFan, TrickArea } from "../ui/cards/CardFan";
import type { TrickSeat } from "../ui/cards/CardFan";
import { CardSeatIcon, CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DeckOptions } from "../ui/cards/DeckOptions";
import { useSeatPlay } from "../ui/seats/together";
import { DOPPEL_DEALS, doppelSeats } from "@ourjong/seats";
import { RECONNECTING } from "../ui/duel/together";
import { Note, useTrickPause } from "./shared";

const GLYPH = "♣Q";
const LOCAL_NAMES = ["You", "West", "North", "East"];
const SEATS: TrickSeat[] = ["south", "west", "north", "east"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;

interface Game {
  readonly deal: dk.DoppelDeal;
  readonly level: dk.DoppelLevel;
  readonly totals: readonly number[];
  readonly deals: number;
  readonly dealNo: number;
  readonly result: dk.DoppelResult | null;
}

/**
 * Doppelkopf: four players, every card twice. The two who hold the ♣ queens are Re; you find out
 * who's with you as the queens fall. Tap a card to lift it, again (or Play) to play it.
 */
export function DoppelkopfApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<dk.DoppelLevel>(() => getSettings().botLevel as dk.DoppelLevel);
  const [deals, setDeals] = useState(8);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(doppelSeats, {
    title: "Doppelkopf",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Deals" value={o.deals ?? 8} onChange={(n) => set({ deals: n })} options={DOPPEL_DEALS.map((n) => ({ value: n, label: `${n} deals` }))} />,
    summary: (o) => `${o.deals ?? 8} deals`,
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const NAMES = online ? table.together.names : LOCAL_NAMES;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [lifted, setLifted] = useState<number | null>(null);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  const finished = !!game && !!game.result && game.dealNo >= game.deals;
  const localFinished = !!localGame && !!localGame.result && localGame.dealNo >= localGame.deals;
  useEffect(() => onResumable?.((localGame !== null && !localFinished) || online), [localGame, localFinished, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  const d = game?.deal ?? null;
  const pause = useTrickPause(d?.lastTrick ?? null);
  useEffect(() => {
    if (online || !active || view !== "table" || !d || pause || d.phase !== "play" || d.turn === 0) return;
    const id = setTimeout(() => {
      setGame((g) => {
        if (!g || g.deal.phase !== "play" || g.deal.turn === 0) return g;
        clack("place");
        return settle({ ...g, deal: dk.playDoppel(g.deal, dk.doppelBotPlay(g.deal, g.level, rng)) });
      });
    }, 650);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, d, pause]);

  useEffect(() => {
    if (d?.phase === "done") chime();
  }, [d?.phase]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const leaveTable = () => {
    table.leave();
    setLifted(null);
    setView("setup");
  };
  const start = () => {
    setGame({ deal: dk.dealDoppel(3, rng), level, totals: [0, 0, 0, 0], deals, dealNo: 1, result: null });
    setLifted(null);
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !d) {
    return (
      <>
        <GameMenu
          label="Doppelkopf"
          glyph={GLYPH}
          title="Doppelkopf"
          tagline="Re gegen Kontra · 240 points in the deck"
          primary={table.modeChoice}
          startLabel="Start Game"
          onStart={table.mode === "together" ? table.openLobby : start}
          onResume={localGame && !localFinished && table.mode === "local" ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        >
          {table.mode === "local" && (
            <>
              <MenuChoice<number> label="Deals" value={deals} onChange={setDeals} options={DOPPEL_DEALS.map((n) => ({ value: n, label: `${n} deals` }))} />
              <MenuChoice<dk.DoppelLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How Doppelkopf plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Forty-eight cards — two each of 9, 10, J, Q, K, A — twelve each. Whoever holds a ♣ queen is Re; the other two are Kontra. Hold both and you play alone.",
                "Trumps, high to low: ♥10, the queens ♣ ♠ ♥ ♦, the jacks ♣ ♠ ♥ ♦, then ♦ A 10 K 9. Plain suits: ♣ and ♠ A 10 K 9, ♥ A K 9.",
                "Follow suit (trumps are one suit) if you can. Of two equal cards, the first played wins.",
                "Card points: ace 11, ten 10, king 4, queen 3, jack 2 — 240 in all. Re needs 121; Kontra wins with 120.",
                "The winners score 1, plus 1 each for holding the losers under 90, 60 and 30, for a schwarz, and for beating Re. Extras: a trick of 40+ (Doppelkopf), catching a fox (♦A), and Charlie (♣J takes the last trick). A soloist scores triple.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const mine = d.hands[0]!;
  const yourTurn = d.phase === "play" && d.turn === 0 && !pause && linked;
  const playable = yourTurn ? dk.doppelPlayable(d) : [];
  const muted = new Set(yourTurn ? mine.filter((c) => !playable.some((p) => p.id === c.id)).map((c) => c.id) : []);
  const myTeam = dk.solo(d) && dk.isRe(d, 0) ? "solo" : dk.isRe(d, 0) ? "Re" : "Kontra";
  const known = (s: number) => (d.revealed.includes(s) ? " · Re" : d.phase === "done" ? (dk.isRe(d, s) ? " · Re" : " · Kontra") : "");
  const points = (s: number) => d.won[s]!.flat().reduce((n, p) => n + dk.cardPoints(p.card), 0);
  const play = (card: SuitCard) => {
    if (online) table.act(`play ${card.id}`);
    else setGame((g) => (g ? settle({ ...g, deal: dk.playDoppel(g.deal, card) }) : g));
    setLifted(null);
    setNote(null);
    clack("place");
    haptic(8);
  };
  const tap = (card: SuitCard) => {
    if (!playable.some((c) => c.id === card.id)) return;
    if (lifted === card.id) play(card);
    else setLifted(card.id);
  };
  const shownTrick = d.trick.length === 0 && pause && d.lastTrick ? d.lastTrick : d.trick;
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (d.phase === "done") return "All twelve tricks are played.";
    if (pause && d.lastTrick) {
      const w = dk.doppelTrickWinner(d.lastTrick);
      return `${NAMES[w]} ${w === 0 ? "take" : "takes"} the trick (${d.lastTrick.reduce((n, p) => n + dk.cardPoints(p.card), 0)}).`;
    }
    if (d.turn === 0) return d.trick.length ? "Your card." : "Your lead.";
    return `${NAMES[d.turn]} to play.`;
  })();

  return (
    <>
      <CardStage label="Doppelkopf">
        {(L) => {
          const card = L.tableCard;
          const handW = L.handCard(Math.max(mine.length, 9));
          const panel = (
            <>
              <InfoCard label={`Deal ${game.dealNo} of ${game.deals} · you're ${myTeam}`} live compact={L.compact}>
                <span>{status}</span>
                {note && <Note>{note}</Note>}
              </InfoCard>
              <ButtonRow compact={L.compact}>
                {!online && (
                  <TableButton
                    onClick={() => {
                      const c = dk.doppelBotPlay(d, 3, rng);
                      setLifted(c.id);
                      setNote(`The coach would play the ${cardName(c)}.`);
                    }}
                    disabled={!yourTurn}
                  >
                    Coach
                  </TableButton>
                )}
                <TableButton
                  gold
                  onClick={() => {
                    const c = mine.find((x) => x.id === lifted);
                    if (c) play(c);
                  }}
                  disabled={lifted === null || !yourTurn || !playable.some((c) => c.id === lifted)}
                >
                  Play
                </TableButton>
              </ButtonRow>
              <TableLinks
                bubbleTitle="Doppelkopf"
                links={
                  online
                    ? [
                        { label: "Leave table", onClick: leaveTable },
                        { label: "Deck", onClick: () => setDeck(true) },
                      ]
                    : [
                        { label: "Menu", onClick: () => setView("setup") },
                        { label: "Deck", onClick: () => setDeck(true) },
                        { label: "Game Hall", onClick: onExit },
                      ]
                }
              />
            </>
          );
          return (
            <CardTableLayout
              layout={L}
              coin={<MenuCoin glyph={GLYPH} label="Doppelkopf menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={[1, 2, 3].map((s) => (
                <OppChip
                  key={s}
                  name={`${NAMES[s]}${known(s)}`}
                  sub={`${points(s)} pts · ${game.totals[s]} total`}
                  cards={d.hands[s]!.length}
                  back={cardBack}
                  active={d.turn === s && d.phase === "play"}
                  label={`${NAMES[s]}${known(s)}: ${points(s)} card points, ${game.totals[s]} in total`}
                />
              ))}
              middle={<TrickArea cardWidth={card} back={cardBack} plays={shownTrick.map((p) => ({ seat: SEATS[p.seat]!, card: p.card }))} />}
              hand={
                <CardFan cards={mine} cardWidth={handW} maxWidth={L.width} selected={lifted === null ? undefined : new Set([lifted])} muted={muted} onPick={tap} back={cardBack} label="Your hand" />
              }
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={`${online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"} · ${myTeam}`}
                  sub={`${points(0)} pts · ${game.totals[0]} total`}
                  active={yourTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {d.phase === "done" && game.result && !pause && (
        <Panel
          label={finished ? "Game over" : "Deal over"}
          glyph={GLYPH}
          title={
            finished
              ? (() => {
                  const top = Math.max(...game.totals);
                  const w = NAMES.filter((_, i) => game.totals[i] === top);
                  return w.length > 1 ? `A tie: ${w.join(" and ")}` : w[0] === "You" ? "You win!" : `${w[0]} wins`;
                })()
              : `${game.result.reWon ? "Re" : "Kontra"} wins, ${game.result.reWon ? game.result.rePoints : 240 - game.result.rePoints} to ${game.result.reWon ? 240 - game.result.rePoints : game.result.rePoints}`
          }
          subtitle={`${game.result.lines.join(" · ")} — ${NAMES.map((n, i) => `${n} ${game.result!.delta[i]! > 0 ? "+" : ""}${game.result!.delta[i]}`).join(", ")}`}
          actions={
            finished ? (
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
                  else setGame((g) => (g ? { ...g, dealNo: g.dealNo + 1, result: null, deal: dk.dealDoppel((g.deal.dealer + 1) % 4, rng) } : g));
                  setLifted(null);
                  setNote(null);
                }}
              >
                Next deal
              </PanelButton>
            )
          }
        >
          <p style={{ margin: "0 0 6px", fontSize: 14, opacity: 0.85 }}>
            Re: {d.re.map((s) => NAMES[s]).join(" and ")}. Totals: {NAMES.map((n, i) => `${n} ${game.totals[i]}`).join(" · ")}
          </p>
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
      {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
    </>
  );
}

function settle(g: Game): Game {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = dk.doppelResult(g.deal);
  return { ...g, result, totals: g.totals.map((t, i) => t + result.delta[i]!) };
}
