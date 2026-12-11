import { CARD_H, CARD_W, PAPER } from "./faces";

/**
 * The back of the deck: SlothLynx's own two-way design in the traditional manner — a white border,
 * a fine diamond lattice with a rosette at every crossing, a framed oval medallion and a flourish
 * in each corner, so it reads the same either way up.
 */
export type BackColor = "red" | "blue";
export const BACK_INK: Record<BackColor, string> = { red: "#a8232d", blue: "#22408a" };

export function CardBack({ color, patternId }: { color: BackColor; patternId: string }) {
  const ink = BACK_INK[color];
  const x0 = 15;
  const y0 = 15;
  const w = CARD_W - 30;
  const h = CARD_H - 30;
  const cx = CARD_W / 2;
  const cy = CARD_H / 2;
  const corners: readonly (readonly [number, number, number])[] = [
    [x0, y0, 0],
    [x0 + w, y0, 90],
    [x0 + w, y0 + h, 180],
    [x0, y0 + h, 270],
  ];
  return (
    <g>
      <defs>
        <pattern id={patternId} x={cx} y={cy} width={22} height={22} patternUnits="userSpaceOnUse">
          <rect width={22} height={22} fill={ink} />
          <path d="M11 0 L22 11 L11 22 L0 11 Z" fill="none" stroke={PAPER} strokeWidth={1} opacity={0.85} />
          <circle cx={11} cy={11} r={2.4} fill="none" stroke={PAPER} strokeWidth={0.9} />
          <circle cx={11} cy={11} r={0.9} fill={PAPER} />
          {[0, 22].map((x) => [0, 22].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r={1.7} fill={PAPER} />))}
        </pattern>
      </defs>
      <rect x={x0} y={y0} width={w} height={h} rx={7} fill={`url(#${patternId})`} />
      <rect x={x0} y={y0} width={w} height={h} rx={7} fill="none" stroke={ink} strokeWidth={3} />
      <rect x={x0 + 5} y={y0 + 5} width={w - 10} height={h - 10} rx={4} fill="none" stroke={PAPER} strokeWidth={1.4} />
      <rect x={x0 + 8} y={y0 + 8} width={w - 16} height={h - 16} rx={3} fill="none" stroke={PAPER} strokeWidth={0.7} />
      {/* Corner flourishes: a quarter rosette tucked into each corner. */}
      {corners.map(([x, y, turn]) => (
        <g key={turn} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <path d="M8 8 h34 a34 34 0 0 1 -34 34 z" fill={ink} stroke={PAPER} strokeWidth={1.4} />
          <path d="M8 8 h22 a22 22 0 0 1 -22 22 z" fill="none" stroke={PAPER} strokeWidth={0.9} />
          <path d="M8 8 L30 30" stroke={PAPER} strokeWidth={0.9} />
          <circle cx={17} cy={17} r={3} fill={PAPER} />
        </g>
      ))}
      {/* The medallion. */}
      <ellipse cx={cx} cy={cy} rx={58} ry={76} fill={ink} stroke={PAPER} strokeWidth={3} />
      <ellipse cx={cx} cy={cy} rx={51} ry={69} fill="none" stroke={PAPER} strokeWidth={1} strokeDasharray="1.5 4" strokeLinecap="round" />
      <ellipse cx={cx} cy={cy} rx={44} ry={62} fill="none" stroke={PAPER} strokeWidth={1.2} />
      {Array.from({ length: 12 }, (_, i) => (
        <ellipse key={i} cx={cx} cy={cy - 22} rx={6} ry={20} fill="none" stroke={PAPER} strokeWidth={1.3} transform={`rotate(${i * 30} ${cx} ${cy})`} />
      ))}
      <circle cx={cx} cy={cy} r={10} fill={PAPER} />
      <circle cx={cx} cy={cy} r={6} fill={ink} />
      <circle cx={cx} cy={cy} r={2.5} fill={PAPER} />
      {[-1, 1].map((s) => (
        <g key={s} transform={`rotate(${s === 1 ? 0 : 180} ${cx} ${cy})`}>
          <path d={`M${cx - 16} ${cy - 76} q 16 -16 32 0 q -16 -6 -32 0 z`} fill={PAPER} />
          <circle cx={cx} cy={cy - 88} r={3.4} fill={PAPER} />
        </g>
      ))}
    </g>
  );
}
