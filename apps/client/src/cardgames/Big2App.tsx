import { useEffect, useState } from "react";
import { big2 } from "@ourjong/cardgames";
import type { SuitCard } from "@ourjong/cards";
import { cardLabel } from "@ourjong/cards";
import { getSettings, useSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, PanelLink, PanelLinks, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardFan } from "../ui/cards/CardFan";
import { CardSeatIcon, CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DeckOptions } from "../ui/cards/DeckOptions";

const GLYPH = "鋤";
const NAMES = ["You", "West", "North", "East"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;

interface Game {
  readonly deal: big2.Big2Deal;
  readonly totals: readonly number[];
  readonly dealNo: number;
  readonly deals: number;
  readonly level: big2.Big2Level;
  readonly lastScores: readonly number[] | null;
}

/**
 * Big 2 against three bots. Tap cards to pick them up, then Play — or Pass. The holder of the 3♦
 * leads first; when the other three pass, the last to play leads again. A set number of deals.
 */
export function Big2App({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<big2.Big2Level>(() => getSettings().botLevel as big2.Big2Level);
  const [deals, setDeals] = useState(8);
  const [game, setGame] = useState<Game | null>(null);
  const [view, setView] = useState<"setup" | "table">("setup");
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  const over = game ? game.dealNo >= game.deals && game.deal.winner !== null : false;
  useEffect(() => onResumable?.(game !== null && !over), [game, over, onResumable]);

  // The bots play in turn, a moment apart.
  const turn = game?.deal.turn ?? 0;
  const winner = game?.deal.winner ?? null;
  useEffect(() => {
    if (!active || view !== "table" || !game || winner !== null || turn === 0) return;
    const id = setTimeout(() => {
      setGame((g) => {
        if (!g || g.deal.winner !== null || g.deal.turn === 0) return g;
        const play = big2.big2Bot(g.deal, g.level, rng);
        const deal = play ? big2.playCards(g.deal, play) : big2.pass(g.deal);
        clack(play ? "place" : "soft");
        return finish({ ...g, deal });
      });
    }, 750);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, game?.deal, turn, winner]);

  useEffect(() => {
    if (winner !== null) chime();
  }, [winner]);

  if (!active) return null;

  const start = () => {
    setGame({ deal: big2.dealBig2(rng), totals: [0, 0, 0, 0], dealNo: 1, deals, level, lastScores: null });
    setPicked(new Set());
    setNote(null);
    setView("table");
  };

  if (view === "setup" || !game) {
    return (
      <>
        <GameMenu
          label="Big 2"
          glyph={GLYPH}
          title="Big 2"
          tagline={`${deals} deals against three bots`}
          primary={<MenuChoice<number> label="Deals" showLabel={false} value={deals} onChange={setDeals} options={[4, 8, 12].map((n) => ({ value: n, label: `${n} deals` }))} />}
          startLabel="Start Game"
          onStart={start}
          onResume={game && !over ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        >
          <MenuChoice<big2.Big2Level> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
        </GameMenu>
        {rules && (
          <Panel label="How Big 2 plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Be first to play out all thirteen cards. Cards rank 3 (low) to K, A, then 2 (high); suits ♦ < ♣ < ♥ < ♠.",
                "Whoever holds the 3♦ leads first, and that play must include it.",
                "Play a single, a pair, a triple or a five-card hand. The next player must beat it with the same number of cards, or pass.",
                "Five-card hands: straight < flush < full house < four of a kind (plus any card) < straight flush. Straights run 3-4-5-6-7 up to 10-J-Q-K-A, no 2s.",
                "When the other three pass, the last player to play leads anything.",
                "Losers pay a point a card left: double with ten or more, triple with all thirteen. The winner collects it all.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const d = game.deal;
  const mine = d.hands[0]!;
  const chosen = mine.filter((c) => picked.has(c.id));
  const legal = d.turn === 0 && d.winner === null ? big2.canPlay(d, chosen) : null;
  const yourTurn = d.turn === 0 && d.winner === null;
  const toggle = (c: SuitCard) => {
    if (d.winner !== null) return;
    setPicked((now) => {
      const next = new Set(now);
      if (!next.delete(c.id)) next.add(c.id);
      return next;
    });
    clack("soft");
  };
  const playNow = () => {
    if (!legal) return;
    setGame((g) => (g ? finish({ ...g, deal: big2.playCards(g.deal, chosen) }) : g));
    setPicked(new Set());
    setNote(null);
    clack("place");
    haptic(8);
  };
  const passNow = () => {
    setGame((g) => (g ? finish({ ...g, deal: big2.pass(g.deal) }) : g));
    setPicked(new Set());
    setNote(null);
  };
  const hint = () => {
    const play = big2.big2Bot(d, 3, rng);
    if (!play) {
      setNote("The coach would pass here.");
      setPicked(new Set());
      return;
    }
    setPicked(new Set(play.map((c) => c.id)));
    setNote(`The coach would play ${big2.comboOf(play)!.kind === "single" ? cardLabel(play[0]!) : `this ${big2.comboOf(play)!.kind}`}.`);
  };
  const lastAction = (seat: number) => {
    // What a seat did since the last lead: passed, or played.
    for (let i = d.log.length - 1; i >= 0; i--) {
      const l = d.log[i]!;
      if (l.seat === seat) return l.combo ? l.combo.kind : "passed";
      if (d.current === null) break;
    }
    return null;
  };
  const status = (() => {
    if (d.winner !== null) return `${NAMES[d.winner]} ${d.winner === 0 ? "go" : "goes"} out!`;
    if (d.firstPlay && yourTurn) return "Lead with the 3♦ in your play.";
    if (!d.current) return `${NAMES[d.turn]} ${d.turn === 0 ? "lead" : "leads"}: anything goes.`;
    const who = NAMES[d.current.by]!;
    return `${who} played a ${d.current.combo.kind}. ${d.turn === 0 ? "Beat it or pass." : `${NAMES[d.turn]} to play.`}`;
  })();

  return (
    <>
      <CardStage label="Big 2">
        {(L) => {
          const card = L.tableCard;
          const handW = L.handCard(Math.max(mine.length, 7));
          const middle = d.current ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }} aria-live="polite">
              <CardFan cards={d.current.combo.cards} cardWidth={card} maxWidth={card * 4} label={`${NAMES[d.current.by]}'s ${d.current.combo.kind}`} back={cardBack} />
              <span style={{ fontSize: 14, color: "var(--th-gold-soft, #ffe3a1)" }}>
                {NAMES[d.current.by]} · {d.current.combo.kind}
              </span>
            </div>
          ) : (
            <span style={{ fontSize: 15, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.6)" }}>{d.winner === null ? `${NAMES[d.turn]} ${d.turn === 0 ? "lead" : "leads"}` : ""}</span>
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
              <ButtonRow compact={L.compact}>
                <TableButton onClick={passNow} disabled={!yourTurn || !big2.canPass(d)}>
                  Pass
                </TableButton>
                <TableButton onClick={hint} disabled={!yourTurn}>
                  Coach
                </TableButton>
                <TableButton gold onClick={playNow} disabled={!legal}>
                  Play
                </TableButton>
              </ButtonRow>
              <TableLinks
                links={[
                  { label: "Menu", onClick: () => setView("setup") },
                  { label: "Deck", onClick: () => setDeck(true) },
                  { label: "Game Hall", onClick: onExit },
                ]}
              />
            </>
          );
          return (
            <CardTableLayout
              layout={L}
              coin={<MenuCoin glyph={GLYPH} label="Big 2 menu" onClick={() => setView("setup")} compact={L.compact} />}
              top={[1, 2, 3].map((s) => (
                <OppChip
                  key={s}
                  name={NAMES[s]!}
                  label={`${NAMES[s]}, ${d.hands[s]!.length} cards`}
                  sub={`${d.hands[s]!.length} cards · ${game.totals[s]! >= 0 ? "+" : ""}${game.totals[s]}${lastAction(s) === "passed" ? " · passed" : ""}`}
                  cards={d.hands[s]!.length}
                  back={cardBack}
                  active={d.turn === s && d.winner === null}
                />
              ))}
              middle={middle}
              hand={<CardFan cards={mine} cardWidth={handW} maxWidth={L.width} selected={picked} onPick={toggle} back={cardBack} label="Your hand" />}
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name="You"
                  sub={`${mine.length} cards · ${game.totals[0]! >= 0 ? "+" : ""}${game.totals[0]} · deal ${game.dealNo} of ${game.deals}`}
                  active={yourTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {d.winner !== null && game.lastScores && (
        <Panel
          label={over ? "Game over" : "Deal over"}
          glyph={GLYPH}
          title={over ? finalTitle(game.totals) : `${NAMES[d.winner]} ${d.winner === 0 ? "go" : "goes"} out`}
          subtitle={game.lastScores.map((s, i) => `${NAMES[i]} ${s >= 0 ? "+" : ""}${s}`).join(" · ")}
          actions={
            over ? (
              <PanelButton onClick={start}>Play again</PanelButton>
            ) : (
              <PanelButton
                onClick={() => {
                  setGame((g) => (g ? { ...g, deal: big2.dealBig2(rng), dealNo: g.dealNo + 1, lastScores: null } : g));
                  setPicked(new Set());
                }}
              >
                Next deal
              </PanelButton>
            )
          }
        >
          <p style={{ margin: "0 0 8px", textAlign: "center" }}>Totals: {game.totals.map((s, i) => `${NAMES[i]} ${s >= 0 ? "+" : ""}${s}`).join(" · ")}</p>
          <PanelLinks>
            <PanelLink onClick={() => setView("setup")}>Menu</PanelLink>
            <PanelLink onClick={onExit}>Game Hall</PanelLink>
          </PanelLinks>
        </Panel>
      )}
      {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
    </>
  );
}

/** Adds up a finished deal. */
function finish(g: Game): Game {
  if (g.deal.winner === null || g.lastScores) return g;
  const scores = big2.scoreDeal(g.deal);
  return { ...g, totals: g.totals.map((t, i) => t + scores[i]!), lastScores: scores };
}

function finalTitle(totals: readonly number[]): string {
  const best = Math.max(...totals);
  const winners = totals.map((t, i) => (t === best ? NAMES[i] : null)).filter(Boolean);
  return winners.length > 1 ? `A tie: ${winners.join(" and ")}` : winners[0] === "You" ? "You win!" : `${winners[0]} wins`;
}
