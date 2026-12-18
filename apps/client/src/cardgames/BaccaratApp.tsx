import { useEffect, useState } from "react";
import { baccarat as bac } from "@ourjong/cardgames";
import type { SuitCard } from "@ourjong/cards";
import { useSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { GameMenu } from "../ui/GameMenu";
import { Panel, PanelButton, RuleList } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardSeatIcon, CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DeckOptions } from "../ui/cards/DeckOptions";
import { useSeatPlay } from "../ui/seats/together";
import { RECONNECTING } from "../ui/duel/together";
import { baccaratSeats } from "@ourjong/seats";
import type { BaccaratGame } from "@ourjong/seats";
import { PlayingCard } from "../ui/cards/PlayingCard";

const GLYPH = "百";
const CHIPS = [10, 25, 50, 100] as const;
const CHIP_COLOR: Record<number, string> = { 10: "#2f5fa8", 25: "#2f8a4f", 50: "#b0302c", 100: "#222" };
const SPOTS: { side: bac.Side; label: string; pays: string }[] = [
  { side: "player", label: "Player", pays: "1 to 1" },
  { side: "tie", label: "Tie", pays: "8 to 1" },
  { side: "banker", label: "Banker", pays: "1 to 1, less 5%" },
];
const NONE: bac.Bets = { player: 0, banker: 0, tie: 0 };

interface Table {
  readonly bankroll: number;
  readonly shoe: readonly SuitCard[];
  readonly coup: bac.Coup | null;
  readonly bets: bac.Bets;
  /** The last coup's bets and what they brought back. */
  readonly settled: { readonly bets: bac.Bets; readonly back: number } | null;
  readonly road: readonly bac.Side[];
}

/**
 * Baccarat (punto banco) from a bankroll of 1,000: put chips on Player, Banker or Tie, and deal.
 * The cards are drawn by the fixed rules; the road shows the shoe so far.
 */
