import { useEffect, useState } from "react";
import { blackjack as bj } from "@ourjong/cardgames";
import type { SuitCard } from "@ourjong/cards";
import { useSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardFan } from "../ui/cards/CardFan";
import { CardSeatIcon, CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DeckOptions } from "../ui/cards/DeckOptions";
import { PlayingCard } from "../ui/cards/PlayingCard";

const GLYPH = "21";
const BETS = [10, 25, 50, 100] as const;
const OUTCOME: Record<bj.BjOutcome, string> = { blackjack: "Blackjack!", win: "Win", push: "Push", lose: "Lose", bust: "Bust" };

interface Setup {
  readonly decks: 1 | 2 | 6 | 8;
  readonly hitSoft17: boolean;
}

/**
 * Blackjack: you against the dealer, from a bankroll of 1,000 chips. Pick a bet and deal; hit,
 * stand, double or split; the coach knows basic strategy. The shoe is reshuffled at the cut card.
 */
export function BlackjackApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [setup, setSetup] = useState<Setup>({ decks: 6, hitSoft17: false });
  const [table, setTable] = useState<bj.BjTable | null>(null);
  const [view, setView] = useState<"setup" | "table">("setup");
  const [bet, setBet] = useState<number>(10);
  const [tip, setTip] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const rng = Math.random;

  useEffect(() => onResumable?.(table !== null && (table.bankroll >= BETS[0] || (table.phase !== "settled" && table.phase !== "bet"))), [table, onResumable]);
  useEffect(() => {
    if (table?.phase === "settled" && table.net > 0) chime();
  }, [table?.phase, table?.net]);

  if (!active) return null;

  const start = () => {
    setTable(bj.newTable(1000, rng, { decks: setup.decks, hitSoft17: setup.hitSoft17 }));
    setTip(null);
    setView("table");
  };

  if (view === "setup" || !table) {
    return (
      <>
        <GameMenu
          label="Blackjack"
          glyph={GLYPH}
          title="Blackjack"
          tagline={`${setup.decks} deck${setup.decks > 1 ? "s" : ""} · dealer ${setup.hitSoft17 ? "hits" : "stands on"} soft 17`}
          primary={
            <MenuChoice<Setup["decks"]>
              label="Shoe"
              showLabel={false}
              value={setup.decks}
              onChange={(decks) => setSetup({ ...setup, decks })}
              options={[1, 2, 6, 8].map((d) => ({ value: d as Setup["decks"], label: `${d} deck${d > 1 ? "s" : ""}` }))}
            />
          }
          startLabel="Sit down"
          onStart={start}
          onResume={table && table.bankroll > 0 ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        >
          <MenuChoice<"S17" | "H17">
            label="Dealer"
            showLabel={false}
            value={setup.hitSoft17 ? "H17" : "S17"}
            onChange={(v) => setSetup({ ...setup, hitSoft17: v === "H17" })}
            options={[
              { value: "S17", label: "Stands on soft 17", hint: "The kinder rule" },
              { value: "H17", label: "Hits soft 17", hint: "As many casinos now" },
            ]}
          />
        </GameMenu>
        {rules && (
          <Panel label="How blackjack plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Get closer to 21 than the dealer without going over. Picture cards count 10; an ace 1 or 11.",
                "Hit takes a card, Stand stops. Double doubles your bet for exactly one more card. Split turns a pair into two hands (up to four; split aces get one card each).",
                "An ace and a ten-card first up is blackjack, paid 3 to 2. When the dealer shows an ace you may insure: half your bet, paid 2 to 1 if the dealer has blackjack.",
                "The dealer draws to 17. A win pays even money; a tie (push) returns your bet.",
                "The coach plays basic strategy: the best play for every hand against the dealer's card.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const t = table;
  const playing = t.phase === "play";
  const betting = t.phase === "bet" || t.phase === "settled";
  const dealerShown = t.holeShown ? t.dealer : t.dealer.slice(0, 1);
  const dealerTotal = t.dealer.length ? bj.handValue(dealerShown as SuitCard[]).total : 0;
  const broke = betting && t.bankroll < BETS[0];
  const advice = bj.basicStrategy(t);
  const act = (f: (x: bj.BjTable) => bj.BjTable) => {
    setTable((x) => (x ? f(x) : x));
    setTip(null);
    clack("place");
    haptic(8);
  };
  const deal = () => {
    const amount = Math.min(bet, t.bankroll);
    if (amount <= 0) return;
    act((x) => bj.deal(x, amount, rng));
  };
  const status = (() => {
    if (t.phase === "bet") return "Choose your bet and deal.";
    if (t.phase === "insurance") return "The dealer shows an ace. Insurance?";
    if (t.phase === "play")
      return `Your ${t.hands.length > 1 ? `hand ${t.active + 1}` : "hand"}: ${bj.handValue(t.hands[t.active]!.cards).total}${bj.handValue(t.hands[t.active]!.cards).soft ? " (soft)" : ""}.`;
    const outcomes = t.outcomes.map((o) => OUTCOME[o]).join(", ");
    return `${outcomes}. ${t.net > 0 ? `You win ${t.net}.` : t.net < 0 ? `You lose ${-t.net}.` : "Your bet comes back."}`;
  })();

  return (
    <>
      <CardStage label="Blackjack">
        {(L) => {
          // Few cards on this table: they can be big.
          const card = Math.floor(Math.min(L.width / 4.2, L.height * (L.mode === "landscape" ? 0.2 : 0.15), 140));
          const handW = t.hands.length > 1 ? Math.floor(card * 0.8) : card;
          const middle = (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: L.compact ? 10 : 18, width: "100%" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <div style={{ display: "flex", gap: 6, minHeight: Math.round(card * 1.4) }} aria-label="The dealer's cards" role="group">
                  {t.dealer.map((c, i) => (
                    <div key={c.id} style={{ animation: "oj-card-play 220ms ease-out both" }}>
                      <PlayingCard card={c} faceDown={i === 1 && !t.holeShown} back={cardBack} width={card} />
                    </div>
                  ))}
                </div>
                {t.dealer.length > 0 && (
                  <span style={{ fontSize: 14, color: "var(--th-gold-soft, #ffe3a1)" }}>
                    Dealer {dealerTotal}
                    {t.holeShown && bj.isBlackjack(t.dealer) ? " · blackjack" : dealerTotal > 21 ? " · bust" : ""}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
                {t.hands.map((h, i) => {
                  const v = bj.handValue(h.cards);
                  const on = playing && i === t.active;
                  return (
                    <section
                      key={i}
                      aria-label={`Your hand${t.hands.length > 1 ? ` ${i + 1}` : ""}: ${v.total}`}
                      style={{
                        padding: "8px 10px 6px",
                        borderRadius: 14,
                        border: `1px solid ${on ? "rgba(242,177,52,0.8)" : "transparent"}`,
                        background: on ? "rgba(242,177,52,0.08)" : "transparent",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <CardFan cards={h.cards} cardWidth={handW} maxWidth={Math.max(handW * 2.2, L.width / Math.max(1, t.hands.length) - 24)} back={cardBack} dealFrom={{ x: 0, y: -180 }} />
                      <span style={{ fontSize: 14 }}>
                        {v.total}
                        {v.soft && v.total < 21 ? " soft" : ""} · bet {h.bet}
                        {t.phase === "settled" && t.outcomes[i] ? ` · ${OUTCOME[t.outcomes[i]!]}` : ""}
                      </span>
                    </section>
                  );
                })}
              </div>
            </div>
          );
          const buttons = broke ? (
            <ButtonRow compact={L.compact}>
              <TableButton gold onClick={start}>
                New bankroll
              </TableButton>
            </ButtonRow>
          ) : betting ? (
            <>
              <div role="radiogroup" aria-label="Bet" style={{ display: "flex", gap: 8, justifyContent: "center" }}>
                {BETS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={bet === b}
                    disabled={b > t.bankroll}
                    onClick={() => setBet(b)}
                    className="ojk-btn"
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "50%",
                      border: `3px dashed ${bet === b ? "#ffe3a1" : "rgba(255,255,255,0.5)"}`,
                      background: { 10: "#2f5fa8", 25: "#2f8a4f", 50: "#b0302c", 100: "#222" }[b],
                      color: "#fff",
                      fontWeight: 800,
                      fontSize: 15,
                      opacity: b > t.bankroll ? 0.35 : 1,
                      boxShadow: bet === b ? "0 0 0 3px rgba(242,177,52,0.6)" : "0 2px 5px rgba(0,0,0,.4)",
                      cursor: "pointer",
                    }}
                  >
                    {b}
                  </button>
                ))}
              </div>
              <ButtonRow compact={L.compact}>
                <TableButton gold onClick={deal}>
                  Deal {Math.min(bet, t.bankroll)}
                </TableButton>
              </ButtonRow>
            </>
          ) : t.phase === "insurance" ? (
            <ButtonRow compact={L.compact}>
              <TableButton onClick={() => act((x) => bj.insure(x, false))}>No insurance</TableButton>
              <TableButton gold onClick={() => act((x) => bj.insure(x, true))}>
                Insure {Math.min(Math.floor(t.hands[0]!.bet / 2), t.bankroll)}
              </TableButton>
            </ButtonRow>
          ) : (
            <ButtonRow compact={L.compact}>
              <TableButton onClick={() => act((x) => bj.hit(x, rng))} disabled={!playing} pressed={tip === "hit"}>
                Hit
              </TableButton>
              <TableButton onClick={() => act((x) => bj.stand(x, rng))} disabled={!playing} pressed={tip === "stand"}>
                Stand
              </TableButton>
              <TableButton onClick={() => act((x) => bj.double(x, rng))} disabled={!bj.canDouble(t)} pressed={tip === "double"}>
                Double
              </TableButton>
              <TableButton onClick={() => act((x) => bj.split(x, rng))} disabled={!bj.canSplit(t)} pressed={tip === "split"}>
                Split
              </TableButton>
              <TableButton gold onClick={() => setTip(advice)} disabled={!advice}>
                Coach
              </TableButton>
            </ButtonRow>
          );
          const panel = (
            <>
              <InfoCard label="Table" live compact={L.compact}>
                <span>{broke ? "Out of chips. Start again with a fresh 1,000?" : status}</span>
                {tip && (
                  <p role="status" style={{ margin: "6px 0 0" }}>
                    <strong style={{ color: "var(--th-gold-soft, #ffe3a1)" }}>Coach.</strong> {tip[0]!.toUpperCase() + tip.slice(1)}: basic strategy for {bj.handValue(t.hands[t.active]!.cards).total}{" "}
                    against the dealer's {t.dealer[0]!.rank === 1 ? "ace" : Math.min(t.dealer[0]!.rank, 10)}.
                  </p>
                )}
              </InfoCard>
              {buttons}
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
              coin={<MenuCoin glyph={GLYPH} label="Blackjack menu" onClick={() => setView("setup")} compact={L.compact} />}
              top={
                <OppChip
                  name="Dealer"
                  sub={`${setup.hitSoft17 ? "Hits" : "Stands on"} soft 17 · ${bj.cardsLeft(t)} cards in the shoe`}
                  cards={Math.min(3, t.dealer.length)}
                  back={cardBack}
                  active={t.phase === "settled"}
                />
              }
              middle={middle}
              hand={null}
              panel={panel}
              you={<SeatBar icon={<CardSeatIcon back={cardBack} />} name="You" sub={`Bankroll ${t.bankroll.toLocaleString()}`} active={!betting} />}
            />
          );
        }}
      </CardStage>
      {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
    </>
  );
}
