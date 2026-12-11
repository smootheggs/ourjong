import type { Card, JokerCard, Rank, Suit, SuitCard } from "@ourjong/cards";
import { isJoker, rankIndex } from "@ourjong/cards";
import { INK_BLACK, INK_RED, SPADE_OUTLINE, SuitMark, suitInk } from "./suits";

/**
 * Card faces in the traditional style of a casino deck: serif corner indices in both corners, the
 * classic pip layouts (pips past the middle printed upside down), a large ornate ace of spades,
 * and double-ended court cards in red, blue and gold. The court figures and the ace's ornament are
 * SlothLynx's own drawings, not copies of any maker's deck.
 *
 * Everything is drawn in a 250 × 350 box (the 2.5 × 3.5 in poker size).
 */
export const CARD_W = 250;
export const CARD_H = 350;
const MID_X = CARD_W / 2;
const MID_Y = CARD_H / 2;

export const PAPER = "#fffdf7";
const BLUE = "#25418a";
const GOLD = "#e2a72a";
const SKIN = "#f6dcb9";
const SERIF = "Georgia, 'Noto Serif', 'Times New Roman', serif";

/** Pip centres for 2 to 10, card units; pips below the middle are printed upside down. */
const L = 80;
const C = MID_X;
const R = 170;
const T = 80;
const B = 270;
const Q1 = T + (B - T) / 3;
const Q2 = T + ((B - T) * 2) / 3;
const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  2: [
    [C, T],
    [C, B],
  ],
  3: [
    [C, T],
    [C, MID_Y],
    [C, B],
  ],
  4: [
    [L, T],
    [R, T],
    [L, B],
    [R, B],
  ],
  5: [
    [L, T],
    [R, T],
    [C, MID_Y],
    [L, B],
    [R, B],
  ],
  6: [
    [L, T],
    [R, T],
    [L, MID_Y],
    [R, MID_Y],
    [L, B],
    [R, B],
  ],
  7: [
    [L, T],
    [R, T],
    [C, (T + MID_Y) / 2],
    [L, MID_Y],
    [R, MID_Y],
    [L, B],
    [R, B],
  ],
  8: [
    [L, T],
    [R, T],
    [C, (T + MID_Y) / 2],
    [L, MID_Y],
    [R, MID_Y],
    [C, (B + MID_Y) / 2],
    [L, B],
    [R, B],
  ],
  9: [
    [L, T],
    [R, T],
    [L, Q1],
    [R, Q1],
    [C, MID_Y],
    [L, Q2],
    [R, Q2],
    [L, B],
    [R, B],
  ],
  10: [
    [L, T],
    [R, T],
    [C, (T + Q1) / 2],
    [L, Q1],
    [R, Q1],
    [L, Q2],
    [R, Q2],
    [C, (Q2 + B) / 2],
    [L, B],
    [R, B],
  ],
};

/** The rank and suit in the top-left corner, and turned round in the bottom-right. */
function CornerIndex({ rank, suit }: { rank: Rank; suit: Suit }) {
  const ink = suitInk(suit);
  const text = rankIndex(rank);
  const ten = text === "10";
  const corner = (
    <g>
      <text x={29} y={56} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={ten ? 40 : 46} letterSpacing={ten ? -4 : 0} style={{ fill: ink }}>
        {text}
      </text>
      <SuitMark suit={suit} x={29} y={80} size={27} />
    </g>
  );
  return (
    <>
      {corner}
      <g transform={`rotate(180 ${MID_X} ${MID_Y})`}>{corner}</g>
    </>
  );
}

function PipFace({ card }: { card: SuitCard }) {
  if (card.rank === 1) return <AceFace suit={card.suit} />;
  const pips = PIPS[card.rank] ?? [];
  return (
    <>
      {pips.map(([x, y], i) => (
        <SuitMark key={i} suit={card.suit} x={x} y={y} size={46} flip={y > MID_Y + 1} />
      ))}
    </>
  );
}

/**
 * Every ace is one large pip; the ace of spades' is larger, with a fine line traced inside its
 * edge and a curl of filigree in the middle, as the ace of spades traditionally is.
 */
