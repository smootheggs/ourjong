import { useEffect, useState } from "react";
import type { DominoNet } from "../dominoes/net";
import { RECONNECTING } from "../ui/duel/together";
import { offiziers as of, skat as sk } from "@ourjong/cardgames";
import type { Suit } from "@ourjong/cards";
import { cardName } from "@ourjong/cards";
import { useSettings } from "../settings";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { Panel, PanelButton, PanelLink, PanelLinks } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { TrickArea } from "../ui/cards/CardFan";
import { CardSeatIcon, CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DeckOptions } from "../ui/cards/DeckOptions";
import { PlayingCard } from "../ui/cards/PlayingCard";
import { ChoiceButton, ChoiceRow, Note, SUIT_GLYPH, suitColor, useTrickPause } from "./shared";

const GLYPH = "♦";
const NAMES = ["You", "Rival"];
const SUITS: Suit[] = ["clubs", "spades", "hearts", "diamonds"];

export interface OffiziersGame {
  readonly deal: of.OffiziersDeal;
  readonly level: of.OffiziersLevel;
  readonly totals: readonly [number, number];
  readonly deals: number;
  readonly dealNo: number;
  readonly result: of.OffiziersResult | null;
}

export function newOffiziersGame(level: of.OffiziersLevel, deals: number): OffiziersGame {
  return { deal: of.dealOffiziers(1, Math.random), level, totals: [0, 0], deals, dealNo: 1, result: null };
}

export const offiziersFinished = (g: OffiziersGame) => !!g.result && g.dealNo >= g.deals;

const gameText = (g: of.OffiziersDeal["game"]) => (!g ? "" : g.kind === "grand" ? "Grand" : `${SUIT_GLYPH[(g as { suit: Suit }).suit]} trump`);

/**
 * Offiziersskat on the table: each player's eight piles in a row (yours at the bottom), the trick
 * between them. Tap a lit pile to play its top card.
 */
