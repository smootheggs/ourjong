import { useEffect, useState } from "react";
import { euchre as eu } from "@ourjong/cardgames";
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
import { EUCHRE_TARGETS, euchreSeats } from "@ourjong/seats";
import { RECONNECTING } from "../ui/duel/together";
import { PlayingCard } from "../ui/cards/PlayingCard";
import { ChoiceButton, ChoiceRow, Note, SUIT_GLYPH, SUIT_WORD, suitColor, useTrickPause } from "./shared";

const GLYPH = "♣J";
const LOCAL_NAMES = ["You", "West", "Partner", "East"];
const SEATS: TrickSeat[] = ["south", "west", "north", "east"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;
const ALL_SUITS: Suit[] = ["spades", "hearts", "clubs", "diamonds"];

interface Game {
  readonly deal: eu.EuchreDeal;
  readonly score: readonly [number, number];
  readonly level: eu.EuchreLevel;
  readonly target: number;
  readonly result: eu.EuchreScore | null;
}

/**
 * Euchre: you and your partner (across) against two bots, first side to 10. Order the upcard up,
 * name trump, or go alone; then play your five cards.
 */
export function EuchreApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<eu.EuchreLevel>(() => getSettings().botLevel as eu.EuchreLevel);
  const [target, setTarget] = useState(10);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(euchreSeats, {
    title: "Euchre",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Game to" value={o.target ?? 10} onChange={(n) => set({ target: n })} options={EUCHRE_TARGETS.map((n) => ({ value: n, label: `To ${n}` }))} />,
    summary: (o) => `Game to ${o.target ?? 10} · you sit across from your partner`,
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const NAMES = online ? table.together.names : LOCAL_NAMES;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [lifted, setLifted] = useState<number | null>(null);
  const [alone, setAlone] = useState(false);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  const over = !!game && Math.max(...game.score) >= game.target;
  const localOver = !!localGame && Math.max(...localGame.score) >= localGame.target;
  useEffect(() => onResumable?.((localGame !== null && !localOver) || online), [localGame, localOver, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  const d = game?.deal ?? null;
  const pause = useTrickPause(d?.lastTrick ?? null);

  useEffect(() => {
    if (online || !active || view !== "table" || !d || pause || d.phase === "done") return;
    const botTurn = d.phase === "discard" ? d.dealer !== 0 : d.turn !== 0;
    if (!botTurn) return;
    const id = setTimeout(
      () => {
        setGame((g) => {
          if (!g) return g;
          const x = g.deal;
          let deal: eu.EuchreDeal;
          if (x.phase === "order" || x.phase === "name") {
            if (x.turn === 0) return g;
            const c = eu.euchreBotBid(x, g.level);
            deal = c.call === "pass" ? eu.passBid(x) : c.call === "order" ? eu.orderUp(x, c.alone) : eu.nameTrump(x, c.suit, c.alone);
          } else if (x.phase === "discard") {
            if (x.dealer === 0) return g;
            deal = eu.dealerDiscard(x, eu.euchreBotDiscard(x));
          } else if (x.phase === "play") {
            if (x.turn === 0) return g;
            deal = eu.playEuchre(x, eu.euchreBotPlay(x, g.level, rng));
            clack("place");
          } else return g;
          return settle({ ...g, deal });
        });
      },
      d.phase === "play" ? 650 : 750,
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
    setGame({ deal: eu.dealEuchre(3, rng), score: [0, 0], level, target, result: null });
    setLifted(null);
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !d) {
    return (
      <>
        <GameMenu
          label="Euchre"
          glyph={GLYPH}
          title="Euchre"
          tagline={`Bowers high · first side to ${target}`}
          primary={table.modeChoice}
          startLabel="Start Game"
          onStart={table.mode === "together" ? table.openLobby : start}
          onResume={localGame && !localOver && table.mode === "local" ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        >
          {table.mode === "local" && (
            <>
              <MenuChoice<number> label="Game to" value={target} onChange={setTarget} options={EUCHRE_TARGETS.map((n) => ({ value: n, label: `To ${n}` }))} />
              <MenuChoice<eu.EuchreLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How Euchre plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "You and your partner (across) against East and West. Twenty-four cards, 9 to ace; five each, and one turned up.",
                "First round: each player may order the upcard up — the dealer takes it and discards — making its suit trump. If everyone passes, each may name another suit; the dealer must name one.",
                "Trumps: the jack of trump (right bower), then the other jack of the same colour (left bower), then A K Q 10 9. Follow suit if you can; the left bower counts as trump.",
                "The makers need three tricks: 1 point, or 2 for all five. Fail and the other side scores 2. Go alone (your partner sits out) and all five score 4.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const mine = d.hands[0]!;
  const out = eu.sittingOut(d);
  const yourTurn = !pause && linked && ((d.phase === "discard" && d.dealer === 0) || (d.phase !== "discard" && d.phase !== "done" && d.turn === 0));
  const playable = d.phase === "play" && yourTurn ? eu.euchrePlayable(d) : [];
  const muted = new Set(d.phase === "play" && yourTurn ? mine.filter((c) => !playable.some((p) => p.id === c.id)).map((c) => c.id) : []);
  const act = (f: (x: eu.EuchreDeal) => eu.EuchreDeal, action: string) => {
    if (online) table.act(action);
    else setGame((g) => (g ? settle({ ...g, deal: f(g.deal) }) : g));
    setLifted(null);
    setNote(null);
    setAlone(false);
  };
  const tap = (card: SuitCard) => {
    if (d.phase === "discard" && d.dealer === 0) {
      if (lifted === card.id) act((x) => eu.dealerDiscard(x, card), `discard ${card.id}`);
      else setLifted(card.id);
      return;
    }
    if (!playable.some((c) => c.id === card.id)) return;
    if (lifted === card.id) {
      act((x) => eu.playEuchre(x, card), `play ${card.id}`);
      clack("place");
      haptic(8);
    } else setLifted(card.id);
  };
  const coach = () => {
    if (d.phase === "order" || d.phase === "name") {
      const c = eu.euchreBotBid(d, 3);
      setNote(
        c.call === "pass"
          ? "The coach would pass."
          : c.call === "order"
            ? `The coach would order it up${c.alone ? " and go alone" : ""}.`
            : `The coach would name ${SUIT_WORD[c.suit]}${c.alone ? ", alone" : ""}.`,
      );
    } else if (d.phase === "discard") {
      const c = eu.euchreBotDiscard(d);
      setLifted(c.id);
      setNote(`Throw the ${cardName(c)}.`);
    } else if (d.phase === "play") {
      const c = eu.euchreBotPlay(d, 3, rng);
      setLifted(c.id);
      setNote(`The coach would play the ${cardName(c)}.`);
    }
  };
  const shown = d.trick.length === 0 && pause && d.lastTrick ? d.lastTrick : d.trick;
  const trumpText = d.trump ? `${SUIT_GLYPH[d.trump]} trump` : `${SUIT_GLYPH[d.upcard.suit]} turned up`;
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (d.phase === "done") return "The hand is over.";
    if (pause && d.lastTrick) {
      const w = eu.trickWinner(d.lastTrick, d.trump!);
      return `${NAMES[w]} ${w === 0 ? "take" : "takes"} the trick.`;
    }
    if (d.phase === "order") return d.turn === 0 ? `Order up the ${cardName(d.upcard)}${d.dealer === 0 ? " (you're the dealer)" : ""}, or pass?` : `${NAMES[d.turn]} is deciding…`;
    if (d.phase === "name")
      return d.turn === 0 ? `Name trump (not ${SUIT_WORD[d.upcard.suit]})${d.dealer === 0 ? " — you're the dealer, so you must" : ", or pass"}.` : `${NAMES[d.turn]} is deciding…`;
    if (d.phase === "discard") return d.dealer === 0 ? "You picked up the upcard: throw a card away." : `${NAMES[d.dealer]} is discarding…`;
    if (d.turn === 0) return d.trick.length ? "Your card." : "Your lead.";
    return `${NAMES[d.turn]} to play.`;
  })();
  const makerLine =
    d.maker !== null ? `${NAMES[d.maker]} ${d.maker === 0 ? "make" : "makes"} ${SUIT_WORD[d.trump!]}${d.alone ? ", alone" : ""}` : `${NAMES[d.dealer]} ${d.dealer === 0 ? "deal" : "deals"}`;

  return (
    <>
      <CardStage label="Euchre">
        {(L) => {
          const card = L.tableCard;
          const handW = L.handCard(Math.max(mine.length, 6));
          const middle = (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              {(d.phase === "order" || d.phase === "name") && (
                <div aria-label={`Upcard: ${cardName(d.upcard)}${d.phase === "name" ? ", turned down" : ""}`} style={{ opacity: d.phase === "name" ? 0.45 : 1 }}>
                  <PlayingCard card={d.upcard} width={card} faceDown={d.phase === "name"} back={cardBack} />
                </div>
              )}
              {d.phase !== "order" && d.phase !== "name" && <TrickArea cardWidth={card} back={cardBack} plays={shown.map((p) => ({ seat: SEATS[p.seat]!, card: p.card }))} />}
            </div>
          );
          const bidding =
            yourTurn && d.phase === "order" ? (
              <>
                <ButtonRow compact={L.compact}>
                  <TableButton onClick={() => act(eu.passBid, "pass")}>Pass</TableButton>
                  <TableButton gold onClick={() => act((x) => eu.orderUp(x, alone), alone ? "order alone" : "order")}>
                    Order up{alone ? " alone" : ""}
                  </TableButton>
                </ButtonRow>
                <ChoiceRow label="Alone" columns={1}>
                  <ChoiceButton pressed={alone} onClick={() => setAlone((a) => !a)}>
                    {alone ? "✓ " : ""}Go alone
                  </ChoiceButton>
                </ChoiceRow>
              </>
            ) : yourTurn && d.phase === "name" ? (
              <>
                <ChoiceRow label="Name trump" columns={4}>
                  {ALL_SUITS.map((s) => (
                    <ChoiceButton key={s} disabled={s === d.upcard.suit} onClick={() => act((x) => eu.nameTrump(x, s, alone), `name ${s}${alone ? " alone" : ""}`)} label={`Name ${SUIT_WORD[s]}`}>
                      <span style={{ color: suitColor(s), fontSize: 22 }}>{SUIT_GLYPH[s]}</span>
                    </ChoiceButton>
                  ))}
                </ChoiceRow>
                <ChoiceRow label="Pass or alone" columns={2}>
                  <ChoiceButton disabled={d.dealer === 0} onClick={() => act(eu.passBid, "pass")}>
                    Pass
                  </ChoiceButton>
                  <ChoiceButton pressed={alone} onClick={() => setAlone((a) => !a)}>
                    {alone ? "✓ " : ""}Go alone
                  </ChoiceButton>
                </ChoiceRow>
              </>
            ) : null;
          const panel = (
            <>
              <InfoCard label={`${trumpText} · ${makerLine}`} live compact={L.compact}>
                <span>{status}</span>
                {note && <Note>{note}</Note>}
              </InfoCard>
              {bidding}
              <ButtonRow compact={L.compact}>
                {!online && (
                  <TableButton onClick={coach} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                )}
                {(d.phase === "play" || d.phase === "discard") && (
                  <TableButton
                    gold
                    onClick={() => {
                      const c = mine.find((x) => x.id === lifted);
                      if (c) tap(c);
                    }}
                    disabled={lifted === null || !yourTurn}
                  >
                    {d.phase === "discard" ? "Discard" : "Play"}
                  </TableButton>
                )}
              </ButtonRow>
              <TableLinks
                bubbleTitle="Euchre"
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
              coin={<MenuCoin glyph={GLYPH} label="Euchre menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={[1, 2, 3].map((s) => (
                <OppChip
                  key={s}
                  name={`${NAMES[s]}${d.dealer === s ? " · deals" : ""}`}
                  sub={out === s ? "sitting out" : `${d.tricks[s]} won`}
                  cards={d.hands[s]!.length}
                  back={cardBack}
                  active={d.turn === s && d.phase !== "done" && !(d.phase === "discard")}
                  label={`${NAMES[s]}${d.dealer === s ? ", the dealer" : ""}: ${out === s ? "sitting out" : `${d.tricks[s]} tricks`}`}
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
                  name={`${online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}${d.dealer === 0 ? " · deal" : ""}`}
                  sub={`${out === 0 ? "sitting out" : `${d.tricks[0]} won`} · Us ${game.score[0]} · Them ${game.score[1]}`}
                  active={yourTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {d.phase === "done" && game.result && !pause && (
        <Panel
          label={over ? "Game over" : "Hand over"}
          glyph={GLYPH}
          title={
            over
              ? game.score[0] > game.score[1]
                ? "You and your partner win!"
                : `${NAMES[1]} and ${NAMES[3]} win`
              : `${game.result.label}: ${game.result.team === 0 ? "us" : "them"} +${game.result.points}`
          }
          subtitle={`Us ${game.score[0]} · Them ${game.score[1]}`}
          actions={
            over ? (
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
                  else setGame((g) => (g ? { ...g, deal: eu.dealEuchre((g.deal.dealer + 1) % 4, rng), result: null } : g));
                  setLifted(null);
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
      {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
    </>
  );
}

function settle(g: Game): Game {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = eu.scoreEuchre(g.deal);
  const score: [number, number] = [g.score[0], g.score[1]];
  score[result.team] += result.points;
  return { ...g, score, result };
}
