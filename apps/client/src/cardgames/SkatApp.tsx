import { useCallback, useEffect, useState } from "react";
import { skat as sk } from "@ourjong/cardgames";
import type { Suit, SuitCard } from "@ourjong/cards";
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
import { OFFIZIERS_DEALS, SKAT_DEALS, gameAction, offiziersSeats, skatSeats } from "@ourjong/seats";
import { RECONNECTING } from "../ui/duel/together";
import { OffiziersTable, newOffiziersGame, offiziersFinished } from "./OffiziersTable";
import type { OffiziersGame } from "./OffiziersTable";

const GLYPH = "♦";
const LOCAL_NAMES = ["You", "Left", "Right"];
const SEATS: TrickSeat[] = ["south", "west", "east"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;
const SUIT_NAMES: Record<Suit, string> = { diamonds: "Diamonds ♦", hearts: "Hearts ♥", spades: "Spades ♠", clubs: "Clubs ♣" };

const OFFIZIERS_RULES = [
  "Skat for two (also called Kutscherskat). Each player gets eight piles on the table: a card face down with one face up on top. Nobody holds a hand.",
  "After the first four face-up cards each, forehand (the player not dealing) names trump: a suit, with the jacks on top as in skat, or a grand (jacks only). The dealer may answer Kontra, doubling the stakes.",
  "Forehand leads. Play the top card of any pile; the card under it then turns up. Follow suit if one of your face-up cards can.",
  "Card points: ace 11, ten 10, king 4, queen 3, jack 2 — 120 in all. The declarer needs 61.",
  "The winner scores the game's base (♦ 9, ♥ 10, ♠ 11, ♣ 12, grand 24), times 2 for schneider (90) or 3 for schwarz, doubled after a Kontra.",
];

export const gameName = (g: sk.SkatGame | null, hand = false) =>
  !g ? "" : `${g.kind === "suit" ? SUIT_NAMES[g.suit] : g.kind === "grand" ? "Grand" : g.ouvert ? "Null ouvert" : "Null"}${hand ? " hand" : ""}`;

interface Game {
  readonly deal: sk.SkatDeal;
  readonly totals: readonly number[];
  readonly dealNo: number;
  readonly deals: number;
  readonly level: sk.SkatLevel;
  readonly result: sk.SkatResult | null;
}

/**
 * Skat for three: you and two bots. Bid (or pass), take the skat and put two away, declare, then
 * play ten tricks. Tap a card to lift it, tap again (or Play) to play it.
 */
export function SkatApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<sk.SkatLevel>(() => getSettings().botLevel as sk.SkatLevel);
  const [deals, setDeals] = useState(9);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(skatSeats, {
    title: "Skat",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Deals" value={o.deals ?? 9} onChange={(n) => set({ deals: n })} options={SKAT_DEALS.map((n) => ({ value: n, label: `${n}` }))} />,
    summary: (o) => `${o.deals ?? 9} deals for three`,
  });
  const offNet = useSeatPlay(offiziersSeats, {
    title: "Offiziersskat",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Deals" value={o.deals ?? 8} onChange={(n) => set({ deals: n })} options={OFFIZIERS_DEALS.map((n) => ({ value: n, label: `${n}` }))} />,
    summary: (o) => `${o.deals ?? 8} deals for two · eight piles each`,
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const NAMES = online ? table.together.names : LOCAL_NAMES;
  const linked = !online || table.together.connected;
  const [players, setPlayers] = useState<2 | 3>(3);
  const [duel, setDuel] = useState<OffiziersGame | null>(null);
  const [view, setView] = useState<"setup" | "table" | "duel">("setup");
  const [lifted, setLifted] = useState<ReadonlySet<number>>(new Set());
  const [pause, setPause] = useState(false);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  const finished = game ? game.dealNo >= game.deals && (game.deal.phase === "done" || game.deal.phase === "passed") : false;
  const localFinished = localGame ? localGame.dealNo >= localGame.deals && (localGame.deal.phase === "done" || localGame.deal.phase === "passed") : false;
  const duelLive = !!duel && !offiziersFinished(duel);
  useEffect(() => onResumable?.((localGame !== null && !localFinished) || duelLive || online || offNet.online), [localGame, localFinished, duelLive, online, offNet.online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);
  const updateDuel = useCallback((f: (g: OffiziersGame | null) => OffiziersGame | null) => setDuel(f), []);

  const d = game?.deal ?? null;
  const last = d?.lastTrick ? JSON.stringify(d.lastTrick) : "";
  useEffect(() => {
    if (!last) return;
    setPause(true);
    const id = setTimeout(() => setPause(false), 1100);
    return () => clearTimeout(id);
  }, [last]);

  // Whose move it is: the auction's turn while bidding, the declarer's while it takes the skat.
  const actor = !d ? 0 : d.phase === "bid" ? sk.auctionTurn(d) : d.phase === "skat" || d.phase === "discard" || d.phase === "declare" ? d.declarer! : d.turn;
  useEffect(() => {
    if (online || !active || view !== "table" || !game || !d || pause || actor === 0 || d.phase === "done" || d.phase === "passed") return;
    const id = setTimeout(
      () => {
        setGame((g) => {
          if (!g) return g;
          const x = g.deal;
          let deal = x;
          if (x.phase === "bid") {
            const c = sk.skatBotBid(x, g.level);
            deal = c === "bid" ? sk.bidUp(x) : c === "hold" ? sk.hold(x) : sk.passBid(x);
          } else if (x.phase === "skat") {
            const plan = sk.skatBotDeclare(x, g.level);
            deal = sk.takeSkat(x, plan.pickUp);
            if (deal.phase === "discard") deal = sk.putAway(deal, plan.discard!);
            deal = sk.declare(deal, plan.game);
          } else if (x.phase === "play") {
            deal = sk.skatPlay(x, sk.skatBotPlay(x, g.level, rng));
            clack("place");
          }
          return settle({ ...g, deal });
        });
      },
      d.phase === "bid" ? 650 : 650,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, d, pause, actor]);

  useEffect(() => {
    if (d?.phase === "done") chime();
  }, [d?.phase]);

  if (!active) return null;
  if (table.lobby) return table.lobby;
  if (offNet.lobby) return offNet.lobby;
  if (offNet.online && offNet.together.view)
    return (
      <OffiziersTable
        game={offNet.together.view}
        setGame={() => {}}
        active={active}
        onMenu={() => {
          offNet.leave();
          setView("setup");
        }}
        onExit={onExit}
        onAgain={() => {}}
        net={{ act: offNet.act, linked: offNet.together.connected, isHost: offNet.together.isHost, again: offNet.together.net.again }}
        rival={offNet.together.names[1]}
      />
    );

  const leaveTable = () => {
    table.leave();
    setLifted(new Set());
    setView("setup");
  };
  const start = () => {
    if (players === 2) {
      setDuel(newOffiziersGame(level, deals));
      setView("duel");
      return;
    }
    setGame({ deal: sk.dealSkat(2, rng), totals: [0, 0, 0], dealNo: 1, deals, level, result: null });
    setLifted(new Set());
    setNote(null);
    setView("table");
  };

  if (view === "duel" && duel)
    return <OffiziersTable game={duel} setGame={updateDuel} active={active} onMenu={() => setView("setup")} onExit={onExit} onAgain={() => setDuel(newOffiziersGame(duel.level, duel.deals))} />;

  if (((view === "setup" || view === "duel") && !online) || !game || !d) {
    return (
      <>
        <GameMenu
          label="Skat"
          glyph={GLYPH}
          title={players === 2 ? "Offiziersskat" : "Skat"}
          tagline={players === 2 ? `${deals} deals for two · eight piles each` : `${deals} deals for three`}
          primary={
            <MenuChoice<2 | 3>
              label="Players"
              showLabel={false}
              value={players}
              onChange={(p) => {
                setPlayers(p);
                setDeals(p === 2 ? 8 : 9);
              }}
              options={[
                { value: 3, label: "Skat", hint: "Three players" },
                { value: 2, label: "Offiziersskat", hint: "Two players: piles on the table" },
              ]}
            />
          }
          startLabel="Start Game"
          onStart={table.mode === "together" ? (players === 3 ? table.openLobby : offNet.openLobby) : start}
          onResume={players === 2 ? (duelLive ? () => setView("duel") : null) : localGame && !localFinished && table.mode === "local" ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        >
          {table.modeChoice}
          {table.mode === "local" && (
            <>
              <MenuChoice<number> label="Deals" value={deals} onChange={setDeals} options={(players === 2 ? [4, 8, 16] : [3, 9, 18]).map((n) => ({ value: n, label: `${n}` }))} />
              <MenuChoice<sk.SkatLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel
            label={players === 2 ? "How Offiziersskat plays" : "How Skat plays"}
            glyph={GLYPH}
            title="How it plays"
            onDismiss={() => setRules(false)}
            actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}
          >
            <RuleList
              items={
                players === 2
                  ? OFFIZIERS_RULES
                  : [
                      "Thirty-two cards, ten each and two face down (the skat). One player — the declarer — plays against the other two.",
                      "The auction: bid game values (18, 20, 22, 23, 24…) or pass; the one who bids highest declares. Bid only what your game is worth.",
                      "The declarer may pick up the skat and put two cards away, then names the game: a suit (♦ 9, ♥ 10, ♠ 11, ♣ 12), Grand (24: only jacks trump) or Null (23: take no trick at all).",
                      "The four jacks are the highest trumps (♣ ♠ ♥ ♦), then A 10 K Q 9 8 7 of the trump suit. Follow suit; the jacks belong to the trumps.",
                      "Card points: ace 11, ten 10, king 4, queen 3, jack 2 — 120 in all. The declarer needs 61, counting the skat.",
                      "A game's worth is its base times (matadors + 1, + hand, + schneider at 90, + schwarz for every trick). Matadors are the top trumps you hold — or lack — in a run from the ♣ jack. Won: plus the worth. Lost: minus twice it.",
                    ]
              }
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const mine = d.hands[0]!;
  const youDeclare = d.declarer === 0;
  const yourPlay = d.phase === "play" && d.turn === 0 && !pause && linked;
  const playable = yourPlay ? sk.skatPlayable(d) : [];
  const muted = new Set(yourPlay ? mine.filter((c) => !playable.some((p) => p.id === c.id)).map((c) => c.id) : []);
  const update = (f: (x: sk.SkatDeal) => sk.SkatDeal, action: string) => {
    if (online) table.act(action);
    else setGame((g) => (g ? settle({ ...g, deal: f(g.deal) }) : g));
    setNote(null);
  };
  const playCard = (card: SuitCard) => {
    update((x) => sk.skatPlay(x, card), `play ${card.id}`);
    setLifted(new Set());
    clack("place");
    haptic(8);
  };
  const tap = (card: SuitCard) => {
    if (d.phase === "discard" && youDeclare) {
      setLifted((now) => {
        const next = new Set(now);
        if (!next.delete(card.id)) {
          if (next.size >= 2) return now;
          next.add(card.id);
        }
        return next;
      });
      return;
    }
    if (!playable.some((c) => c.id === card.id)) return;
    if (lifted.has(card.id)) playCard(card);
    else setLifted(new Set([card.id]));
  };
  const a = d.auction;
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (d.phase === "passed") return "Everyone passed: the cards are dealt again.";
    if (d.phase === "bid") {
      if (actor !== 0) return `${NAMES[actor]} ${a.waiting === "asker" ? "is bidding" : "is answering"}… (${a.value || "no bid yet"})`;
      if (a.stage === 3) return "Nobody bid. Play at 18?";
      return a.waiting === "asker" ? `Bid ${sk.nextBid(a.value)} to ${NAMES[a.listener]}, or pass.` : `${NAMES[a.asker]} bids ${a.value}. Hold it?`;
    }
    if (d.phase === "skat") return youDeclare ? `You won the auction at ${d.bid}. Pick up the skat, or play from hand?` : `${NAMES[d.declarer!]} won the auction at ${d.bid}…`;
    if (d.phase === "discard") return "Put two cards away (they count for you).";
    if (d.phase === "declare") return youDeclare ? `Name your game (bid ${d.bid}).` : "";
    if (d.phase === "done") return "The deal is over.";
    const g = `${NAMES[d.declarer!]} ${d.declarer === 0 ? "play" : "plays"} ${gameName(d.game, d.hand)} at ${d.bid}.`;
    if (pause && d.lastTrick) return `${g} ${NAMES[sk.skatTrickWinner(d.lastTrick, d.game!)]} took the trick.`;
    return `${g} ${d.turn === 0 ? "Your card." : `${NAMES[d.turn]} to play.`}`;
  })();
  const shownTrick = d.trick.length === 0 && pause && d.lastTrick ? d.lastTrick : d.trick;
  const pointsOf = (seat: number) => d.won[seat]!.reduce((n, c) => n + sk.cardPoints(c), 0);
  const role = (seat: number) =>
    d.declarer === null ? (seat === sk.forehand(d.dealer) ? "forehand" : seat === sk.middlehand(d.dealer) ? "middlehand" : "rearhand") : seat === d.declarer ? "declarer" : "defends";

  const buttons = (() => {
    if (d.phase === "bid" && actor === 0) {
      if (a.stage === 3)
        return (
          <ButtonRow>
            <TableButton onClick={() => update(sk.passBid, "pass")}>Pass</TableButton>
            <TableButton gold onClick={() => update(sk.hold, "hold")}>
              Play at 18
            </TableButton>
          </ButtonRow>
        );
      const best = sk.bestGame(mine, 3);
      return (
        <>
          <p style={{ margin: 0, fontSize: 14, color: "var(--th-gold-soft, #ffe3a1)", textAlign: "center" }}>
            {best ? `Your best game looks like ${gameName(best.game)}, worth ${best.value}.` : "Nothing in this hand looks worth bidding."}
          </p>
          <ButtonRow>
            <TableButton onClick={() => update(sk.passBid, "pass")}>Pass</TableButton>
            {a.waiting === "asker" ? (
              <TableButton gold onClick={() => update((x) => sk.bidUp(x), "bid")}>
                Bid {sk.nextBid(a.value)}
              </TableButton>
            ) : (
              <TableButton gold onClick={() => update(sk.hold, "hold")}>
                Hold {a.value}
              </TableButton>
            )}
          </ButtonRow>
        </>
      );
    }
    if (d.phase === "skat" && youDeclare)
      return (
        <ButtonRow>
          <TableButton onClick={() => update((x) => sk.takeSkat(x, false), "hand")}>Play from hand</TableButton>
          <TableButton gold onClick={() => update((x) => sk.takeSkat(x, true), "take")}>
            Pick up the skat
          </TableButton>
        </ButtonRow>
      );
    if (d.phase === "discard" && youDeclare)
      return (
        <ButtonRow>
          <TableButton
            gold
            disabled={lifted.size !== 2}
            onClick={() => {
              const away = mine.filter((c) => lifted.has(c.id));
              update((x) => sk.putAway(x, away), `discard ${away.map((c) => c.id).join(" ")}`);
              setLifted(new Set());
            }}
          >
            Put away {lifted.size}/2
          </TableButton>
        </ButtonRow>
      );
    if (d.phase === "declare" && youDeclare) {
      const games: sk.SkatGame[] = [
        { kind: "suit", suit: "diamonds" },
        { kind: "suit", suit: "hearts" },
        { kind: "suit", suit: "spades" },
        { kind: "suit", suit: "clubs" },
        { kind: "grand" },
        { kind: "null", ouvert: false },
        { kind: "null", ouvert: true },
      ];
      const twelve = [...mine, ...d.discard];
      return (
        <div role="group" aria-label="Declare a game" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 6 }}>
          {games.map((g) => {
            const m = sk.matadors(twelve, g);
            const worth = g.kind === "null" ? sk.baseValue(g, d.hand) : sk.baseValue(g, d.hand) * (m + 1 + (d.hand ? 1 : 0));
            return (
              <TableButton key={gameName(g)} gold={worth >= d.bid} onClick={() => update((x) => sk.declare(x, g), `declare ${gameAction(g)}`)} label={`${gameName(g)}, worth ${worth}`}>
                {gameName(g)} · {worth}
              </TableButton>
            );
          })}
        </div>
      );
    }
    return (
      <ButtonRow>
        {!online && (
          <TableButton
            onClick={() => {
              const c = sk.skatBotPlay(d, 3, rng);
              setLifted(new Set([c.id]));
              setNote(`The coach would play the ${cardName(c)}.`);
            }}
            disabled={!yourPlay}
          >
            Coach
          </TableButton>
        )}
        <TableButton
          gold
          disabled={!yourPlay || lifted.size !== 1}
          onClick={() => {
            const c = mine.find((x) => lifted.has(x.id));
            if (c) playCard(c);
          }}
        >
          Play
        </TableButton>
      </ButtonRow>
    );
  })();

  return (
    <>
      <CardStage label="Skat">
        {(L) => {
          const card = L.tableCard;
          const handW = L.handCard(Math.max(mine.length, 8));
          const middle =
            d.phase === "play" || d.phase === "done" ? (
              <TrickArea cardWidth={card} back={cardBack} plays={shownTrick.map((p) => ({ seat: SEATS[p.seat]!, card: p.card }))} />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                <CardFan cards={d.phase === "skat" || d.phase === "bid" ? d.skat : []} faceDown cardWidth={card} maxWidth={card * 2.4} back={cardBack} label="The skat" />
                <span style={{ fontSize: 14, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.65)" }}>
                  {d.phase === "bid" ? `The skat · bid ${a.value || "–"}` : d.phase === "skat" ? "The skat" : ""}
                </span>
              </div>
            );
          const panel = (
            <>
              <InfoCard label="Table" live compact={L.compact}>
                <span>{status}</span>
                {note && (
                  <p role="status" style={{ margin: "6px 0 0", color: "var(--th-gold-soft, #ffe3a1)" }}>
                    {note}
                  </p>
                )}
              </InfoCard>
              {buttons}
              <TableLinks
                bubbleTitle="Skat"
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
              coin={<MenuCoin glyph={GLYPH} label="Skat menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={[1, 2].map((s) => (
                <OppChip
                  key={s}
                  name={NAMES[s]!}
                  sub={`${role(s)} · ${d.phase === "play" || d.phase === "done" ? `${pointsOf(s)} pts · ` : ""}${game.totals[s]}`}
                  cards={d.hands[s]!.length}
                  back={cardBack}
                  active={actor === s && d.phase !== "done" && d.phase !== "passed"}
                />
              ))}
              middle={middle}
              hand={<CardFan cards={mine} cardWidth={handW} maxWidth={L.width} selected={lifted} muted={muted} onPick={tap} back={cardBack} label="Your hand" />}
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}
                  sub={`${role(0)} · ${d.phase === "play" || d.phase === "done" ? `${pointsOf(0)} pts · ` : ""}${game.totals[0]} · deal ${game.dealNo} of ${game.deals}`}
                  active={actor === 0 && d.phase !== "done"}
                />
              }
            />
          );
        }}
      </CardStage>
      {(d.phase === "done" || d.phase === "passed") && !pause && (
        <Panel
          label={finished ? "Game over" : "Deal over"}
          glyph={GLYPH}
          title={
            finished
              ? finalTitle(game.totals, NAMES)
              : d.phase === "passed"
                ? "Passed in"
                : `${NAMES[d.declarer!]} ${game.result?.won ? (d.declarer === 0 ? "win" : "wins") : d.declarer === 0 ? "lose" : "loses"} ${gameName(d.game, d.hand)}`
          }
          subtitle={
            d.phase === "passed" || !game.result
              ? "Nobody bid: a new deal."
              : `${game.result.points} card points${game.result.overbid ? ` · overbid (${d.bid})` : ""}${d.game!.kind !== "null" ? ` · ${game.result.matadors} matador${game.result.matadors === 1 ? "" : "s"}${game.result.schneider ? " · schneider" : ""}${game.result.schwarz ? " · schwarz" : ""}` : ""} · ${game.result.score > 0 ? "+" : ""}${game.result.score}`
          }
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
                  else setGame((g) => (g ? { ...g, deal: sk.dealSkat((g.deal.dealer + 1) % 3, rng), dealNo: g.dealNo + 1, result: null } : g));
                  setLifted(new Set());
                }}
              >
                Next deal
              </PanelButton>
            )
          }
        >
          <p style={{ margin: "0 0 8px", textAlign: "center" }}>Scores: {game.totals.map((s, i) => `${NAMES[i]} ${s}`).join(" · ")}</p>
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
  const result = sk.skatResult(g.deal);
  return { ...g, result, totals: g.totals.map((t, i) => (i === g.deal.declarer ? t + result.score : t)) };
}

function finalTitle(totals: readonly number[], names: readonly string[]): string {
  const best = Math.max(...totals);
  const winners = totals.map((t, i) => (t === best ? names[i] : null)).filter(Boolean);
  return winners.length > 1 ? `A tie: ${winners.join(" and ")}` : winners[0] === "You" ? "You win!" : `${winners[0]} wins`;
}
