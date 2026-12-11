import type { CSSProperties } from "react";
import type { Card } from "@ourjong/cards";
import { PlayingCard } from "./PlayingCard";
import type { BackColor } from "./CardBack";
import { CARD_H, CARD_W } from "./faces";

/**
 * How far apart the cards of a hand sit: as wide as `maxWidth` allows, but never further apart
 * than `spread` card widths (so a short hand doesn't scatter) nor closer than a corner index.
 */
export function fanSpacing(count: number, cardWidth: number, maxWidth: number, spread = 0.62): number {
  if (count <= 1) return 0;
  const fit = (maxWidth - cardWidth) / (count - 1);
  return Math.max(cardWidth * 0.2, Math.min(cardWidth * spread, fit));
}

export interface CardFanProps<C extends Card = Card> {
  readonly cards: readonly C[];
  readonly cardWidth: number;
  /** The room the hand has; it overlaps more as it grows. */
  readonly maxWidth: number;
  /** Face down (an opponent's hand). */
  readonly faceDown?: boolean;
  readonly back?: BackColor;
  /** A gentle arc, as a hand is held. */
  readonly arc?: boolean;
  readonly selected?: ReadonlySet<number>;
  /** Ids that can't be played now, greyed. */
  readonly muted?: ReadonlySet<number>;
  readonly onPick?: (card: C) => void;
  /** Cards start in the deck at this offset and slide into place (a deal), one after another. */
  readonly dealFrom?: { readonly x: number; readonly y: number };
  readonly style?: CSSProperties;
  readonly label?: string;
}

/** A hand of cards, overlapped left to right, each still tappable on its visible strip. */
export function CardFan<C extends Card = Card>({ cards, cardWidth, maxWidth, faceDown, back, arc, selected, muted, onPick, dealFrom, style, label }: CardFanProps<C>) {
  const n = cards.length;
  const gap = fanSpacing(n, cardWidth, maxWidth);
  const height = Math.round((cardWidth * CARD_H) / CARD_W);
  const width = n === 0 ? cardWidth : cardWidth + gap * (n - 1);
  const mid = (n - 1) / 2;
  const tilt = arc && n > 1 ? Math.min(3, 36 / n) : 0;
  return (
    <div role="group" aria-label={label} style={{ position: "relative", width, height: height + (arc ? cardWidth * 0.18 : 0), margin: "0 auto", ...style }}>
      {cards.map((card, i) => {
        const off = i - mid;
        const angle = off * tilt;
        const drop = arc ? off * off * cardWidth * 0.008 : 0;
        const deal: CSSProperties | undefined = dealFrom
          ? ({
              animation: `oj-card-deal 360ms cubic-bezier(.2,.7,.3,1) both`,
              animationDelay: `${i * 70}ms`,
              ["--oj-from-x" as string]: `${dealFrom.x - i * gap}px`,
              ["--oj-from-y" as string]: `${dealFrom.y}px`,
            } as CSSProperties)
          : undefined;
        return (
          <div key={card.id} style={{ position: "absolute", left: i * gap, top: drop, transform: angle ? `rotate(${angle}deg)` : undefined, transformOrigin: "50% 120%", zIndex: i }}>
            <div style={deal}>
              <PlayingCard
                card={card}
                faceDown={faceDown}
                back={back}
                width={cardWidth}
                selected={selected?.has(card.id)}
                muted={muted?.has(card.id)}
                onClick={onPick ? () => onPick(card) : undefined}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Seats round a trick: south is you. */
export type TrickSeat = "south" | "west" | "north" | "east";

/** The cards played to the current trick, each in front of the seat that played it. */
export function TrickArea({ plays, cardWidth, back }: { plays: readonly { seat: TrickSeat; card: Card }[]; cardWidth: number; back?: BackColor }) {
  const h = Math.round((cardWidth * CARD_H) / CARD_W);
  const width = Math.round(cardWidth * 2.9);
  const height = h * 2 + 6;
  const at: Record<TrickSeat, CSSProperties> = {
    south: { left: (width - cardWidth) / 2, bottom: 0 },
    north: { left: (width - cardWidth) / 2, top: 0 },
    west: { left: 0, top: (height - h) / 2, transform: "rotate(-8deg)" },
    east: { right: 0, top: (height - h) / 2, transform: "rotate(8deg)" },
  };
  return (
    <div role="group" aria-label="The trick" style={{ position: "relative", width, height }}>
      {plays.map(({ seat, card }, i) => (
        <div key={card.id} style={{ position: "absolute", zIndex: i, ...at[seat] }}>
          <div style={{ animation: "oj-card-play 220ms ease-out both" }}>
            <PlayingCard card={card} width={cardWidth} back={back} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Keyframes for dealing and playing; render once on any screen that shows cards. */
export function CardStyles() {
  return (
    <style>{`
@keyframes oj-card-deal { from { transform: translate(var(--oj-from-x, 0), var(--oj-from-y, -200px)) rotate(-6deg); opacity: 0; } 20% { opacity: 1; } to { transform: none; opacity: 1; } }
@keyframes oj-card-play { from { transform: scale(1.12); opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { [style*="oj-card-deal"], [style*="oj-card-play"] { animation: none !important; } }
`}</style>
  );
}
