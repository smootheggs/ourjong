import { useEffect, useState } from "react";
import { poker as pk } from "@ourjong/cardgames";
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
import { pokerAction, pokerSeats } from "@ourjong/seats";
import { RECONNECTING } from "../ui/duel/together";
import { PlayingCard } from "../ui/cards/PlayingCard";

const GLYPH = "♣";
const BOT_NAMES = ["Ada", "Bo", "Cleo", "Dev", "Eli"];
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;
const STACK = 1000;
const START_BB = 20;

interface Game {
  readonly t: pk.Tournament;
  readonly level: pk.PokerLevel;
}

/**
 * Texas hold'em, no limit: you against one to five bots, 1,000 chips each, blinds 10/20 doubling
 * every ten hands. Fold, check or call, or raise (a minimum raise, half the pot, the pot, or all in).
 */
export function PokerApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const { cardBack } = useSettings();
  const [level, setLevel] = useState<pk.PokerLevel>(() => getSettings().botLevel as pk.PokerLevel);
  const [bots, setBots] = useState(3);
  const [localGame, setGame] = useState<Game | null>(null);
  const table = useSeatPlay(pokerSeats, {
    title: "Texas Hold'em",
    glyph: GLYPH,
    hint: "Two to six devices, bots in empty seats",
    summary: () => "No limit · 1,000 chips each · blinds 10/20, doubling every ten hands",
  });
  const online = table.online;
  const game: Game | null = online ? table.together.view : localGame;
  const linked = !online || table.together.connected;
  const [view, setView] = useState<"setup" | "table">("setup");
  const [raising, setRaising] = useState(false);
  const [rules, setRules] = useState(false);
  const [deck, setDeck] = useState(false);
  const rng = Math.random;

  const t = game?.t ?? null;
  const h = t?.hand ?? null;
  const champion = t ? pk.tournamentWinner(t) : null;
  const youOut = !!h && h.street === "showdown" && h.seats[0]!.chips === 0;
  // Across devices a player who's out watches the rest of the table.
  const done = champion !== null || (!online && youOut);
  const localDone = !!localGame && (pk.tournamentWinner(localGame.t) !== null || (localGame.t.hand?.street === "showdown" && localGame.t.hand.seats[0]!.chips === 0));
  useEffect(() => onResumable?.((localGame !== null && !localDone) || online), [localGame, localDone, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);

  // The bots act in turn.
  useEffect(() => {
    if (online || !active || view !== "table" || !game || !h || h.street === "showdown" || h.turn === 0) return;
    const id = setTimeout(() => {
      setGame((g) => {
        if (!g || !g.t.hand || g.t.hand.street === "showdown" || g.t.hand.turn === 0) return g;
        const hand = pk.act(g.t.hand, pk.pokerBot(g.t.hand, g.level, rng));
        clack("soft");
        return { ...g, t: { ...g.t, hand } };
      });
    }, 700);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, h]);

  useEffect(() => {
    if (h?.street === "showdown" && h.awards?.some((a) => a.seat === 0)) chime();
  }, [h?.street, h?.awards]);

  if (!active) return null;
  if (table.lobby) return table.lobby;

  const leaveTable = () => {
    table.leave();
    setRaising(false);
    setView("setup");
  };
  const start = () => {
    const tour = pk.nextHand(pk.newTournament(bots + 1, STACK, START_BB, rng), START_BB, rng);
    setGame({ t: tour, level });
    setRaising(false);
    setView("table");
  };

  if ((view === "setup" && !online) || !game || !t || !h) {
    return (
      <>
        <GameMenu
          label="Poker"
          glyph={GLYPH}
          title="Texas Hold'em"
          tagline={`No limit · you and ${bots} bot${bots > 1 ? "s" : ""}`}
          primary={table.modeChoice}
          startLabel={table.mode === "together" ? "Start Game" : "Deal me in"}
          onStart={table.mode === "together" ? table.openLobby : start}
          onResume={localGame && !localDone && table.mode === "local" ? () => setView("table") : null}
          onHall={onExit}
          links={[
            { label: "How it plays", onClick: () => setRules(true) },
            { label: "Deck", onClick: () => setDeck(true) },
          ]}
        >
          {table.mode === "local" && (
            <>
              <MenuChoice<number> label="Players" value={bots} onChange={setBots} options={[1, 2, 3, 5].map((n) => ({ value: n, label: n === 1 ? "Heads-up" : `${n + 1} players` }))} />
              <MenuChoice<pk.PokerLevel> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
            </>
          )}
        </GameMenu>
        {rules && (
          <Panel label="How hold'em plays" glyph={GLYPH} title="How it plays" onDismiss={() => setRules(false)} actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}>
            <RuleList
              items={[
                "Everyone starts with 1,000 chips; the last one with chips wins. Blinds start at 10 and 20 and double every ten hands.",
                "Two cards each, face down. A round of betting, then three shared cards (the flop), another round, a fourth (the turn), another, the fifth (the river), and a last round.",
                "On your turn: fold, check (when nothing is bet), call, or raise — at least by the last raise, up to all your chips.",
                "At the showdown the best five cards from your two and the five shared win. Hands from high card, pair, two pair, three of a kind, straight, flush, full house, four of a kind, to straight flush.",
                "Short of chips you can still go all in; the extra goes in a side pot you can't win.",
              ]}
            />
          </Panel>
        )}
        {deck && <DeckOptions glyph={GLYPH} onClose={() => setDeck(false)} />}
      </>
    );
  }

  const me = h.seats[0]!;
  const yourTurn = h.street !== "showdown" && h.turn === 0 && linked;
  const o = yourTurn ? pk.options(h) : null;
  const pot = pk.potTotal(h);
  const act = (a: pk.PokerAction) => {
    if (online) table.act(pokerAction(a));
    else setGame((g) => (g && g.t.hand ? { ...g, t: { ...g.t, hand: pk.act(g.t.hand, a) } } : g));
    setRaising(false);
    clack(a.kind === "fold" ? "soft" : "place");
    haptic(8);
  };
  const nextHand = () => (online ? table.act("next") : setGame((g) => (g ? { ...g, t: pk.nextHand(g.t, START_BB, rng) } : g)));
  const name = (i: number) => (online ? table.together.names[i]! : i === 0 ? "You" : BOT_NAMES[i - 1]!);
  const lastWord = (i: number) => {
    for (let k = h.log.length - 1; k >= 0; k--) if (h.log[k]!.seat === i) return h.log[k]!.text;
    return "";
  };
  const shown = h.street === "showdown" && h.seats.filter((s) => !s.folded && !s.out).length > 1;
  const status = (() => {
    if (!linked) return RECONNECTING;
    if (h.street === "showdown") {
      return (h.awards ?? []).map((a) => `${name(a.seat)} ${a.seat === 0 ? "win" : "wins"} ${a.amount}${a.hand ? ` with ${a.hand.toLowerCase()}` : ""}`).join("; ") + ".";
    }
    if (online && youOut) return "You're out of chips: watch the rest, or leave the table.";
    if (yourTurn) return o!.canCheck ? "Your turn: check or bet." : `Your turn: ${o!.call} to call.`;
    return `${name(h.turn)} is thinking…`;
  })();
  const raiseTo = (fraction: number) => Math.min(o!.maxTo, Math.max(o!.minTo, Math.round((h.toCall + pot * fraction) / h.bb) * h.bb));

  return (
    <>
      <CardStage label="Poker">
        {(L) => {
          const card = Math.floor(Math.min(L.width / 6, L.height * (L.mode === "landscape" ? 0.18 : 0.12), 110));
          const hole = Math.floor(Math.min(L.width / 3.4, L.height * (L.mode === "landscape" ? 0.22 : 0.16), 130));
          const middle = (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <div role="group" aria-label="The board" style={{ display: "flex", gap: 6 }}>
                {Array.from({ length: 5 }, (_, i) =>
                  h.board[i] ? (
                    <div key={h.board[i]!.id} style={{ animation: "oj-card-play 240ms ease-out both" }}>
                      <PlayingCard card={h.board[i]} width={card} />
                    </div>
                  ) : (
                    <div key={`e${i}`} style={{ width: card, height: Math.round(card * 1.4), borderRadius: card * 0.06, border: "1px dashed rgba(var(--th-hi-rgb,255,255,255),0.18)" }} />
                  ),
                )}
              </div>
              <span style={{ fontSize: 16, fontWeight: 700, color: "var(--th-gold-soft, #ffe3a1)" }}>Pot {pot.toLocaleString()}</span>
              {shown && (
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
                  {h.seats.map((s, i) =>
                    i === 0 || s.folded || s.out ? null : (
                      <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                        <CardFan cards={s.hole} cardWidth={Math.floor(card * 0.7)} maxWidth={card * 1.4} label={`${name(i)}'s cards`} />
                        <span style={{ fontSize: 12 }}>
                          {name(i)}: {pk.handName(pk.bestHand([...s.hole, ...h.board]).score)}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          );
          const buttons = done ? (
            <ButtonRow compact={L.compact}>
              {online ? (
                <TableButton gold onClick={table.together.net.again} disabled={!table.together.isHost}>
                  {table.together.isHost ? "New game" : "The host deals again"}
                </TableButton>
              ) : (
                <TableButton gold onClick={start}>
                  New game
                </TableButton>
              )}
            </ButtonRow>
          ) : h.street === "showdown" ? (
            <ButtonRow compact={L.compact}>
              <TableButton gold onClick={nextHand}>
                Next hand
              </TableButton>
            </ButtonRow>
          ) : raising && o ? (
            <ButtonRow compact={L.compact}>
              <TableButton onClick={() => setRaising(false)}>Back</TableButton>
              <TableButton onClick={() => act({ kind: "raise", to: o.minTo })}>{o.minTo}</TableButton>
              <TableButton onClick={() => act({ kind: "raise", to: raiseTo(0.5) })}>½ pot</TableButton>
              <TableButton onClick={() => act({ kind: "raise", to: raiseTo(1) })}>Pot</TableButton>
              <TableButton gold onClick={() => act({ kind: "raise", to: o.maxTo })}>
                All in
              </TableButton>
            </ButtonRow>
          ) : (
            <ButtonRow compact={L.compact}>
              <TableButton onClick={() => act({ kind: "fold" })} disabled={!yourTurn || !!o?.canCheck}>
                Fold
              </TableButton>
              <TableButton onClick={() => act(o?.canCheck ? { kind: "check" } : { kind: "call" })} disabled={!yourTurn}>
                {o && !o.canCheck ? `Call ${o.call}` : "Check"}
              </TableButton>
              <TableButton gold onClick={() => setRaising(true)} disabled={!yourTurn || !o?.canRaise}>
                {o?.canCheck && h.toCall === 0 ? "Bet" : "Raise"}
              </TableButton>
            </ButtonRow>
          );
          const panel = (
            <>
              <InfoCard label="Table" live compact={L.compact}>
                <span>{done ? (champion === 0 ? "You have every chip. You win!" : "You're out of chips.") : status}</span>
                {!L.compact && (
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "rgba(var(--th-ink-rgb, 244,239,224), 0.65)" }}>
                    Hand {t.handNo} · blinds {h.sb}/{h.bb}
                  </p>
                )}
              </InfoCard>
              {buttons}
              <TableLinks
                bubbleTitle="Hold'em"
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
              coin={<MenuCoin glyph={GLYPH} label="Poker menu" onClick={() => (online ? leaveTable() : setView("setup"))} compact={L.compact} />}
              top={h.seats.slice(1).map((s, k) => {
                const i = k + 1;
                const tag = s.out ? "out" : s.folded ? "folded" : s.chips === 0 ? "all in" : lastWord(i);
                return (
                  <OppChip
                    key={i}
                    name={name(i)}
                    badge={h.button === i ? " Ⓓ" : undefined}
                    sub={`${s.chips.toLocaleString()}${s.bet ? ` · bet ${s.bet}` : ""}${tag ? ` · ${tag}` : ""}`}
                    cards={s.out || s.folded ? 0 : 2}
                    back={cardBack}
                    active={h.turn === i && h.street !== "showdown"}
                  />
                );
              })}
              middle={middle}
              hand={<CardFan cards={me.hole} cardWidth={hole} maxWidth={hole * 2.3} back={cardBack} label="Your cards" />}
              panel={panel}
              you={
                <SeatBar
                  icon={<CardSeatIcon back={cardBack} />}
                  name={`${online ? (table.together.net.room?.seats[0]?.name ?? "You") : "You"}${h.button === 0 ? " Ⓓ" : ""}`}
                  sub={`${me.chips.toLocaleString()} chips${me.bet ? ` · bet ${me.bet}` : ""}${me.folded ? " · folded" : ""}${h.board.length ? ` · ${pk.handName(pk.bestHand([...me.hole, ...h.board]).score).toLowerCase()}` : ""}`}
                  active={yourTurn}
                />
              }
            />
          );
        }}
      </CardStage>
      {done && (
        <Panel
          label="Game over"
          glyph={GLYPH}
          title={champion === 0 ? "You win the table!" : online && champion !== null ? `${name(champion)} wins the table` : "You're out"}
          subtitle={`After ${t.handNo} hands.`}
          actions={
            online ? (
              <PanelButton onClick={table.together.net.again} disabled={!table.together.isHost}>
                {table.together.isHost ? "Play again" : "The host deals again"}
              </PanelButton>
            ) : (
              <PanelButton onClick={start}>Play again</PanelButton>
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
