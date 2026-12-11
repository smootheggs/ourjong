import { useMemo, useState } from "react";
import { SUITS, makeDeck, shuffle, sortCards } from "@ourjong/cards";
import type { Card } from "@ourjong/cards";
import { PlayingCard } from "./PlayingCard";
import { CardFan, CardStyles, TrickArea } from "./CardFan";

/**
 * A sheet of every card, both backs, a hand and a trick: opened with `?preview=cards`, for
 * checking the deck by eye. Not linked from the app.
 */
export function CardsPreview() {
  const deck = useMemo(() => makeDeck({ jokers: 2 }), []);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const hand = useMemo(() => sortCards(shuffle(makeDeck(), "preview").slice(0, 13)), []);
  const trick = useMemo(() => shuffle(makeDeck(), "trick").slice(0, 4), []);
  const toggle = (card: Card) =>
    setPicked((now) => {
      const next = new Set(now);
      if (!next.delete(card.id)) next.add(card.id);
      return next;
    });
  const width = Math.min(96, Math.floor((window.innerWidth - 40) / 7));
  return (
    <div style={{ minHeight: "100vh", background: "var(--th-room, #0f3d2e)", color: "var(--th-ink, #f3ead2)", padding: 16, boxSizing: "border-box", fontFamily: "system-ui" }}>
      <CardStyles />
      <h1 style={{ fontSize: 18, margin: "4px 0 12px" }}>The SlothLynx deck</h1>
      {SUITS.map((suit) => (
        <div key={suit} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
          {deck
            .filter((c) => "suit" in c && c.suit === suit)
            .map((c) => (
              <PlayingCard key={c.id} card={c} width={width} />
            ))}
        </div>
      ))}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 20 }}>
        {deck
          .filter((c) => !("suit" in c))
          .map((c) => (
            <PlayingCard key={c.id} card={c} width={width} />
          ))}
        <PlayingCard back="red" width={width} />
        <PlayingCard back="blue" width={width} />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", marginBottom: 24 }}>
        <PlayingCard card={deck[0]} width={180} />
        <PlayingCard card={deck[12]} width={180} />
        <PlayingCard card={deck[24]} width={180} />
        <PlayingCard back="red" width={180} />
        <PlayingCard back="blue" width={180} />
        <TrickArea cardWidth={70} plays={trick.map((card, i) => ({ card, seat: (["south", "west", "north", "east"] as const)[i]! }))} />
      </div>
      <div style={{ paddingTop: 30 }}>
        <CardFan cards={hand} cardWidth={78} maxWidth={Math.min(window.innerWidth - 32, 900)} arc selected={picked} onPick={toggle} dealFrom={{ x: 0, y: -260 }} label="Your hand" />
      </div>
    </div>
  );
}
