import { useEffect, useState } from "react";
import { gin as gr } from "@ourjong/cardgames";
import type { SuitCard } from "@ourjong/cards";
import { cardLabel, cardName } from "@ourjong/cards";
import { getSettings, useSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardFan } from "../ui/cards/CardFan";
import { CardSeatIcon, CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DeckOptions } from "../ui/cards/DeckOptions";
import { useSeatPlay } from "../ui/seats/together";
import { GIN_TARGETS, ginSeats } from "@ourjong/seats";
import { RECONNECTING } from "../ui/duel/together";
import { PlayingCard } from "../ui/cards/PlayingCard";
import { Note } from "./shared";

const GLYPH = "G";
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;
const LOCAL_BOT = "Ada";

interface Game {
  readonly hand: gr.GinHand;
  readonly score: readonly [number, number];
  readonly level: gr.GinLevel;
  readonly target: number;
  readonly counted: boolean;
}

const meldText = (m: gr.Meld) => m.cards.map(cardLabel).join(" ");

/**
 * Gin rummy against one bot, to 100. Tap the stock or the discard pile to draw, then a card to
 * throw it. With 10 or less deadwood, Knock throws the lifted card and ends the hand.
 */
export function GinApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<gr.GinLevel>(() => getSettings().botLevel as gr.GinLevel);
  const [target, setTarget] = useState(100);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(ginSeats, {
    title: "Gin Rummy",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Game to" value={o.target ?? 100} onChange={(n) => set({ target: n })} options={GIN_TARGETS.map((n) => ({ value: n, label: `To ${n}` }))} />,
    summary: (o) => `Knock at 10 · game to ${o.target ?? 100}`,
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const BOT = online ? (table.together.names[1] ?? "Them") : LOCAL_BOT;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [lifted, setLifted] = useState<number | null>(null);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  const over = !!game && game.counted && Math.max(...game.score) >= game.target;
  const localOver = !!localGame && localGame.counted && Math.max(...localGame.score) >= localGame.target;
  useEffect(() => onResumable?.((localGame !== null && !localOver) || online), [localGame, localOver, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  const h = game?.hand ?? null;
  useEffect(() => {
    if (online || !active || view !== "table" || !h || h.phase === "done" || h.turn === 0) return;
    const id = setTimeout(
      () => {
        setGame((g) => {
          if (!g || g.hand.phase === "done" || g.hand.turn === 0) return g;
          const x = g.hand;
          if (x.phase === "draw") return { ...g, hand: gr.drawGin(x, gr.ginBotDraw(x, g.level, rng)) };
          const { card, knock } = gr.ginBotDiscard(x, g.level, rng);
          clack("place");
          return count({ ...g, hand: gr.discardGin(x, card, knock) });
        });
      },
      h.phase === "draw" ? 700 : 650,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, h]);

  useEffect(() => {
    if (h?.phase === "done") chime();
  }, [h?.phase]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const leaveTable = () => {
    table.leave();
    setLifted(null);
    setView("setup");
  };
  const start = () => {
    setGame({ hand: gr.dealGin(1, rng), score: [0, 0], level, target, counted: false });
    setLifted(null);
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !h) {
    return (
      <>
        <GameMenu
          label="Gin Rummy"
          glyph={GLYPH}
          title="Gin Rummy"
          tagline={`Knock at 10 · game to ${target}`}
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
              <MenuChoice<number> label="Game to" value={target} onChange={setTarget} options={GIN_TARGETS.map((n) => ({ value: n, label: `To ${n}` }))} />
              <MenuChoice<gr.GinLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How Gin Rummy plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Ten cards each. On your turn take the top of the stock or the discard pile, then throw one card.",
                "Melds: three or four of a rank, or three or more in a row in one suit (ace low). Cards in no meld are deadwood: pictures 10, aces 1, the rest face value.",
                "With 10 or less deadwood you may knock. Your opponent lays off what they can on your melds; you score the difference in deadwood.",
                "If they end up with no more deadwood than you, they undercut you: the difference plus 25 to them. Gin — no deadwood at all — scores 25 plus their deadwood, with no laying off.",
                "With two cards left in the stock, the hand is a draw. First to the target wins, with 100 more for the game.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const mine = gr.sortByMelds(h.hands[0]!);
  const yourTurn = h.turn === 0 && h.phase !== "done" && linked;
  const arrangement = gr.bestArrangement(h.hands[0]!);
  const liftedCard = mine.find((c) => c.id === lifted) ?? null;
  const knockable = !!liftedCard && gr.canKnock(h, liftedCard);
  const afterThrow = liftedCard && h.phase === "discard" ? gr.deadwood(h.hands[0]!.filter((c) => c.id !== liftedCard.id)) : null;
  const top = h.discard[h.discard.length - 1] ?? null;

  const draw = (from: "stock" | "discard") => {
    if (!yourTurn || h.phase !== "draw") return;
    if (online) table.act(`draw ${from}`);
    else setGame((g) => (g ? { ...g, hand: gr.drawGin(g.hand, from) } : g));
    setNote(null);
    clack("soft");
  };
  const discard = (card: SuitCard, knock: boolean) => {
    if (online) table.act(`${knock ? "knock" : "discard"} ${card.id}`);
    else setGame((g) => (g ? count({ ...g, hand: gr.discardGin(g.hand, card, knock) }) : g));
    setLifted(null);
    setNote(null);
    clack("place");
    haptic(8);
  };
  const tap = (card: SuitCard) => {
    if (!yourTurn || h.phase !== "discard") {
      setLifted(lifted === card.id ? null : card.id);
      return;
    }
    if (lifted === card.id) {
      if (gr.canDiscard(h, card)) discard(card, false);
      else setNote("You can't throw back the card you just took.");
    } else setLifted(card.id);
  };
  const coach = () => {
    if (h.phase === "draw") {
      const from = gr.ginBotDraw(h, 3, rng);
      setNote(from === "discard" && top ? `Take the ${cardName(top)}: it goes in a meld.` : "Draw from the stock.");
    } else {
      const { card, knock } = gr.ginBotDiscard(h, 3, rng);
      setLifted(card.id);
      setNote(`${knock ? "Knock, throwing" : "Throw"} the ${cardName(card)}.`);
    }
  };
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (h.phase === "done") return "The hand is over.";
    if (h.turn !== 0) return `${BOT} ${h.phase === "draw" ? "is drawing" : "is thinking"}…`;
    if (h.phase === "draw") return "Your turn: take a card from the stock or the discard pile.";
    return afterThrow !== null ? `Throwing that leaves ${afterThrow} deadwood${afterThrow <= 10 ? " — you could knock" : ""}.` : "Now throw a card (tap it twice).";
  })();
  const r = h.result;

  return (
    <>
      <CardStage label="Gin Rummy">
        {(L) => {
          const card = L.tableCard;
          const handW = L.handCard(Math.max(mine.length, 8));
          const pileButton = (from: "stock" | "discard") => {
            const can = yourTurn && h.phase === "draw" && (from === "stock" ? h.stock.length > 0 : !!top);
            return (
              <button
                type="button"
                className="ojk-btn"
                disabled={!can}
                onClick={() => draw(from)}
                aria-label={from === "stock" ? `Stock, ${h.stock.length} cards${can ? ": draw" : ""}` : top ? `Discard pile: ${cardName(top)}${can ? ": take it" : ""}` : "Discard pile, empty"}
                style={{
                  padding: 0,
                  border: 0,
                  background: "transparent",
                  cursor: can ? "pointer" : "default",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4,
                  opacity: 1,
                  color: "inherit",
                }}
              >
                <div style={{ borderRadius: card * 0.07, boxShadow: can ? "0 0 0 3px rgba(242,177,52,0.65)" : "none" }}>
                  {from === "stock" ? <PlayingCard width={card} back={cardBack} /> : top ? <PlayingCard card={top} width={card} /> : <div style={{ width: card, height: card * 1.4 }} />}
                </div>
                <span style={{ fontSize: 13, opacity: 0.8 }}>{from === "stock" ? `Stock · ${h.stock.length}` : "Discard"}</span>
              </button>
            );
          };
          const middle = (
            <div style={{ display: "flex", gap: Math.round(card * 0.5), alignItems: "center" }}>
              {pileButton("stock")}
              {pileButton("discard")}
            </div>
          );
          const panel = (
            <>
              <InfoCard label={`Deadwood ${arrangement.count}${arrangement.count === 0 ? " · gin!" : ""}`} live compact={L.compact}>
                <span>{status}</span>
                {note && <Note>{note}</Note>}
              </InfoCard>
              <ButtonRow compact={L.compact}>
                {!online && (
                  <TableButton onClick={coach} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                )}
                <TableButton onClick={() => liftedCard && discard(liftedCard, true)} disabled={!yourTurn || !knockable}>
                  {afterThrow === 0 ? "Gin" : "Knock"}
                </TableButton>
                <TableButton gold onClick={() => liftedCard && gr.canDiscard(h, liftedCard) && discard(liftedCard, false)} disabled={!yourTurn || h.phase !== "discard" || !liftedCard}>
                  Discard
                </TableButton>
              </ButtonRow>
              <TableLinks
                bubbleTitle="Gin Rummy"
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
              coin={<MenuCoin glyph={GLYPH} label="Gin Rummy menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={
                <OppChip name={BOT} sub={`${game.score[1]} points`} cards={h.hands[1]!.length} back={cardBack} active={h.turn === 1 && h.phase !== "done"} label={`${BOT}: ${game.score[1]} points`} />
              }
              middle={middle}
              hand={
                <CardFan
                  cards={mine}
                  cardWidth={handW}
                  maxWidth={L.width}
                  selected={lifted === null ? undefined : new Set([lifted])}
                  onPick={tap}
                  back={cardBack}
                  label={`Your hand: ${arrangement.melds.map(meldText).join(", ") || "no melds"}; deadwood ${arrangement.count}`}
                />
              }
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}
                  sub={`${game.score[0]} points · melds first, deadwood ${arrangement.count}`}
                  active={yourTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {h.phase === "done" && r && (
        <Panel
          label={over ? "Game over" : "Hand over"}
          glyph={GLYPH}
          title={
            over
              ? game.score[0] > game.score[1]
                ? "You win!"
                : `${BOT} wins`
              : r.kind === "draw"
                ? "A draw: the stock ran out"
                : `${r.kind === "gin" ? "Gin" : r.kind === "undercut" ? "Undercut" : "Knock"}: ${r.winner === 0 ? "you score" : `${BOT} scores`} ${r.points}`
          }
          subtitle={`You ${game.score[0]} · ${BOT} ${game.score[1]}${over ? " (game bonus included)" : ""}`}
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
                  else setGame((g) => (g ? { ...g, hand: gr.dealGin(1 - g.hand.dealer, rng), counted: false } : g));
                  setLifted(null);
                  setNote(null);
                }}
              >
                Next hand
              </PanelButton>
            )
          }
        >
          {[0, 1].map((s) => {
            const a = r.arrangements[s]!;
            return (
              <p key={s} style={{ margin: "0 0 6px", fontSize: 14 }}>
                <strong>{s === 0 ? "You" : BOT}:</strong> {a.melds.map(meldText).join(" · ") || "no melds"}
                {a.deadwood.length ? ` — deadwood ${a.deadwood.map(cardLabel).join(" ")} (${r.deadwood[s]})` : ""}
              </p>
            );
          })}
          {r.laid.length > 0 && <p style={{ margin: "0 0 6px", fontSize: 14, opacity: 0.85 }}>Laid off: {r.laid.map(cardLabel).join(" ")}</p>}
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

function count(g: Game): Game {
  if (g.hand.phase !== "done" || g.counted) return g;
  const r = g.hand.result!;
  const score: [number, number] = [g.score[0], g.score[1]];
  if (r.winner !== null) score[r.winner] += r.points;
  if (Math.max(...score) >= g.target) score[score[0] >= g.target ? 0 : 1] += gr.GAME_BONUS;
  return { ...g, score, counted: true };
}
