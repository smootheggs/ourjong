import { useId } from "react";
import type { CSSProperties } from "react";
import type { Card } from "@ourjong/cards";
import { cardName } from "@ourjong/cards";
import { CARD_H, CARD_W, CardFace, PAPER } from "./faces";
import { CardBack } from "./CardBack";
import type { BackColor } from "./CardBack";

export interface PlayingCardProps {
  /** The card; leave it out (or set `faceDown`) to show the back. */
  readonly card?: Card;
  readonly faceDown?: boolean;
  readonly back?: BackColor;
  /** Width in CSS pixels; the height follows at 7 : 5. */
  readonly width: number;
  /** Lifted out of the hand, with a gold edge. */
  readonly selected?: boolean;
  /** Greyed: can't be played now. */
  readonly muted?: boolean;
  /** A tap; without it the card is a picture, not a button. */
  readonly onClick?: () => void;
  readonly style?: CSSProperties;
  readonly className?: string;
  readonly label?: string;
}

/** A single playing card: the face from `faces.tsx` or the back from `CardBack.tsx`. */
export function PlayingCard({ card, faceDown, back = "red", width, selected, muted, onClick, style, className, label }: PlayingCardProps) {
  // SVG ids must be unique in the page and plain (React's ids carry colons).
  const id = `ojc${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const showFace = card !== undefined && !faceDown;
  const height = Math.round((width * CARD_H) / CARD_W);
  const name = label ?? (showFace ? cardName(card) : "A face-down card");
  const svg = (
    <svg viewBox={`0 0 ${CARD_W} ${CARD_H}`} width={width} height={height} style={{ display: "block" }} aria-hidden>
      <rect x={1} y={1} width={CARD_W - 2} height={CARD_H - 2} rx={15} fill={PAPER} stroke={selected ? "#d4a73a" : "#cfc8b8"} strokeWidth={selected ? 6 : 2} />
      {showFace ? <CardFace card={card} clipId={`${id}c`} /> : <CardBack color={back} patternId={`${id}p`} />}
    </svg>
  );
  const box: CSSProperties = {
    width,
    height,
    borderRadius: width * 0.06,
    boxShadow: selected ? "0 10px 22px rgba(0,0,0,.42), 0 0 0 2px rgba(212,167,58,.55)" : "0 2px 6px rgba(0,0,0,.35)",
    transform: selected ? `translateY(${-Math.round(height * 0.14)}px)` : undefined,
    transition: "transform 140ms ease, box-shadow 140ms ease, filter 140ms ease",
    filter: muted ? "grayscale(.55) brightness(.72)" : undefined,
    flex: "0 0 auto",
    padding: 0,
    border: 0,
    background: "transparent",
    ...style,
  };
  if (!onClick)
    return (
      <div className={className} style={box} role="img" aria-label={name} data-card={showFace ? cardName(card) : "back"}>
        {svg}
      </div>
    );
  return (
    <button
      type="button"
      className={className}
      style={{ ...box, cursor: "pointer" }}
      onClick={onClick}
      aria-label={name}
      aria-pressed={selected ?? undefined}
      data-card={showFace ? cardName(card) : "back"}
    >
      {svg}
    </button>
  );
}
