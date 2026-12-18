import { useEffect, useState } from "react";
import { doudizhu as dz } from "@ourjong/cardgames";
import type { Card } from "@ourjong/cards";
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
import { DDZ_DEALS, ddzSeats } from "@ourjong/seats";
import { RECONNECTING } from "../ui/duel/together";
import { ChoiceButton, ChoiceRow, Note } from "./shared";

const GLYPH = "地";
/** Play goes counterclockwise: you, the player on your right, then the one on your left. */
const LOCAL_NAMES = ["You", "Right", "Left"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;

interface Game {
  readonly deal: dz.DdzDeal;
  readonly level: dz.DdzLevel;
  readonly totals: readonly number[];
  readonly deals: number;
  readonly dealNo: number;
  readonly result: dz.DdzResult | null;
}

const KIND: Record<dz.ComboKind, string> = {
  single: "a single",
  pair: "a pair",
  triple: "three of a kind",
  triple1: "three with one",
  triple2: "three with a pair",
  straight: "a straight",
  pairs: "pairs in a row",
  plane: "an airplane",
  plane1: "an airplane with singles",
  plane2: "an airplane with pairs",
  four2: "four with two",
  four22: "four with two pairs",
  bomb: "a bomb",
  rocket: "the rocket",
};
const describe = (p: dz.DdzPlay) => `${KIND[p.combo.kind]}${p.combo.kind === "rocket" ? "" : ` (${dz.valueName(p.combo.rank)}${p.combo.length > 1 ? ` high, ${p.combo.length} long` : ""})`}`;

/**
 * Dou Dizhu: you and two bots. Bid for the landlord, then play combinations — tap cards to choose
 * them, Play, or Pass.
 */
export function DouDizhuApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<dz.DdzLevel>(() => getSettings().botLevel as dz.DdzLevel);
  const [deals, setDeals] = useState(6);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(ddzSeats, {
    title: "Dou Dizhu",
    glyph: GLYPH,
    choices: (o, set) => <MenuChoice<number> label="Deals" value={o.deals ?? 6} onChange={(n) => set({ deals: n })} options={DDZ_DEALS.map((n) => ({ value: n, label: `${n} deals` }))} />,
    summary: (o) => `${o.deals ?? 6} deals`,
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const NAMES = online ? table.together.names : LOCAL_NAMES;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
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
  useEffect(() => {
    if (!active || view !== "table" || !d) return;
    if (online) {
      // Nobody bid: the host deals again (bots would too).
      if (d.phase !== "redeal" || !table.together.isHost) return;
      const id = setTimeout(() => table.act("redeal"), 1200);
      return () => clearTimeout(id);
    }
    if (d.phase === "redeal") {
      const id = setTimeout(() => setGame((g) => (g ? { ...g, deal: dz.dealDdz((g.deal.first + 1) % 3, rng) } : g)), 1200);
      return () => clearTimeout(id);
    }
    if ((d.phase !== "bid" && d.phase !== "play") || d.turn === 0) return;
    const id = setTimeout(
      () => {
        setGame((g) => {
          if (!g || g.deal.turn === 0) return g;
          const x = g.deal;
          if (x.phase === "bid") return { ...g, deal: dz.bidDdz(x, dz.ddzBotBid(x, g.level)) };
          if (x.phase !== "play") return g;
          const p = dz.ddzBotPlay(x, g.level, rng);
          if (p) clack("place");
          return settle({ ...g, deal: p ? dz.playDdz(x, p) : dz.passDdz(x) });
        });
      },
      d.phase === "bid" ? 700 : 800,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, d]);

  useEffect(() => {
    if (d?.phase === "done") chime();
  }, [d?.phase]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const leaveTable = () => {
    table.leave();
    setChosen(new Set());
    setView("setup");
  };
  const start = () => {
    setGame({ deal: dz.dealDdz(0, rng), level, totals: [0, 0, 0], deals, dealNo: 1, result: null });
    setChosen(new Set());
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !d) {
    return (
      <>
        <GameMenu
          label="Dou Dizhu"
          glyph={GLYPH}
          title="Dou Dizhu"
          tagline="斗地主 · fight the landlord"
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
              <MenuChoice<number> label="Deals" value={deals} onChange={setDeals} options={DDZ_DEALS.map((n) => ({ value: n, label: `${n} deals` }))} />
              <MenuChoice<dz.DdzLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How Dou Dizhu plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Seventeen cards each, three left over. Bid 1, 2 or 3 to be the landlord; the top bidder takes the three cards and plays alone against the other two.",
                "Cards rank 3 up to 10, J Q K A, then 2, the small joker and the big joker. Suits don't count.",
                "The landlord leads. Beat the last play with the same kind and size, higher — or pass. When both others pass, you lead again.",
                "Kinds: singles, pairs, triples (alone, with a single or with a pair), straights of five or more (3 to A), three or more pairs in a row, two or more triples in a row (with as many singles or pairs), and four with two.",
                "A bomb (four of a kind) beats anything but a bigger bomb; the rocket (both jokers) beats everything.",
                "First out wins for their side. The stake is the bid, doubled for each bomb or rocket and for a spring. The landlord wins or loses double.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const mine = d.hands[0]!;
  const yourTurn = d.turn === 0 && (d.phase === "bid" || d.phase === "play") && linked;
  const picked = mine.filter((c) => chosen.has(c.id));
  const why = d.phase === "play" && yourTurn && picked.length ? dz.checkPlay(d, picked) : null;
  const best = Math.max(0, ...d.bids.map((b) => b ?? 0));
  const role = (s: number) => (d.landlord === null ? "" : s === d.landlord ? " · landlord" : " · peasant");
  // This round of plays starts after the last two passes in a row (or at the deal's first lead).
  const roundStart = (() => {
    for (let i = d.history.length - 1; i > 0; i--) if ("pass" in d.history[i]! && "pass" in d.history[i - 1]!) return i + 1;
    return 0;
  })();
  const lastBySeat = (s: number) => {
    for (let i = d.history.length - 1; i >= roundStart; i--) if (d.history[i]!.seat === s) return d.history[i]!;
    return null;
  };
  const pick = (c: Card) => {
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(c.id)) n.delete(c.id);
      else n.add(c.id);
      return n;
    });
    setNote(null);
  };
  const play = () => {
    if (online) table.act(`play ${picked.map((c) => c.id).join(" ")}`);
    else setGame((g) => (g ? settle({ ...g, deal: dz.playDdz(g.deal, picked) }) : g));
    setChosen(new Set());
    setNote(null);
    clack("place");
    haptic(8);
  };
  const pass = () => {
    if (online) table.act("pass");
    else setGame((g) => (g ? { ...g, deal: dz.passDdz(g.deal) } : g));
    setChosen(new Set());
    setNote(null);
  };
  const coach = () => {
    if (d.phase === "bid") {
      const b = dz.ddzBotBid(d, 3);
      return setNote(b ? `The coach would bid ${b}.` : "The coach would pass.");
    }
    const p = dz.ddzBotPlay(d, 3, rng);
    if (!p) return setNote("The coach would pass.");
    setChosen(new Set(p.map((c) => c.id)));
    setNote(`Play ${KIND[dz.classify(p)!.kind]}.`);
  };
  const bidNow = (b: number) => {
    if (online) table.act(`bid ${b}`);
    else setGame((g) => (g ? { ...g, deal: dz.bidDdz(g.deal, b) } : g));
  };
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (d.phase === "redeal") return "Nobody bid: dealing again…";
    if (d.phase === "done") return `${NAMES[d.winner!]} ${d.winner === 0 ? "go" : "goes"} out.`;
    if (d.phase === "bid") return d.turn === 0 ? `Your bid${best ? ` (beat ${best})` : ""}: be the landlord?` : `${NAMES[d.turn]} is bidding…`;
    if (d.turn !== 0) return `${NAMES[d.turn]} to play…`;
    if (!d.current) return "Your lead: play any combination.";
    return `Beat ${NAMES[d.current.seat]}'s ${describe(d.current)}, or pass.`;
  })();

  return (
    <>
      <CardStage label="Dou Dizhu">
        {(L) => {
          const card = Math.round(L.tableCard * 0.72);
          const handW = L.handCard(Math.max(mine.length, 12));
          const showPlay = (s: number) => {
            const h = d.phase === "play" ? lastBySeat(s) : null;
            return (
              <div
                key={s}
                aria-label={`${NAMES[s]}: ${h ? ("pass" in h ? "passed" : describe(h)) : "nothing yet"}`}
                style={{ minHeight: card * 1.45, display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {h &&
                  ("pass" in h ? <span style={{ opacity: 0.7, fontSize: 15 }}>Pass</span> : <CardFan cards={h.cards} cardWidth={card} maxWidth={L.width * (s === 0 ? 0.9 : 0.46)} back={cardBack} />)}
              </div>
            );
          };
          const middle = (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%", alignItems: "center" }}>
              {d.landlord !== null && (
                <div aria-label="The landlord's three cards" style={{ display: "flex", gap: 4, alignItems: "center", opacity: 0.9 }}>
                  <span style={{ fontSize: 12, opacity: 0.7, marginRight: 4 }}>Kitty</span>
                  <CardFan cards={d.kitty} cardWidth={Math.round(card * 0.62)} maxWidth={card * 2.4} back={cardBack} />
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", width: "100%", gap: 6 }}>
                {showPlay(2)}
                {showPlay(1)}
              </div>
              {showPlay(0)}
            </div>
          );
          const bidding =
            d.phase === "bid" && yourTurn ? (
              <ChoiceRow label="Your bid" columns={4}>
                <ChoiceButton onClick={() => bidNow(0)}>Pass</ChoiceButton>
                {[1, 2, 3].map((b) => (
                  <ChoiceButton key={b} disabled={b <= best} gold={b === 3} onClick={() => bidNow(b)} label={`Bid ${b}`}>
                    {b}
                  </ChoiceButton>
                ))}
              </ChoiceRow>
            ) : null;
          const panel = (
            <>
              <InfoCard label={`Deal ${game.dealNo} of ${game.deals}${d.stake ? ` · stake ${d.stake}${d.bombs ? ` ×${2 ** d.bombs}` : ""}` : ""}`} live compact={L.compact}>
                <span>{status}</span>
                {(note || why) && <Note>{note ?? why}</Note>}
              </InfoCard>
              {bidding}
              {d.phase === "play" && (
                <ButtonRow compact={L.compact}>
                  {!online && (
                    <TableButton onClick={coach} disabled={!yourTurn}>
                      Coach
                    </TableButton>
                  )}
                  <TableButton onClick={pass} disabled={!yourTurn || !dz.canPass(d)}>
                    Pass
                  </TableButton>
                  <TableButton gold onClick={play} disabled={!yourTurn || !picked.length || why !== null}>
                    Play
                  </TableButton>
                </ButtonRow>
              )}
              {d.phase === "bid" && !online && (
                <ButtonRow compact={L.compact}>
                  <TableButton onClick={coach} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                </ButtonRow>
              )}
              <TableLinks
                bubbleTitle="Dou Dizhu"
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
              coin={<MenuCoin glyph={GLYPH} label="Dou Dizhu menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={[2, 1].map((s) => (
                <OppChip
                  key={s}
                  name={`${NAMES[s]}${role(s)}`}
                  sub={`${d.hands[s]!.length} cards · ${game.totals[s]} pts${d.phase === "bid" && d.bids[s] !== null ? ` · bid ${d.bids[s] || "pass"}` : ""}`}
                  cards={d.hands[s]!.length}
                  back={cardBack}
                  active={d.turn === s && (d.phase === "bid" || d.phase === "play")}
                  label={`${NAMES[s]}${role(s)}: ${d.hands[s]!.length} cards, ${game.totals[s]} points`}
                />
              ))}
              middle={middle}
              hand={<CardFan cards={mine} cardWidth={handW} maxWidth={L.width} selected={chosen} onPick={pick} back={cardBack} label="Your hand" />}
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={`${online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}${role(0)}`}
                  sub={`${mine.length} cards · ${game.totals[0]} pts`}
                  active={yourTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {d.phase === "done" && game.result && (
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
              : `${game.result.landlordWon ? "The landlord wins" : "The peasants win"}${game.result.spring ? " — spring!" : ""}`
          }
          subtitle={`${NAMES.map((n, i) => `${n} ${game.result!.delta[i]! > 0 ? "+" : ""}${game.result!.delta[i]} (${game.totals[i]})`).join(" · ")}`}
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
                  else setGame((g) => (g ? { ...g, dealNo: g.dealNo + 1, result: null, deal: dz.dealDdz((g.deal.first + 1) % 3, rng) } : g));
                  setChosen(new Set());
                  setNote(null);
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
  if (g.deal.phase !== "done" || g.result) return g;
  const result = dz.ddzResult(g.deal);
  return { ...g, result, totals: g.totals.map((t, i) => t + result.delta[i]!) };
}