function AceFace({ suit }: { suit: Suit }) {
  if (suit !== "spades") return <SuitMark suit={suit} x={MID_X} y={MID_Y} size={78} />;
  const size = 132;
  const inset = 0.84;
  return (
    <g>
      <SuitMark suit="spades" x={MID_X} y={MID_Y} size={size} />
      {/* The same spade, smaller, as a fine paper-coloured line just inside the edge. */}
      <g transform={`translate(${MID_X} ${MID_Y - 3}) scale(${inset}) translate(${-MID_X} ${-MID_Y})`}>
        <g transform={`translate(${MID_X - size / 2} ${MID_Y - size / 2}) scale(${size / 100})`} style={{ fill: "none", stroke: PAPER, strokeWidth: 1.6 }}>
          <path d={SPADE_OUTLINE} />
        </g>
      </g>
      {/* Filigree: a scroll either side of a centre leaf. */}
      <g fill="none" stroke={PAPER} strokeWidth={2} strokeLinecap="round">
        <path
          d={`M${MID_X} ${MID_Y - 30} C ${MID_X - 9} ${MID_Y - 14} ${MID_X - 9} ${MID_Y + 2} ${MID_X} ${MID_Y + 14} C ${MID_X + 9} ${MID_Y + 2} ${MID_X + 9} ${MID_Y - 14} ${MID_X} ${MID_Y - 30} Z`}
        />
        <path
          d={`M${MID_X - 6} ${MID_Y + 6} C ${MID_X - 22} ${MID_Y + 2} ${MID_X - 34} ${MID_Y - 8} ${MID_X - 28} ${MID_Y - 20} C ${MID_X - 24} ${MID_Y - 27} ${MID_X - 15} ${MID_Y - 22} ${MID_X - 18} ${MID_Y - 15}`}
        />
        <path
          d={`M${MID_X + 6} ${MID_Y + 6} C ${MID_X + 22} ${MID_Y + 2} ${MID_X + 34} ${MID_Y - 8} ${MID_X + 28} ${MID_Y - 20} C ${MID_X + 24} ${MID_Y - 27} ${MID_X + 15} ${MID_Y - 22} ${MID_X + 18} ${MID_Y - 15}`}
        />
      </g>
      <circle cx={MID_X} cy={MID_Y + 24} r={3} style={{ fill: PAPER }} />
    </g>
  );
}

/** Line art: every shape of a court figure has the same dark outline. */
const OUTLINE = { stroke: INK_BLACK, strokeWidth: 1.6, strokeLinejoin: "round" as const };

function Face({ cy = 94, lips }: { cy?: number; lips?: boolean }) {
  return (
    <g>
      <ellipse cx={MID_X} cy={cy} rx={15.5} ry={18.5} fill={SKIN} {...OUTLINE} />
      <path d={`M${MID_X - 9} ${cy - 3} h6 M${MID_X + 3} ${cy - 3} h6`} stroke={INK_BLACK} strokeWidth={1.8} strokeLinecap="round" />
      <path d={`M${MID_X - 1} ${cy} q 3.5 3.5 0 7`} fill="none" stroke={INK_BLACK} strokeWidth={1.2} strokeLinecap="round" />
      {lips ? (
        <path d={`M${MID_X - 4} ${cy + 11} q4 3 8 0 q-4 -2 -8 0 z`} fill={INK_RED} />
      ) : (
        <path d={`M${MID_X - 5} ${cy + 11} q5 2 10 0`} fill="none" stroke={INK_BLACK} strokeWidth={1.3} strokeLinecap="round" />
      )}
    </g>
  );
}

function Dots({ points, r = 2.2, fill = GOLD }: { points: readonly (readonly [number, number])[]; r?: number; fill?: string }) {
  return (
    <>
      {points.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={fill} stroke={INK_BLACK} strokeWidth={0.6} />
      ))}
    </>
  );
}