export function OffiziersTable({
  game,
  setGame,
  active,
  onMenu,
  onExit,
  onAgain,
  net,
  rival = "Rival",
}: {
  /** Across devices: moves go to the room's host. */
  net?: DominoNet;
  /** The other player's name. */
  rival?: string;
  game: OffiziersGame;
  setGame: (f: (g: OffiziersGame | null) => OffiziersGame | null) => void;
  active: boolean;
  onMenu: () => void;
  onExit: () => void;
  onAgain: () => void;
}) {
  const { cardBack } = useSettings();
  const [lifted, setLifted] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [deck, setDeck] = useState(false);
  const d = game.deal;
  const pause = useTrickPause(d.lastTrick);
  const actor = d.phase === "declare" ? of.forehandOf(d.dealer) : d.phase === "kontra" ? d.dealer : d.turn;
  const finished = offiziersFinished(game);

  useEffect(() => {
    if (net || !active || pause || d.phase === "done" || actor === 0) return;
    const id = setTimeout(() => {
      setGame((g) => {
        if (!g) return g;
        const x = g.deal;
        let deal = x;
        if (x.phase === "declare" && of.forehandOf(x.dealer) === 1) deal = of.declareOffiziers(x, of.offiziersBotDeclare(x));
        else if (x.phase === "kontra" && x.dealer === 1) deal = of.answerKontra(x, of.offiziersBotKontra(x, g.level));
        else if (x.phase === "play" && x.turn === 1) {
          deal = of.playOffiziers(x, of.offiziersBotPlay(x, g.level, Math.random));
          clack("place");
        } else return g;
        return settle({ ...g, deal });
      });
    }, 700);
    return () => clearTimeout(id);
  }, [active, pause, d, actor, setGame]);

  useEffect(() => {
    if (d.phase === "done") chime();
  }, [d.phase]);

  const yourTurn = !pause && actor === 0 && d.phase !== "done" && (!net || net.linked);
  const playable = yourTurn && d.phase === "play" ? of.playablePiles(d) : [];
  const act = (f: (x: of.OffiziersDeal) => of.OffiziersDeal, action: string) => {
    if (net) net.act(action);
    else setGame((g) => (g ? settle({ ...g, deal: f(g.deal) }) : g));
    setLifted(null);
    setNote(null);
  };
  const tapPile = (i: number) => {
    if (!playable.includes(i)) return;
    if (lifted === i) {
      act((x) => of.playOffiziers(x, i), `play ${i}`);
      clack("place");
      haptic(8);
    } else setLifted(i);
  };
  const coach = () => {
    if (d.phase === "declare") {
      const g = of.offiziersBotDeclare(d);
      setNote(`The coach would call ${g.kind === "grand" ? "a grand" : `${SUIT_GLYPH[(g as { suit: Suit }).suit]} trump`}.`);
    } else if (d.phase === "kontra") setNote(of.offiziersBotKontra(d, 3) ? "The coach would say Kontra." : "The coach would play on.");
    else if (d.phase === "play") {
      const i = of.offiziersBotPlay(d, 3, Math.random);
      setLifted(i);
      setNote(`The coach would play the ${cardName(d.piles[0]![i]!.up!)}.`);
    }
  };
  const shownTrick = d.trick.length === 0 && pause && d.lastTrick ? d.lastTrick : d.trick;
  const cardPts = (s: number) => d.won[s]!.reduce((n, c) => n + sk.cardPoints(c), 0);
  const status = (() => {
    if (net && !net.linked) return RECONNECTING;
    if (d.phase === "done") return "All sixteen tricks are played.";
    if (pause && d.lastTrick) return `${d.turn === 0 ? "You take" : "Your rival takes"} the trick.`;
    if (d.phase === "declare") return actor === 0 ? "You're forehand: name trump from your first four cards." : "Your rival is choosing trump…";
    if (d.phase === "kontra") return actor === 0 ? `${gameText(d.game)} — say Kontra to double it?` : "Your rival may say Kontra…";
    if (d.turn === 0) return d.trick.length ? "Your card: tap a lit pile." : "Your lead: tap a pile.";
    return "Your rival to play.";
  })();

  return (
    <>
      <CardStage label="Offiziersskat">
        {(L) => {
          const card = Math.floor(Math.max(34, Math.min(L.width / 9, L.height * (L.mode === "landscape" ? 0.13 : 0.085), 96)));
          const peek = Math.round(card * 0.16);
          const row = (seat: number) => {
            const rows = d.piles[seat]!;
            return (
              <div role="group" aria-label={seat === 0 ? "Your piles" : "Your rival's piles"} style={{ display: "flex", gap: Math.max(3, Math.round(card * 0.1)), justifyContent: "center" }}>
                {rows.map((p, i) => {
                  const dealt = d.phase !== "declare" || i < 4;
                  const can = seat === 0 && playable.includes(i);
                  const lift = seat === 0 && lifted === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      className="ojk-btn"
                      disabled={!can}
                      onClick={() => tapPile(i)}
                      aria-label={`Pile ${i + 1}: ${dealt && p.up ? cardName(p.up) : "empty"}${dealt && p.down ? ", a card under it" : ""}${can ? ", can play" : ""}`}
                      style={{
                        position: "relative",
                        width: card,
                        height: Math.round(card * 1.4) + peek,
                        padding: 0,
                        border: 0,
                        background: "transparent",
                        opacity: 1,
                        cursor: can ? "pointer" : "default",
                        transform: lift ? `translateY(-${peek * 2}px)` : undefined,
                        transition: "transform 140ms ease",
                      }}
                    >
                      {dealt && p.down && (
                        <span style={{ position: "absolute", left: 0, top: seat === 0 ? peek : 0 }}>
                          <PlayingCard width={card} back={cardBack} />
                        </span>
                      )}
                      {dealt && p.up && (
                        <span style={{ position: "absolute", left: 0, top: seat === 0 ? 0 : peek, borderRadius: card * 0.07, boxShadow: can ? "0 0 0 2px rgba(242,177,52,0.7)" : "none" }}>
                          <PlayingCard card={p.up} width={card} selected={lift} muted={seat === 0 && yourTurn && d.phase === "play" && !can} />
                        </span>
                      )}
                      {!dealt && <span style={{ position: "absolute", inset: 0, borderRadius: card * 0.07, border: "1px dashed rgba(255,255,255,0.2)" }} />}
                    </button>
                  );
                })}
              </div>
            );
          };
          const middle = (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", gap: 8, width: "100%", height: "100%" }}>
              {row(1)}
              <TrickArea cardWidth={card} back={cardBack} plays={shownTrick.map((p) => ({ seat: p.seat === 0 ? ("south" as const) : ("north" as const), card: p.card }))} />
            </div>
          );
          const choices =
            yourTurn && d.phase === "declare" ? (
              <ChoiceRow label="Name the game" columns={5}>
                {SUITS.map((s) => (
                  <ChoiceButton key={s} onClick={() => act((x) => of.declareOffiziers(x, { kind: "suit", suit: s }), `declare suit ${s}`)} label={`${s} trump`}>
                    <span style={{ color: suitColor(s), fontSize: 22 }}>{SUIT_GLYPH[s]}</span>
                  </ChoiceButton>
                ))}
                <ChoiceButton onClick={() => act((x) => of.declareOffiziers(x, { kind: "grand" }), "declare grand")}>Grand</ChoiceButton>
              </ChoiceRow>
            ) : yourTurn && d.phase === "kontra" ? (
              <ChoiceRow label="Kontra" columns={2}>
                <ChoiceButton onClick={() => act((x) => of.answerKontra(x, false), "kontra no")}>Play on</ChoiceButton>
                <ChoiceButton gold onClick={() => act((x) => of.answerKontra(x, true), "kontra yes")}>
                  Kontra!
                </ChoiceButton>
              </ChoiceRow>
            ) : null;
          const panel = (
            <>
              <InfoCard label={`Deal ${game.dealNo} of ${game.deals}${d.game ? ` · ${gameText(d.game)}${d.kontra ? " · Kontra" : ""}` : ""}`} live compact={L.compact}>
                <span>{status}</span>
                {note && <Note>{note}</Note>}
              </InfoCard>
              {choices}
              <ButtonRow compact={L.compact}>
                {!net && (
                  <TableButton onClick={coach} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                )}
                {d.phase === "play" && (
                  <TableButton gold onClick={() => lifted !== null && tapPile(lifted)} disabled={lifted === null || !yourTurn}>
                    Play
                  </TableButton>
                )}
              </ButtonRow>
              <TableLinks
                links={[
                  { label: net ? "Leave table" : "Menu", onClick: onMenu },
                  { label: "Deck", onClick: () => setDeck(true) },
                  { label: "Game Hall", onClick: onExit },
                ]}
              />
            </>
          );
          const declarer = of.forehandOf(d.dealer);
          return (
            <CardTableLayout
              layout={L}
              coin={<MenuCoin glyph={GLYPH} label="Offiziersskat menu" onClick={onMenu} compact={L.compact} />}
              top={
                <OppChip
                  name={`${net ? rival : NAMES[1]}${declarer === 1 ? " · declarer" : " · deals"}`}
                  sub={`${cardPts(1)} pts · ${game.totals[1]} total`}
                  cards={0}
                  back={cardBack}
                  active={actor === 1 && d.phase !== "done"}
                  label={`Your rival: ${cardPts(1)} card points, ${game.totals[1]} in total`}
                />
              }
              middle={middle}
              hand={row(0)}
              panel={panel}
              you={<SeatBar icon={<CardSeatIcon back={cardBack} />} name={`You${declarer === 0 ? " · declarer" : " · deal"}`} sub={`${cardPts(0)} pts · ${game.totals[0]} total`} active={yourTurn} />}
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
              ? game.totals[0] > game.totals[1]
                ? "You win!"
                : game.totals[0] < game.totals[1]
                  ? "Your rival wins"
                  : "A tie"
              : `${game.result.winner === 0 ? "You win" : "Your rival wins"} ${game.result.value}`
          }
          subtitle={`Declarer ${game.result.points} points${game.result.schneider ? " · schneider" : ""}${game.result.schwarz ? " · schwarz" : ""}${d.kontra ? " · Kontra" : ""} — You ${game.totals[0]} · Rival ${game.totals[1]}`}
          actions={
            finished ? (
              <PanelButton onClick={net ? net.again : onAgain} disabled={!!net && !net.isHost}>
                {net && !net.isHost ? "The host deals again" : "Play again"}
              </PanelButton>
            ) : (
              <PanelButton
                onClick={() => {
                  if (net) net.act("next");
                  else setGame((g) => (g ? { ...g, dealNo: g.dealNo + 1, result: null, deal: of.dealOffiziers(1 - g.deal.dealer, Math.random) } : g));
                  setLifted(null);
                  setNote(null);
                }}
              >
                Next deal
              </PanelButton>
            )
          }
        >
          <PanelLinks>
            <PanelLink onClick={onMenu}>Menu</PanelLink>
            <PanelLink onClick={onExit}>Game Hall</PanelLink>
          </PanelLinks>
        </Panel>
      )}
      {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
    </>
  );
}

function settle(g: OffiziersGame): OffiziersGame {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = of.offiziersResult(g.deal);
  const totals: [number, number] = [g.totals[0], g.totals[1]];
  totals[result.winner as 0 | 1] += result.value;
  return { ...g, result, totals };
}
