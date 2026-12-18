import { useEffect, useState } from "react";
import { bridge as br } from "@ourjong/cardgames";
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
import { bridgeSeats, callAction } from "@ourjong/seats";
import { RECONNECTING } from "../ui/duel/together";
import { ChoiceButton, ChoiceRow, Note, useTrickPause } from "./shared";

const GLYPH = "♠♥";
const LOCAL_NAMES = ["You", "West", "North", "East"];
const SEATS: TrickSeat[] = ["south", "west", "north", "east"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;
/** The auction table's columns, as bridge writes them. */
const COLUMNS = [1, 2, 3, 0];

interface Game {
  readonly deal: br.BridgeDeal;
  readonly level: br.BridgeLevel;
  /** North–South and East–West totals for this Chicago. */
  readonly totals: readonly [number, number];
  readonly scored: boolean;
  readonly last: { readonly ns: number; readonly text: string } | null;
}

const strainText = (s: br.Strain) => br.STRAIN_SYMBOL[s];
const contractText = (c: br.Contract) => `${c.level}${strainText(c.strain)}${c.doubled === 2 ? "XX" : c.doubled === 1 ? "X" : ""} by ${br.SEAT_NAMES[c.declarer]}`;
const strainColor = (s: br.Strain) => (s === "H" || s === "D" ? "#e0544c" : "inherit");

/**
 * Bridge: you (South) and North against two bots, four deals of Chicago. Bid with the box, then
 * play: when your side declares you play both your hand and North's.
 */
export function BridgeApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<br.BridgeLevel>(() => getSettings().botLevel as br.BridgeLevel);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(bridgeSeats, { title: "Bridge", glyph: GLYPH, summary: () => "Four deals of Chicago · you sit across from your partner" });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const NAMES = online ? table.together.names : LOCAL_NAMES;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [lifted, setLifted] = useState<number | null>(null);
  const [bidLevel, setBidLevel] = useState(1);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rng = Math.random;
  const d = game?.deal ?? null;
  const finished = !!game && game.scored && d!.number >= 4;
  const localFinished = !!localGame && localGame.scored && localGame.deal.number >= 4;
  useEffect(() => onResumable?.((localGame !== null && !localFinished) || online), [localGame, localFinished, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);
  const pause = useTrickPause(d?.lastTrick ?? null, 1200);

  const human = (deal: br.BridgeDeal, seat: number) => (online ? br.controller(deal, seat) === 0 : deal.contract && br.side(deal.contract.declarer) === 0 ? br.side(seat) === 0 : seat === 0);
  const botToMove = !!d && !pause && ((d.phase === "auction" && d.turn !== 0) || (d.phase === "play" && !human(d, d.turn)));

  useEffect(() => {
    if (online || !active || view !== "table" || !d || !botToMove) return;
    const id = setTimeout(
      () => {
        setGame((g) => {
          if (!g) return g;
          const x = g.deal;
          if (x.phase === "auction" && x.turn !== 0) return settle({ ...g, deal: br.makeCall(x, br.bridgeBotCall(x, g.level)) });
          if (x.phase === "play" && !human(x, x.turn)) {
            clack("place");
            return settle({ ...g, deal: br.playBridge(x, br.bridgeBotPlay(x, g.level, rng)) });
          }
          return g;
        });
      },
      d.phase === "auction" ? 650 : 600,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, d, botToMove]);

  useEffect(() => {
    if (d?.phase === "done" || d?.phase === "passed") chime();
  }, [d?.phase]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const leaveTable = () => {
    table.leave();
    setLifted(null);
    setView("setup");
  };
  const start = () => {
    setGame({ deal: br.dealBridge(1, rng), level, totals: [0, 0], scored: false, last: null });
    setLifted(null);
    setNote(null);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !d) {
    return (
      <>
        <GameMenu
          label="Bridge"
          glyph={GLYPH}
          title="Bridge"
          tagline="Contract bridge · four deals of Chicago"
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
          {table.mode === "local" && <MenuChoice<br.BridgeLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />}
        </GameMenu>
        {rules && (
          <Panel label="How Bridge plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "You (South) and North against East and West. Thirteen cards each.",
                "The auction: bid a level (1–7, the tricks over six you'll take) and a strain (♣ ♦ ♥ ♠ or no trumps), each bid higher than the last. Pass, Double their bid, or Redouble. Three passes end it.",
                "The last bid is the contract. Whoever of that side named the strain first declares; their partner is dummy, laid face up after the first lead. The declarer plays both hands — when your side declares, so do you.",
                "Make the contract: trick points (♣♦ 20, ♥♠ 30, NT 40 then 30), plus 300 for a game (500 vulnerable) or 50 for a part-score, and slam bonuses. Go down: the defenders score 50 or 100 a trick, more when doubled.",
                "The bots bid naturally: open with 12, 1NT is 15–17, raise with support, and look for game with 25 between partners.",
                "Chicago: four deals. Nobody is vulnerable on the first, North–South on the second, East–West on the third, everyone on the fourth.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const c = d.contract;
  const trump = br.trumpSuit(d);
  const myTurn = !pause && linked && ((d.phase === "auction" && d.turn === 0) || (d.phase === "play" && human(d, d.turn)));
  const playingFrom = d.phase === "play" && myTurn ? d.turn : null;
  const playable = playingFrom !== null ? br.bridgePlayable(d) : [];
  const legal = d.phase === "auction" ? br.legalCalls(d) : [];
  const canCall = (call: br.Call) => myTurn && legal.some((x) => br.callText(x) === br.callText(call));
  const call = (x: br.Call) => {
    if (online) table.act(callAction(x));
    else setGame((g) => (g ? settle({ ...g, deal: br.makeCall(g.deal, x) }) : g));
    setNote(null);
    clack("soft");
  };
  const play = (card: SuitCard) => {
    if (online) table.act(`play ${card.id}`);
    else setGame((g) => (g ? settle({ ...g, deal: br.playBridge(g.deal, card) }) : g));
    setLifted(null);
    setNote(null);
    clack("place");
    haptic(8);
  };
  const tap = (card: SuitCard) => {
    if (!playable.some((x) => x.id === card.id)) return;
    if (lifted === card.id) play(card);
    else setLifted(card.id);
  };
  const coach = () => {
    if (d.phase === "auction") {
      const x = br.bridgeBotCall(d, 3);
      if ("bid" in x) setBidLevel(x.bid.level);
      setNote(`The coach would say ${br.callText(x) === "Dbl" ? "Double" : br.callText(x) === "Rdbl" ? "Redouble" : br.callText(x)}.`);
    } else if (d.phase === "play") {
      const x = br.bridgeBotPlay(d, 3, rng);
      setLifted(x.id);
      setNote(`The coach would play the ${cardName(x)}${d.turn === 2 ? " from North" : ""}.`);
    }
  };
  // The hand shown face up in the middle: North when we declare, dummy when they do.
  const shownSeat = online
    ? c && d.phase !== "auction" && br.dummyShown(d) && br.dummyOf(d) !== 0
      ? br.dummyOf(d)!
      : null
    : c && d.phase !== "auction"
      ? br.side(c.declarer) === 0
        ? 2
        : br.dummyShown(d)
          ? br.dummyOf(d)!
          : null
      : null;
  const shownTrick = d.trick.length === 0 && pause && d.lastTrick ? d.lastTrick : d.trick;
  const vul = (s: 0 | 1) => (d.vulnerable[s] ? "vulnerable" : "not vulnerable");
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (d.phase === "passed") return "Everyone passed: the deal is thrown in.";
    if (d.phase === "done") return "All thirteen tricks are played.";
    if (pause && d.lastTrick) {
      const w = br.bridgeTrickWinner(d.lastTrick, trump);
      return `${NAMES[w]} ${w === 0 ? "win" : "wins"} the trick.`;
    }
    if (d.phase === "auction") return d.turn === 0 ? "Your call." : `${NAMES[d.turn]} is thinking…`;
    if (myTurn) return d.turn === 2 ? `Play from ${NAMES[2]}'s hand.` : d.trick.length ? "Your card." : "Your lead.";
    return `${NAMES[d.turn]} to play.`;
  })();

  return (
    <>
      <CardStage label="Bridge">
        {(L) => {
          const card = L.tableCard;
          const handW = L.handCard(Math.max(d.hands[0]!.length, 10));
          const auctionTable = (
            <table aria-label="The auction" style={{ borderCollapse: "collapse", fontSize: L.compact ? 14 : 16, minWidth: Math.min(L.width, 320) }}>
              <thead>
                <tr>
                  {COLUMNS.map((s) => (
                    <th key={s} style={{ padding: "2px 10px", color: d.dealer === s ? "var(--th-gold, #ffd978)" : "inherit", fontWeight: 700 }}>
                      {br.SEAT_NAMES[s]}
                      {br.side(s) === 0 ? (d.vulnerable[0] ? " ●" : "") : d.vulnerable[1] ? " ●" : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const cells: (string | null)[] = Array.from({ length: COLUMNS.indexOf(d.dealer) }, () => null);
                  d.calls.forEach((x) => cells.push(br.callText(x.call)));
                  if (d.phase === "auction") cells.push("?");
                  const rows: (string | null)[][] = [];
                  for (let i = 0; i < cells.length; i += 4) rows.push(cells.slice(i, i + 4));
                  return rows.map((row, i) => (
                    <tr key={i}>
                      {[0, 1, 2, 3].map((k) => {
                        const t = row[k] ?? "";
                        const strain = br.STRAINS.find((s) => t.endsWith(br.STRAIN_SYMBOL[s]) && /^\d/.test(t));
                        return (
                          <td key={k} style={{ textAlign: "center", padding: "2px 10px", color: strain ? strainColor(strain) : t === "?" ? "var(--th-gold, #ffd978)" : "inherit" }}>
                            {t}
                          </td>
                        );
                      })}
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          );
          const shownHand =
            shownSeat !== null ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                <span style={{ fontSize: 12, opacity: 0.75 }}>
                  {NAMES[shownSeat]}
                  {shownSeat === br.dummyOf(d) ? " · dummy" : ""}
                </span>
                <CardFan
                  cards={d.hands[shownSeat]!}
                  cardWidth={Math.round(card * 0.72)}
                  maxWidth={L.width}
                  selected={lifted !== null && playingFrom === shownSeat ? new Set([lifted]) : undefined}
                  muted={new Set(playingFrom === shownSeat ? d.hands[shownSeat]!.filter((x) => !playable.some((p) => p.id === x.id)).map((x) => x.id) : d.hands[shownSeat]!.map((x) => x.id))}
                  onPick={playingFrom === shownSeat ? tap : undefined}
                  back={cardBack}
                  label={`${NAMES[shownSeat]}'s hand`}
                />
              </div>
            ) : null;
          const middle =
            d.phase === "auction" || d.phase === "passed" ? (
              auctionTable
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%" }}>
                {shownHand}
                <TrickArea cardWidth={Math.round(card * (shownHand ? 0.85 : 1))} back={cardBack} plays={shownTrick.map((p) => ({ seat: SEATS[p.seat]!, card: p.card }))} />
              </div>
            );
          const box =
            d.phase === "auction" && myTurn ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <ChoiceRow label="Level" columns={7}>
                  {[1, 2, 3, 4, 5, 6, 7].map((lv) => (
                    <ChoiceButton key={lv} pressed={bidLevel === lv} disabled={!br.STRAINS.some((s) => canCall(br.bid(lv, s)))} onClick={() => setBidLevel(lv)} label={`Level ${lv}`}>
                      {lv}
                    </ChoiceButton>
                  ))}
                </ChoiceRow>
                <ChoiceRow label="Strain" columns={5}>
                  {br.STRAINS.map((s) => (
                    <ChoiceButton key={s} disabled={!canCall(br.bid(bidLevel, s))} onClick={() => call(br.bid(bidLevel, s))} label={`Bid ${bidLevel} ${s === "NT" ? "no trumps" : s}`}>
                      <span style={{ color: strainColor(s) }}>
                        {bidLevel}
                        {strainText(s)}
                      </span>
                    </ChoiceButton>
                  ))}
                </ChoiceRow>
                <ChoiceRow label="Other calls" columns={3}>
                  <ChoiceButton gold onClick={() => call(br.PASS)}>
                    Pass
                  </ChoiceButton>
                  <ChoiceButton disabled={!canCall(br.DOUBLE)} onClick={() => call(br.DOUBLE)}>
                    Double
                  </ChoiceButton>
                  <ChoiceButton disabled={!canCall(br.REDOUBLE)} onClick={() => call(br.REDOUBLE)}>
                    Redouble
                  </ChoiceButton>
                </ChoiceRow>
              </div>
            ) : null;
          const panel = (
            <>
              <InfoCard label={`Deal ${d.number} of 4 · ${c ? contractText(c) : `Us ${vul(0)}, them ${vul(1)}`}`} live compact={L.compact}>
                <span>{status}</span>
                {c && d.phase === "play" && (
                  <span style={{ display: "block", fontSize: 13, opacity: 0.8 }}>
                    Tricks: us {d.tricks[0]}, them {d.tricks[1]} · need {c.level + 6}
                  </span>
                )}
                {note && <Note>{note}</Note>}
              </InfoCard>
              {box}
              <ButtonRow compact={L.compact}>
                {!online && (
                  <TableButton onClick={coach} disabled={!myTurn}>
                    Coach
                  </TableButton>
                )}
                {d.phase === "play" && (
                  <TableButton
                    gold
                    onClick={() => {
                      const x = playingFrom !== null ? d.hands[playingFrom]!.find((y) => y.id === lifted) : null;
                      if (x) tap(x);
                    }}
                    disabled={lifted === null || !myTurn}
                  >
                    Play
                  </TableButton>
                )}
              </ButtonRow>
              <TableLinks
                bubbleTitle="Bridge"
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
              coin={<MenuCoin glyph={GLYPH} label="Bridge menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={[1, 2, 3].map((s) => (
                <OppChip
                  key={s}
                  name={`${NAMES[s]}${s === 2 ? " · partner" : ""}`}
                  sub={
                    d.phase === "auction"
                      ? d.dealer === s
                        ? "dealer"
                        : `${d.hands[s]!.length} cards`
                      : `${d.hands[s]!.length} cards${c && s === br.dummyOf(d) ? " · dummy" : c && s === c.declarer ? " · declarer" : ""}`
                  }
                  cards={s === shownSeat ? 0 : d.hands[s]!.length}
                  back={cardBack}
                  active={d.turn === s && (d.phase === "auction" || d.phase === "play")}
                />
              ))}
              middle={middle}
              hand={
                <CardFan
                  cards={d.hands[0]!}
                  cardWidth={handW}
                  maxWidth={L.width}
                  selected={lifted !== null && playingFrom === 0 ? new Set([lifted]) : undefined}
                  muted={new Set(playingFrom === 0 ? d.hands[0]!.filter((x) => !playable.some((p) => p.id === x.id)).map((x) => x.id) : [])}
                  onPick={tap}
                  back={cardBack}
                  label="Your hand"
                />
              }
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={`${online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}${d.dealer === 0 && d.phase === "auction" ? " · dealer" : ""}${c && c.declarer === 0 ? " · declarer" : c && br.dummyOf(d) === 0 ? " · dummy" : ""}`}
                  sub={`HCP ${br.hcp(d.hands[0]!)} · Us ${game.totals[0]} · Them ${game.totals[1]}`}
                  active={myTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {(d.phase === "done" || d.phase === "passed") && game.scored && !pause && (
        <Panel
          label={finished ? "Chicago over" : "Deal over"}
          glyph={GLYPH}
          title={
            finished
              ? game.totals[0] > game.totals[1]
                ? `You and ${NAMES[2]} win the Chicago!`
                : game.totals[0] < game.totals[1]
                  ? `${NAMES[1]} and ${NAMES[3]} win the Chicago`
                  : "The Chicago is tied"
              : (game.last?.text ?? "")
          }
          subtitle={`Us ${game.totals[0]} · Them ${game.totals[1]}${finished && game.last ? ` · last deal: ${game.last.text}` : ""}`}
          actions={
            finished ? (
              online ? (
                <PanelButton onClick={table.together.net.again} disabled={!table.together.isHost}>
                  {table.together.isHost ? "Play again" : "The host deals again"}
                </PanelButton>
              ) : (
                <PanelButton onClick={start}>New Chicago</PanelButton>
              )
            ) : (
              <PanelButton
                onClick={() => {
                  if (online) table.act("next");
                  else setGame((g) => (g ? { ...g, deal: br.dealBridge(g.deal.number + 1, rng), scored: false } : g));
                  setLifted(null);
                  setNote(null);
                  setBidLevel(1);
                }}
              >
                Deal {d.number + 1}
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
  const d = g.deal;
  if ((d.phase !== "done" && d.phase !== "passed") || g.scored) return g;
  if (d.phase === "passed") return { ...g, scored: true, last: { ns: 0, text: "Passed out" } };
  const r = br.dealResult(d);
  const c = d.contract!;
  const need = c.level + 6;
  const over = r.tricks - need;
  const text = `${contractText(c)}${over === 0 ? " made" : over > 0 ? ` made +${over}` : ` down ${-over}`}: ${r.ns >= 0 ? `us +${r.ns}` : `them +${-r.ns}`}`;
  const totals: [number, number] = [g.totals[0] + Math.max(0, r.ns), g.totals[1] + Math.max(0, -r.ns)];
  return { ...g, totals, scored: true, last: { ns: r.ns, text } };
}