/** The upper half of a court figure; the lower half is the same figure turned round. */
function King({ primary, accent }: { primary: string; accent: string }) {
  return (
    <g>
      {/* Sceptre, behind the robe. */}
      <path d="M80 122 L 73 190" stroke={INK_BLACK} strokeWidth={5.5} strokeLinecap="round" />
      <path d="M80 122 L 73 190" stroke={GOLD} strokeWidth={3} strokeLinecap="round" />
      <circle cx={80.5} cy={114} r={7} fill={GOLD} {...OUTLINE} />
      <path d="M80.5 103 v-7 M77 99.5 h7" stroke={INK_BLACK} strokeWidth={1.8} />
      <path d="M62 190 L 63 152 Q 68 133 97 127 L125 139 L153 127 Q 182 133 187 152 L 188 190 Z" fill={primary} {...OUTLINE} />
      <path d="M113 137 L137 137 L135 190 L115 190 Z" fill={accent} {...OUTLINE} />
      <Dots
        points={[
          [125, 148],
          [125, 162],
          [125, 176],
        ]}
      />
      <path d="M70 168 Q 96 158 113 166 M137 166 Q 154 158 180 168" fill="none" stroke={GOLD} strokeWidth={3} />
      <ellipse cx={79} cy={150} rx={7} ry={5.5} fill={SKIN} {...OUTLINE} />
      {/* Ermine collar. */}
      <path d="M97 127 L125 139 L153 127 L149 119 L125 130 L101 119 Z" fill={PAPER} {...OUTLINE} />
      <Dots
        points={[
          [108, 126],
          [125, 134],
          [142, 126],
        ]}
        r={1.4}
        fill={INK_BLACK}
      />
      {/* Hair and beard. */}
      <path d="M108 84 Q 103 98 108 108 L 112 104 Q 110 94 112 86 Z M142 84 Q 147 98 142 108 L 138 104 Q 140 94 138 86 Z" fill={GOLD} {...OUTLINE} />
      <path d="M109 100 Q 111 126 125 130 Q 139 126 141 100 Q 134 110 125 110 Q 116 110 109 100 Z" fill={GOLD} {...OUTLINE} />
      <Face />
      <path d="M117 106 Q 125 101 133 106" fill="none" stroke={INK_BLACK} strokeWidth={2} strokeLinecap="round" />
      {/* Crown. */}
      <path d="M106 77 L103 53 L114 63 L125 46 L136 63 L147 53 L144 77 Z" fill={GOLD} {...OUTLINE} />
      <rect x={105} y={71} width={40} height={8} fill={accent} {...OUTLINE} />
      <Dots
        points={[
          [103, 52],
          [125, 45],
          [147, 52],
        ]}
        r={3}
        fill={INK_RED}
      />
    </g>
  );
}

function Queen({ primary, accent }: { primary: string; accent: string }) {
  return (
    <g>
      {/* Long hair behind the face. */}
      <path d="M106 82 Q 97 112 103 134 L 113 128 Q 108 104 112 86 Z M144 82 Q 153 112 147 134 L 137 128 Q 142 104 138 86 Z" fill={GOLD} {...OUTLINE} />
      <path d="M62 190 L 63 152 Q 68 132 101 125 Q 125 141 149 125 Q 182 132 187 152 L 188 190 Z" fill={primary} {...OUTLINE} />
      <path d="M101 125 Q 125 141 149 125 L 143 152 Q 125 160 107 152 Z" fill={accent} {...OUTLINE} />
      <Dots
        points={[
          [108, 131],
          [116, 136],
          [125, 138],
          [134, 136],
          [142, 131],
        ]}
        r={2}
      />
      <path d="M72 170 Q 98 160 125 168 Q 152 160 178 170" fill="none" stroke={GOLD} strokeWidth={3} />
      {/* A flower in her hand. */}
      <path d="M163 146 Q 166 126 168 110" fill="none" stroke="#3d7a3a" strokeWidth={2.4} />
      <path d="M165 128 q 9 -6 12 2 q -8 3 -12 -2 z" fill="#3d7a3a" />
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx={168} cy={102} rx={4} ry={7} fill={INK_RED} stroke={INK_BLACK} strokeWidth={0.8} transform={`rotate(${a} 168 108)`} />
      ))}
      <circle cx={168} cy={108} r={3} fill={GOLD} stroke={INK_BLACK} strokeWidth={0.8} />
      <ellipse cx={163} cy={150} rx={7} ry={5.5} fill={SKIN} {...OUTLINE} />
      <Face lips />
      {/* Crown of arches. */}
      <path d="M108 77 Q 107 60 115 58 Q 120 67 125 54 Q 130 67 135 58 Q 143 60 142 77 Z" fill={GOLD} {...OUTLINE} />
      <rect x={107} y={72} width={36} height={7} fill={accent} {...OUTLINE} />
      <Dots
        points={[
          [115, 56],
          [125, 51],
          [135, 56],
        ]}
        r={2.8}
        fill={PAPER}
      />
    </g>
  );
}

