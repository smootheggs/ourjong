import { useEffect, useState } from "react";
import { spades as sp } from "@ourjong/cardgames";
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
import { SPADES_TARGETS, spadesSeats } from "@ourjong/seats";
import { useSeatPlay } from "../ui/seats/together";
import { RECONNECTING } from "../ui/duel/together";

const GLYPH = "♠";
const LOCAL_NAMES = ["You", "West", "Partner", "East"];
const SEATS: TrickSeat[] = ["south", "west", "north", "east"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;

interface Game {
  readonly deal: sp.SpadesDeal;
  readonly scores: readonly sp.TeamScore[];
  readonly target: number;
  readonly level: sp.SpadesLevel;
  readonly lines: readonly string[][] | null;
  readonly winner: number | null;
}

/**
 * Spades: you and your partner (across) against two bots. Bid, then play: tap a card to lift it,
 * tap again (or Play) to play it. Spades can't be led until one has been played.
 */
export function SpadesApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<sp.SpadesLevel>(() => getSettings().botLevel as sp.SpadesLevel);
  const [target, setTarget] = useState(300);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(spadesSeats, {
    title: "Spades",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Game to" value={o.target ?? 300} onChange={(n) => set({ target: n })} options={SPADES_TARGETS.map((n) => ({ value: n, label: `To ${n}` }))} />,
    summary: (o) => `Game to ${o.target ?? 300} · you sit across from your partner`,
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const NAMES = online ? table.together.names : LOCAL_NAMES;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [lifted, setLifted] = useState<number | null>(null);
  const [pause, setPause] = useState(false);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  useEffect(() => onResumable?.((localGame !== null && localGame.winner === null) || online), [localGame, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  const d = game?.deal ?? null;
  // The coach's bid for you, worked out once (the bid row lights it up, the card says it).
  const coachBid = !online && d && d.phase === "bid" && d.turn === 0 ? sp.spadesBotBid(d, 3) : null;
  // After each trick, leave it on the table for a moment.
  const last = d?.lastTrick ? JSON.stringify(d.lastTrick) : "";
  useEffect(() => {
    if (!last) return;
    setPause(true);
    const id = setTimeout(() => setPause(false), 1100);
    return () => clearTimeout(id);
  }, [last]);

  useEffect(() => {
    if (online || !active || view !== "table" || !game || !d || pause || d.turn === 0 || d.phase === "done") return;
    const id = setTimeout(
      () => {
        setGame((g) => {
          if (!g || g.deal.turn === 0 || g.deal.phase === "done") return g;
          const deal = g.deal.phase === "bid" ? sp.bid(g.deal, sp.spadesBotBid(g.deal, g.level)) : sp.playCard(g.deal, sp.spadesBotPlay(g.deal, g.level, rng));
          if (g.deal.phase === "play") clack("place");
          return settle({ ...g, deal });
        });
      },
      d.phase === "bid" ? 550 : 650,
    );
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
    setGame({
      deal: sp.dealSpades(3, rng),
      scores: [
        { points: 0, bags: 0 },
        { points: 0, bags: 0 },
      ],
      target,
      level,
      lines: null,
      winner: null,
    });
    setLifted(null);
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !d) {
    return (
      <>
        <GameMenu
          label="Spades"
          glyph={GLYPH}
          title="Spades"
          tagline={table.mode === "together" ? "Four seats across devices; bots fill the rest" : `First side to ${target}`}
          primary={table.modeChoice}
          startLabel="Start Game"
          onStart={table.mode === "together" ? table.openLobby : start}
          onResume={localGame && localGame.winner === null && table.mode === "local" ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        >
          {table.mode === "local" && (
            <>
              <MenuChoice<number> label="Game to" value={target} onChange={setTarget} options={SPADES_TARGETS.map((n) => ({ value: n, label: `To ${n}` }))} />
              <MenuChoice<sp.SpadesLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How Spades plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "You and your partner (across the table) play against East and West. Thirteen cards each.",
                "Everyone bids the tricks they expect to take; your side's bids add up. Nil (0) bets you take none at all.",
                "Follow suit if you can; otherwise play anything. Spades are always trump, and can't be led until one has been played.",
                "Make your side's bid: 10 a trick bid, plus 1 for each extra trick (a bag). Fall short: lose 10 a trick bid. Every ten bags cost 100.",
                "A nil made scores 100; broken, it loses 100. First side to the target wins.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const mine = d.hands[0]!;
  const yourTurn = d.turn === 0 && !pause && linked;
  const playable = d.phase === "play" && yourTurn ? sp.playable(d) : [];
  const muted = new Set(d.phase === "play" && yourTurn ? mine.filter((c) => !playable.some((p) => p.id === c.id)).map((c) => c.id) : []);
  const play = (card: SuitCard) => {
    if (online) table.act(`play ${card.id}`);
    else setGame((g) => (g ? settle({ ...g, deal: sp.playCard(g.deal, card) }) : g));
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
  const shownTrick = d.trick.plays.length === 0 && pause && d.lastTrick ? d.lastTrick : d.trick;
  const bidText = (s: number) => (d.bids[s] === null ? "bidding…" : d.bids[s] === 0 ? "nil" : `bid ${d.bids[s]}`);
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (d.phase === "bid") return d.turn === 0 ? "Your bid: how many tricks will you take?" : `${NAMES[d.turn]} is bidding…`;
    if (d.phase === "done") return "The deal is over.";
    if (pause && d.lastTrick) return `${NAMES[sp.trickWinner(d.lastTrick)]} ${sp.trickWinner(d.lastTrick) === 0 ? "take" : "takes"} the trick.`;
    if (d.turn === 0) return d.trick.plays.length === 0 ? `Your lead${d.spadesBroken ? "" : " (spades not broken yet)"}.` : "Your card.";
    return `${NAMES[d.turn]} to play.`;
  })();
  const us = game.scores[0]!;
  const them = game.scores[1]!;

  return (
    <>
      <CardStage label="Spades">
        {(L) => {
          const card = L.tableCard;
          const handW = L.handCard(Math.max(mine.length, 8));
          const middle = <TrickArea cardWidth={card} back={cardBack} plays={shownTrick.plays.map((p) => ({ seat: SEATS[p.seat]!, card: p.card }))} />;
          const bidButtons =
            d.phase === "bid" && d.turn === 0 && linked ? (
              <div role="radiogroup" aria-label="Your bid" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
                {Array.from({ length: 14 }, (_, n) => (
                  <button
                    key={n}
                    type="button"
                    className="ojk-btn"
                    aria-label={n === 0 ? "Bid nil" : `Bid ${n}`}
                    onClick={() => {
                      if (online) table.act(`bid ${n}`);
                      else setGame((g) => (g ? { ...g, deal: sp.bid(g.deal, n) } : g));
                      setNote(null);
                    }}
                    style={{
                      height: 40,
                      borderRadius: 10,
                      border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.2)",
                      background: n === coachBid ? "linear-gradient(180deg,#ffd978,#e0a326)" : "var(--th-glass, rgba(10, 28, 22, 0.78))",
                      color: n === coachBid ? "#2a1a08" : "inherit",
                      fontWeight: 700,
                      fontSize: 15,
                      cursor: "pointer",
                    }}
                  >
                    {n === 0 ? "Nil" : n}
                  </button>
                ))}
              </div>
            ) : null;
          const panel = (
            <>
              <InfoCard label="Table" live compact={L.compact}>
                <span>{status}</span>
                {d.phase === "bid" && d.turn === 0 && !online && (
                  <p style={{ margin: "6px 0 0", fontSize: 14, color: "var(--th-gold-soft, #ffe3a1)" }}>The coach would bid {coachBid || "nil"} (lit up below).</p>
                )}
                {note && (
                  <p role="status" style={{ margin: "6px 0 0", color: "var(--th-gold-soft, #ffe3a1)" }}>
                    {note}
                  </p>
                )}
              </InfoCard>
              {bidButtons ?? (
                <ButtonRow compact={L.compact}>
                  {!online && (
                    <TableButton
                      onClick={() => {
                        const c = sp.spadesBotPlay(d, 3, rng);
                        setLifted(c.id);
                        setNote(`The coach would play the ${cardName(c)}.`);
                      }}
                      disabled={d.phase !== "play" || !yourTurn}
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
                    disabled={lifted === null || !yourTurn}
                  >
                    Play
                  </TableButton>
                </ButtonRow>
              )}
              <TableLinks
                bubbleTitle="Spades"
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
              coin={<MenuCoin glyph={GLYPH} label="Spades menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={[1, 2, 3].map((s) => (
                <OppChip
                  key={s}
                  name={NAMES[s]!}
                  sub={`${bidText(s)} · ${d.tricks[s]} won`}
                  cards={d.hands[s]!.length}
                  back={cardBack}
                  active={d.turn === s && d.phase !== "done"}
                  label={`${NAMES[s]}: ${bidText(s)}, ${d.tricks[s]} tricks`}
                />
              ))}
              middle={middle}
              hand={
                <CardFan cards={mine} cardWidth={handW} maxWidth={L.width} selected={lifted === null ? undefined : new Set([lifted])} muted={muted} onPick={tap} back={cardBack} label="Your hand" />
              }
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}
                  sub={`${bidText(0)} · ${d.tricks[0]} won · Us ${us.points} (${us.bags} bags) · Them ${them.points}`}
                  active={d.turn === 0 && d.phase !== "done"}
                />
              }
            />
          );
        }}
      </CardStage>
      {d.phase === "done" && game.lines && !pause && (
        <Panel
          label={game.winner !== null ? "Game over" : "Deal over"}
          glyph={GLYPH}
          title={game.winner !== null ? (game.winner === 0 ? "You and your partner win!" : `${NAMES[1]} and ${NAMES[3]} win`) : `Us ${us.points} · Them ${them.points}`}
          subtitle={`Us: ${game.lines[0]!.join(", ") || "no change"} · Them: ${game.lines[1]!.join(", ") || "no change"}`}
          actions={
            game.winner !== null ? (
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
                  else setGame((g) => (g ? { ...g, deal: sp.dealSpades((g.deal.dealer + 1) % 4, rng), lines: null } : g));
                  setLifted(null);
                }}
              >
                Next deal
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
      {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
    </>
  );
}

function settle(g: Game): Game {
  if (g.deal.phase !== "done" || g.lines) return g;
  const { scores, lines } = sp.scoreSpades(g.deal, g.scores);
  return { ...g, scores, lines, winner: sp.spadesWinner(scores, g.target) };
}