export function BaccaratApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [localTable, setTable] = useState<Table | null>(null);
  const seatPlay = useSeatPlay(baccaratSeats, {
    title: "Baccarat",
    glyph: GLYPH,
    hint: "Up to six devices at one shoe",
    summary: () => "Punto banco · 1,000 chips each · the coup is dealt when everyone says Deal",
  });
  const online = seatPlay.online;
  const shared: BaccaratGame | null = online ? seatPlay.together.view : null;
  const table: Table | null = online ? shared : localTable;
  const linked = !online || seatPlay.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [chip, setChip] = useState<number>(10);
  const [shown, setShown] = useState(99);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const rng = Math.random;
  useEffect(() => onResumable?.((localTable !== null && localTable.bankroll > 0) || online), [localTable, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  // Turn the cards over one at a time, as the croupier does.
  const coup = table?.coup ?? null;
  const coupKey = coup ? JSON.stringify(coup) : "";
  useEffect(() => {
    if (!coup) return;
    setShown(0);
    const total = coup.player.length + coup.banker.length;
    const timers = Array.from({ length: total }, (_, i) =>
      setTimeout(
        () => {
          setShown(i + 1);
          clack("soft");
        },
        380 * (i + 1),
      ),
    );
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupKey]);
  const revealed = !coup || shown >= coup.player.length + coup.banker.length;
  useEffect(() => {
    if (revealed && table?.settled && table.settled.back > Object.values(table.settled.bets).reduce((a, b) => a + b, 0)) chime();
  }, [revealed, table?.settled]);

  if (!active) return null;
  if (seatPlay.lobby) return seatPlay.lobby;

  const leaveTable = () => {
    seatPlay.leave();
    setView("setup");
  };
  const start = () => {
    setTable({ bankroll: 1000, shoe: bac.newShoe(rng), coup: null, bets: NONE, settled: null, road: [] });
    setView("table");
  };

  if ((view === "setup" && !online) || !table) {
    return (
      <>
        <GameMenu
          label="Baccarat"
          glyph={GLYPH}
          title="Baccarat"
          tagline="Punto banco · eight decks · 1,000 chips"
          primary={seatPlay.modeChoice}
          startLabel="Sit down"
          onStart={seatPlay.mode === "together" ? seatPlay.openLobby : start}
          onResume={localTable && localTable.bankroll > 0 && seatPlay.mode === "local" ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        />
        {rules && (
          <Panel label="How Baccarat plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Bet on Player, Banker or a Tie, then deal. Nobody makes a choice after that: the cards fall by fixed rules.",
                "Cards count face value; tens and pictures 0, aces 1. A hand is the last digit of its total, so 7 + 8 is 5.",
                "Two cards each. An 8 or 9 is a natural and stands. Otherwise Player draws on 0–5. Banker draws on 0–2, and on 3–6 depending on Player's third card; stands on 7.",
                "Player pays 1 to 1. Banker pays 1 to 1 less 5% commission. Tie pays 8 to 1, and Player and Banker bets come back on a tie.",
                "The road along the top shows the results of this shoe: blue Player, red Banker, green Tie.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const t = table;
  const staked = t.bets.player + t.bets.banker + t.bets.tie;
  const me = shared?.seats[0] ?? null;
  const waiting = online && !!me?.ready;
  const busy = (!!coup && !revealed) || waiting || !linked;
  const place = (side: bac.Side) => {
    if (busy || chip > t.bankroll - staked) return;
    if (online) seatPlay.act(`bet ${side} ${t.bets[side] + chip}`);
    else setTable((x) => (x ? { ...x, bets: { ...x.bets, [side]: x.bets[side] + chip } } : x));
    clack("soft");
    haptic(6);
  };
  const deal = () => {
    if (!staked || busy) return;
    if (online) return seatPlay.act("deal");
    setTable((x) => {
      if (!x) return x;
      const shoe = bac.needsShuffle(x.shoe) ? bac.newShoe(rng) : x.shoe;
      const r = bac.dealCoup(shoe);
      const back = bac.payout(x.bets, r.coup.winner);
      const put = x.bets.player + x.bets.banker + x.bets.tie;
      return {
        ...x,
        shoe: r.shoe,
        coup: r.coup,
        bankroll: x.bankroll - put + back,
        settled: { bets: x.bets, back },
        bets: NONE,
        road: bac.needsShuffle(x.shoe) ? [r.coup.winner] : [...x.road, r.coup.winner],
      };
    });
  };
  const rebet = () => {
    const last = t.settled?.bets;
    if (!last || busy) return;
    const sum = last.player + last.banker + last.tie;
    if (sum > t.bankroll) return;
    if (online) seatPlay.act(`bets ${last.player} ${last.banker} ${last.tie}`);
    else setTable((x) => (x ? { ...x, bets: last } : x));
  };
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (t.bankroll <= 0 && !staked) return "Out of chips.";
    if (waiting) {
      const left = shared!.seats.filter((s) => !s.ready && (s.bankroll > 0 || s.bets.player + s.bets.banker + s.bets.tie > 0)).length;
      return `Waiting for ${left} more to say Deal…`;
    }
    if (busy) return "Dealing…";
    if (coup && t.settled && !staked) {
      const p = bac.total(coup.player);
      const b = bac.total(coup.banker);
      const name = coup.winner === "tie" ? `A tie at ${p}` : `${coup.winner === "player" ? "Player" : "Banker"} wins, ${Math.max(p, b)} to ${Math.min(p, b)}`;
      const put = t.settled.bets.player + t.settled.bets.banker + t.settled.bets.tie;
      const net = t.settled.back - put;
      return `${name}${coup.natural ? " (a natural)" : ""}. ${net > 0 ? `You win ${net}.` : net < 0 ? `You lose ${-net}.` : "Your bets come back."}`;
    }
    return staked ? `${staked} on the table. Deal when you're ready.` : "Choose a chip and tap Player, Banker or Tie.";
  })();

  return (
    <>
      <CardStage label="Baccarat">
        {(L) => {
          const card = Math.floor(Math.min(L.width / 7.5, L.height * (L.mode === "landscape" ? 0.17 : 0.11), 110));
          const hand = (side: "player" | "banker") => {
            const cards = coup ? coup[side] : [];
            const visible = cards.filter((_, i) => {
              // Deal order: P, B, P, B, then thirds.
              const order = i < 2 ? i * 2 + (side === "banker" ? 1 : 0) : side === "player" ? 4 : (coup?.player.length ?? 0) + 2;
              return order < shown || revealed;
            });
            return (
              <section
                aria-label={`${side === "player" ? "Player" : "Banker"}: ${revealed && coup ? bac.total(cards) : "…"}`}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: 1 }}
              >
                <span style={{ fontWeight: 800, letterSpacing: "0.08em", color: side === "player" ? "#7fb2ff" : "#ff8a80" }}>
                  {side === "player" ? "PLAYER" : "BANKER"}
                  {coup && visible.length ? ` · ${bac.total(visible)}` : ""}
                </span>
                <div style={{ display: "flex", gap: 4, minHeight: card * 1.4 }}>
                  {visible.map((c, i) => (
                    <div key={c.id} style={{ animation: "oj-card-play 220ms ease-out both", marginTop: i === 2 ? card * 0.2 : 0 }}>
                      <PlayingCard card={c} width={card} back={cardBack} />
                    </div>
                  ))}
                </div>
              </section>
            );
          };
          const spots = (
            <div role="group" aria-label="Bets" style={{ display: "grid", gridTemplateColumns: "1fr 0.8fr 1fr", gap: 8, width: "100%" }}>
              {SPOTS.map((s) => {
                const amount = t.bets[s.side];
                const won = revealed && coup && t.settled && !staked && coup.winner === s.side;
                return (
                  <button
                    key={s.side}
                    type="button"
                    className="ojk-btn"
                    onClick={() => place(s.side)}
                    disabled={busy}
                    aria-label={`${s.label}, pays ${s.pays}${amount ? `: ${amount} bet` : ""}`}
                    style={{
                      minHeight: L.compact ? 60 : 76,
                      borderRadius: 14,
                      border: `2px solid ${won ? "#ffd978" : s.side === "player" ? "rgba(127,178,255,0.6)" : s.side === "banker" ? "rgba(255,138,128,0.6)" : "rgba(130,220,150,0.6)"}`,
                      background: won ? "rgba(242,177,52,0.2)" : "rgba(0,0,0,0.18)",
                      color: "inherit",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 2,
                    }}
                  >
                    <strong>{s.label}</strong>
                    <span style={{ fontSize: 11, opacity: 0.75 }}>{s.pays}</span>
                    {amount > 0 && <span style={{ fontWeight: 800, color: "var(--th-gold, #ffd978)" }}>{amount}</span>}
                  </button>
                );
              })}
            </div>
          );
          const middle = (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: L.compact ? 10 : 16, width: "100%" }}>
              <div style={{ display: "flex", gap: 12, width: "100%" }}>
                {hand("player")}
                {hand("banker")}
              </div>
              {spots}
            </div>
          );
          const chips = (
            <div role="radiogroup" aria-label="Chip" style={{ display: "flex", gap: 8, justifyContent: "center" }}>
              {CHIPS.map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={chip === b}
                  disabled={b > t.bankroll - staked}
                  onClick={() => setChip(b)}
                  className="ojk-btn"
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    border: `3px dashed ${chip === b ? "#ffe3a1" : "rgba(255,255,255,0.5)"}`,
                    background: CHIP_COLOR[b],
                    color: "#fff",
                    fontWeight: 800,
                    fontSize: 14,
                    opacity: b > t.bankroll - staked ? 0.35 : 1,
                    boxShadow: chip === b ? "0 0 0 3px rgba(242,177,52,0.6)" : "0 2px 5px rgba(0,0,0,.4)",
                    cursor: "pointer",
                  }}
                >
                  {b}
                </button>
              ))}
            </div>
          );
          const panel = (
            <>
              <InfoCard label="Table" live compact={L.compact}>
                <span>{status}</span>
              </InfoCard>
              {t.bankroll <= 0 && !staked ? (
                <ButtonRow compact={L.compact}>
                  {online ? (
                    <TableButton onClick={leaveTable}>Leave table</TableButton>
                  ) : (
                    <TableButton gold onClick={start}>
                      New bankroll
                    </TableButton>
                  )}
                </ButtonRow>
              ) : (
                <>
                  {chips}
                  <ButtonRow compact={L.compact}>
                    <TableButton onClick={() => (online ? seatPlay.act("clear") : setTable((x) => (x ? { ...x, bets: NONE } : x)))} disabled={!staked || busy}>
                      Clear
                    </TableButton>
                    <TableButton onClick={rebet} disabled={!!staked || busy || !t.settled}>
                      Rebet
                    </TableButton>
                    <TableButton gold onClick={deal} disabled={!staked || busy}>
                      Deal
                    </TableButton>
                  </ButtonRow>
                </>
              )}
              <TableLinks
                bubbleTitle="Baccarat"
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
          const road = (
            <div aria-label={`The road: ${t.road.length} coups`} role="img" style={{ display: "flex", flexWrap: "wrap", gap: 3, alignItems: "center", maxHeight: 40, overflow: "hidden" }}>
              {t.road.slice(-40).map((w, i) => (
                <span key={i} style={{ width: 10, height: 10, borderRadius: "50%", background: w === "player" ? "#4f8fff" : w === "banker" ? "#e0544c" : "#4caf6a" }} />
              ))}
            </div>
          );
          return (
            <CardTableLayout
              layout={L}
              coin={<MenuCoin glyph={GLYPH} label="Baccarat menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={
                online ? (
                  [
                    <OppChip key="c" name="Croupier" sub={road} cards={0} back={cardBack} label={`Croupier: ${t.shoe.length} cards in the shoe`} />,
                    ...shared!.seats.slice(1).map((s, i) => {
                      const on = s.bets.player + s.bets.banker + s.bets.tie;
                      const who = seatPlay.together.names[i + 1]!;
                      return (
                        <OppChip
                          key={i}
                          name={who}
                          sub={`${(s.bankroll - on).toLocaleString()}${on ? ` · ${on} bet` : ""}${s.ready ? " · ready" : ""}`}
                          cards={0}
                          back={cardBack}
                          label={`${who}: ${s.bankroll} chips${s.ready ? ", ready" : ""}`}
                        />
                      );
                    }),
                  ]
                ) : (
                  <OppChip name="Croupier" sub={road} cards={0} back={cardBack} label={`Croupier: ${t.shoe.length} cards in the shoe`} />
                )
              }
              middle={middle}
              hand={null}
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={online ? (seatPlay.together.net.room?.seats[0]?.name ?? "You") : "You"}
                  sub={`Bankroll ${(t.bankroll - staked).toLocaleString()}${staked ? ` · ${staked} bet` : ""}`}
                  active={!busy}
                />
              }
            />
          );
        }}
      </CardStage>
      {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
    </>
  );
}