function Jack({ primary, accent }: { primary: string; accent: string }) {
  return (
    <g>
      {/* Halberd, behind the tunic. */}
      <path d="M170 106 L 177 190" stroke={INK_BLACK} strokeWidth={5} strokeLinecap="round" />
      <path d="M170 106 L 177 190" stroke="#8a5a2b" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M169 108 Q 158 96 168 84 Q 172 96 182 98 Q 176 104 169 108 Z" fill="#c9ccd2" {...OUTLINE} />
      <path d="M63 190 L 64 154 Q 69 135 98 129 L125 137 L152 129 Q 181 135 186 154 L 187 190 Z" fill={primary} {...OUTLINE} />
      <path d="M98 129 L 152 190 L 134 190 L 90 136 Z" fill={accent} {...OUTLINE} />
      <path d="M98 129 L125 137 L152 129 L146 122 L125 129 L104 122 Z" fill={GOLD} {...OUTLINE} />
      <ellipse cx={170} cy={152} rx={7} ry={5.5} fill={SKIN} {...OUTLINE} />
      {/* Short curled hair. */}
      <path d="M108 86 Q 104 104 110 114 L 114 108 Q 111 96 113 88 Z M142 86 Q 146 104 140 114 L 136 108 Q 139 96 137 88 Z" fill={GOLD} {...OUTLINE} />
      <Face cy={96} />
      {/* A soft cap with a feather. */}
      <path d="M145 70 Q 166 46 178 52 Q 166 58 150 76 Z" fill={GOLD} {...OUTLINE} />
      <path d="M103 82 Q 102 60 125 58 Q 150 58 149 78 Q 138 73 125 75 Q 111 75 103 82 Z" fill={accent} {...OUTLINE} />
      <path d="M104 80 Q 125 70 148 78 L 148 84 Q 125 76 104 86 Z" fill={GOLD} {...OUTLINE} />
    </g>
  );
}

/** Where the two halves of a court card meet: a slight diagonal, as on a traditional deck. */
const FRAME = { x: 52, y: 44, w: 146, h: 262 };
const CUT_LEFT = MID_Y + 8;
const CUT_RIGHT = MID_Y - 8;

function CourtFace({ card, clipId }: { card: SuitCard; clipId: string }) {
  const ink = suitInk(card.suit);
  const redSuit = ink === INK_RED;
  const primary = redSuit ? INK_RED : BLUE;
  const accent = redSuit ? BLUE : INK_RED;
  const Figure = card.rank === 13 ? King : card.rank === 12 ? Queen : Jack;
  const half = (
    <g clipPath={`url(#${clipId})`}>
      <g transform={`translate(0 6) translate(${MID_X} ${FRAME.y}) scale(1.06) translate(${-MID_X} ${-FRAME.y})`}>
        <Figure primary={primary} accent={accent} />
      </g>
      <SuitMark suit={card.suit} x={FRAME.x + 17} y={FRAME.y + 19} size={22} />
    </g>
  );
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <path d={`M${FRAME.x} ${FRAME.y} H${FRAME.x + FRAME.w} V${CUT_RIGHT} L${FRAME.x} ${CUT_LEFT} Z`} />
        </clipPath>
      </defs>
      <rect x={FRAME.x} y={FRAME.y} width={FRAME.w} height={FRAME.h} fill={PAPER} />
      {half}
      <g transform={`rotate(180 ${MID_X} ${MID_Y})`}>{half}</g>
      <path d={`M${FRAME.x} ${CUT_LEFT} L${FRAME.x + FRAME.w} ${CUT_RIGHT}`} stroke={ink} strokeWidth={1.6} />
      <rect x={FRAME.x} y={FRAME.y} width={FRAME.w} height={FRAME.h} fill="none" stroke={ink} strokeWidth={2.4} />
      <rect x={FRAME.x + 4} y={FRAME.y + 4} width={FRAME.w - 8} height={FRAME.h - 8} fill="none" stroke={ink} strokeWidth={0.8} />
    </g>
  );
}

function JokerFace({ card }: { card: JokerCard }) {
  const red = card.joker === "red";
  const main = red ? INK_RED : INK_BLACK;
  const second = red ? BLUE : "#5b5b63";
  const letters = "JOKER".split("");
  const corner = (
    <g>
      {letters.map((ch, i) => (
        <text key={i} x={27} y={42 + i * 23} textAnchor="middle" fontFamily={SERIF} fontWeight={700} fontSize={23} style={{ fill: main }}>
          {ch}
        </text>
      ))}
      <path d="M27 160 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1 z" style={{ fill: main }} transform="translate(0 -8) scale(1)" />
    </g>
  );
  return (
    <g>
      {corner}
      <g transform={`rotate(180 ${MID_X} ${MID_Y})`}>{corner}</g>
      {/* A jester's cap with bells, then the face beneath it. */}
      <g transform={`translate(${MID_X} ${MID_Y + 10})`}>
        <path d="M-46 -6 Q -60 -60 -78 -56 Q -54 -86 -14 -30 Z" fill={main} {...OUTLINE} />
        <path d="M46 -6 Q 60 -60 78 -56 Q 54 -86 14 -30 Z" fill={second} {...OUTLINE} />
        <path d="M-20 -24 Q 0 -110 20 -24 Z" fill={red ? GOLD : "#9b9ba3"} {...OUTLINE} />
        <path d="M-50 -2 Q 0 -40 50 -2 L 46 10 Q 0 -22 -46 10 Z" fill={red ? GOLD : "#cfcfd4"} {...OUTLINE} />
        <circle cx={-78} cy={-56} r={6} fill={GOLD} {...OUTLINE} />
        <circle cx={78} cy={-56} r={6} fill={GOLD} {...OUTLINE} />
        <circle cx={0} cy={-106} r={6} fill={GOLD} {...OUTLINE} />
        <ellipse cx={0} cy={26} rx={30} ry={34} fill={SKIN} {...OUTLINE} />
        <path d="M-14 16 q 4 -5 8 0 M6 16 q 4 -5 8 0" fill="none" stroke={INK_BLACK} strokeWidth={2.2} strokeLinecap="round" />
        <circle cx={-15} cy={30} r={5} fill={main} opacity={0.35} />
        <circle cx={15} cy={30} r={5} fill={main} opacity={0.35} />
        <path d="M-14 38 Q 0 52 14 38" fill="none" stroke={INK_BLACK} strokeWidth={2.4} strokeLinecap="round" />
        <path d="M-40 60 L -26 52 L -12 64 L 0 54 L 12 64 L 26 52 L 40 60 L 30 72 L -30 72 Z" fill={second} {...OUTLINE} />
      </g>
    </g>
  );
}

/** Everything printed on a card's face, inside its white stock. */
export function CardFace({ card, clipId }: { card: Card; clipId: string }) {
  if (isJoker(card)) return <JokerFace card={card} />;
  return (
    <>
      <CornerIndex rank={card.rank} suit={card.suit} />
      {card.rank >= 11 ? <CourtFace card={card} clipId={clipId} /> : <PipFace card={card} />}
    </>
  );
}
