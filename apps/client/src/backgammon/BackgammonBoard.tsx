import { BAR, OFF, pointNumber } from "@ourjong/backgammon";
import type { Position, Side } from "@ourjong/backgammon";

/**
 * The backgammon board: a wooden frame, two halves of twelve points (ivory and red), the bar
 * between them and the tray for borne-off checkers on the right. The player at the bottom has
 * their home board at the bottom right and moves anticlockwise, as on a real board.
 *
 * Everything is tappable: a point, the bar or the tray. The table decides what a tap means.
 */
const F = 3; // frame
const PW = 8.4; // point width
const HALF = 6 * PW;
const BAR_W = 9;
const TRAY = 10;
const LEFT = F;
const RIGHT = F + HALF + BAR_W;
const TRAY_X = RIGHT + HALF + F;
export const BG_W = TRAY_X + TRAY + F;
const PL = 41; // point length
const MID = 15; // the band across the middle
export const BG_H = F + 46 + MID + 46 + F;
const R = PW * 0.46;
export const BOARD_ASPECT = BG_W / BG_H;

const IVORY = "#efe3c6";
const RED = "#a3372f";
const FELT = "#1e5a45";
const WOOD = "#5b3a22";

/** Where a point sits for the player at the bottom: its x centre and whether it is on the top row. */
export function pointPlace(index: number, view: Side): { x: number; top: boolean } {
  const n = pointNumber(index, view);
  if (n <= 6) return { x: RIGHT + (6 - n + 0.5) * PW, top: false };
  if (n <= 12) return { x: LEFT + (12 - n + 0.5) * PW, top: false };
  if (n <= 18) return { x: LEFT + (n - 13 + 0.5) * PW, top: true };
  return { x: RIGHT + (n - 19 + 0.5) * PW, top: true };
}

export function Checker({ white, x, y, r = R, glow }: { white: boolean; x: number; y: number; r?: number; glow?: string }) {
  return (
    <g>
      {glow && <circle cx={x} cy={y} r={r + 0.9} fill="none" stroke={glow} strokeWidth={0.9} />}
      <circle cx={x} cy={y + 0.35} r={r} fill="rgba(0,0,0,0.35)" />
      <circle cx={x} cy={y} r={r} fill={white ? "#f6efdf" : "#2b2421"} stroke={white ? "#b89a5a" : "#7a2e26"} strokeWidth={0.45} />
      <circle cx={x} cy={y} r={r * 0.62} fill="none" stroke={white ? "#d8c79f" : "#4a3a33"} strokeWidth={0.35} />
    </g>
  );
}

function Die({ x, y, value, used, size = 8.5 }: { x: number; y: number; value: number; used: boolean; size?: number }) {
  const pips: Record<number, [number, number][]> = {
    1: [[0, 0]],
    2: [
      [-1, -1],
      [1, 1],
    ],
    3: [
      [-1, -1],
      [0, 0],
      [1, 1],
    ],
    4: [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ],
    5: [
      [-1, -1],
      [1, -1],
      [0, 0],
      [-1, 1],
      [1, 1],
    ],
    6: [
      [-1, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [1, 1],
    ],
  };
  const q = size * 0.27;
  return (
    <g opacity={used ? 0.35 : 1}>
      <rect x={x - size / 2} y={y - size / 2 + 0.4} width={size} height={size} rx={1.6} fill="rgba(0,0,0,0.35)" />
      <rect x={x - size / 2} y={y - size / 2} width={size} height={size} rx={1.6} fill="#fbf6ea" stroke="#bfae8a" strokeWidth={0.3} />
      {pips[value]!.map(([px, py], i) => (
        <circle key={i} cx={x + px * q} cy={y + py * q} r={size * 0.09} fill="#1f1a17" />
      ))}
    </g>
  );
}

export interface BackgammonBoardProps {
  readonly pos: Position;
  /** The side at the bottom. */
  readonly view: Side;
  readonly dice: readonly [number, number] | null;
  /** Dice values already played this turn (for dimming). */
  readonly usedDice: readonly number[];
  readonly cube: { readonly value: number; readonly owner: Side | null };
  readonly showCube: boolean;
  /** The point (or BAR) whose checker is picked up. */
  readonly selected: number | null;
  /** Where the picked checker may go (point indices or OFF). */
  readonly targets: readonly number[];
  /** Points with a checker that can move now (a faint mark helps a beginner). */
  readonly movable: readonly number[];
  readonly hint: readonly { from: number; to: number }[] | null;
  readonly onTap: (where: number) => void;
  readonly onDice?: () => void;
  readonly width: number;
  readonly height: number;
}

export function BackgammonBoard(p: BackgammonBoardProps) {
  const { pos, view } = p;
  const scale = Math.min(p.width / BG_W, p.height / BG_H);
  const width = Math.floor(BG_W * scale);
  const height = Math.floor(BG_H * scale);
  const midY = BG_H / 2;
  const opp: Side = view === "w" ? "b" : "w";
  const colourOf = (side: Side) => side === "w"; // white checkers are ivory
  const sideAt = (count: number): Side => (count > 0 ? "w" : "b");

  const stack = (index: number) => {
    const count = pos.points[index]!;
    const n = Math.abs(count);
    if (n === 0) return null;
    const { x, top } = pointPlace(index, view);
    const shown = Math.min(n, 5);
    const sel = p.selected === index;
    return (
      <g key={`c${index}`}>
        {Array.from({ length: shown }, (_, k) => {
          const y = top ? F + R + k * 2 * R : BG_H - F - R - k * 2 * R;
          return <Checker key={k} white={colourOf(sideAt(count))} x={x} y={y} glow={sel && k === shown - 1 ? "#f2b134" : undefined} />;
        })}
        {n > 5 && (
          <text
            x={x}
            y={(top ? F + R + 4 * 2 * R : BG_H - F - R - 4 * 2 * R) + 1.4}
            textAnchor="middle"
            fontSize={4}
            fontWeight={700}
            fontFamily="system-ui, sans-serif"
            fill={count > 0 ? "#3a2a10" : "#f3e7cc"}
          >
            {n}
          </text>
        )}
      </g>
    );
  };

  const barX = LEFT + HALF + BAR_W / 2;
  const barStack = (side: Side) => {
    const n = pos.bar[side];
    if (n === 0) return null;
    // The bottom player's checkers wait on the lower half of the bar, the other's on the upper.
    const down = side === view;
    const sel = p.selected === BAR && side === pos.turn;
    return Array.from({ length: Math.min(n, 4) }, (_, k) => {
      const y = down ? midY + MID / 2 + R + 1 + k * 2 * R : midY - MID / 2 - R - 1 - k * 2 * R;
      return <Checker key={`b${side}${k}`} white={colourOf(side)} x={barX} y={y} glow={sel && k === 0 ? "#f2b134" : undefined} />;
    }).concat(
      n > 4
        ? [
            <text key={`bn${side}`} x={barX} y={down ? midY + MID / 2 + 3 : midY - MID / 2 - 1} textAnchor="middle" fontSize={3.4} fontWeight={700} fill="#f3e7cc">
              {n}
            </text>,
          ]
        : [],
    );
  };

  const tray = (side: Side) => {
    const n = pos.off[side];
    const down = side === view;
    return Array.from({ length: n }, (_, k) => {
      const y = down ? BG_H - F - 1.6 - k * 2.4 : F + 0.4 + k * 2.4;
      return (
        <rect
          key={`o${side}${k}`}
          x={TRAY_X + 1}
          y={y}
          width={TRAY - 2}
          height={2}
          rx={0.8}
          fill={colourOf(side) ? "#f6efdf" : "#2b2421"}
          stroke={colourOf(side) ? "#b89a5a" : "#7a2e26"}
          strokeWidth={0.3}
        />
      );
    });
  };

  const target = (where: number) => p.targets.includes(where);
  const hintFrom = new Set(p.hint?.map((h) => h.from) ?? []);
  const hintTo = new Set(p.hint?.map((h) => h.to) ?? []);
  const label = (index: number) => {
    const c = pos.points[index]!;
    return `Point ${pointNumber(index, view)}${c ? `: ${Math.abs(c)} ${c > 0 ? "white" : "black"}` : ""}${target(index) ? ", move here" : ""}`;
  };

  // The cube: in the middle of the bar while nobody owns it, else by its owner.
  const cubeY = p.cube.owner === null ? midY : p.cube.owner === view ? BG_H - F - 6 : F + 6;
  const cubeX = p.cube.owner === null ? barX : TRAY_X + TRAY / 2;
  const diceX = RIGHT + HALF / 2;
  const diceShown = p.dice ? (p.dice[0] === p.dice[1] ? [p.dice[0], p.dice[0], p.dice[0], p.dice[0]] : [p.dice[0], p.dice[1]]) : [];
  // Each played die greys one die of that number.
  const left = [...p.usedDice];
  const usedFlags = diceShown.map((v) => {
    const i = left.indexOf(v);
    if (i < 0) return false;
    left.splice(i, 1);
    return true;
  });

  return (
    <svg
      viewBox={`0 0 ${BG_W} ${BG_H}`}
      width={width}
      height={height}
      role="group"
      aria-label="Backgammon board"
      style={{ display: "block", touchAction: "manipulation", userSelect: "none", flex: "none" }}
    >
      <rect x={0} y={0} width={BG_W} height={BG_H} rx={3} fill={WOOD} />
      <rect x={LEFT} y={F} width={HALF} height={BG_H - 2 * F} fill={FELT} />
      <rect x={RIGHT} y={F} width={HALF} height={BG_H - 2 * F} fill={FELT} />
      <rect x={TRAY_X} y={F} width={TRAY} height={BG_H - 2 * F} rx={1} fill="#2a1a10" />
      <line x1={TRAY_X} y1={midY} x2={TRAY_X + TRAY} y2={midY} stroke={WOOD} strokeWidth={1.2} />
      {Array.from({ length: 24 }, (_, i) => {
        const { x, top } = pointPlace(i, view);
        const tipY = top ? F + PL : BG_H - F - PL;
        const baseY = top ? F : BG_H - F;
        const colour = (pointNumber(i, view) % 2 === 0) === top ? IVORY : RED;
        return (
          <g key={`p${i}`}>
            <path d={`M${x - PW / 2} ${baseY} L${x} ${tipY} L${x + PW / 2} ${baseY} Z`} fill={colour} opacity={0.92} />
            {(hintFrom.has(i) || hintTo.has(i)) && <path d={`M${x - PW / 2} ${baseY} L${x} ${tipY} L${x + PW / 2} ${baseY} Z`} fill="rgba(58,143,208,0.45)" />}
            <text x={x} y={top ? F - 0.7 : BG_H - 0.6} textAnchor="middle" fontSize={2.1} fill="rgba(255,240,210,0.6)" fontFamily="system-ui, sans-serif">
              {pointNumber(i, view)}
            </text>
          </g>
        );
      })}
      {Array.from({ length: 24 }, (_, i) => stack(i))}
      {barStack(view)}
      {barStack(opp)}
      {tray(view)}
      {tray(opp)}
      {/* Marks: where the picked checker may go, and which checkers can move. */}
      {p.targets.map((t) => {
        if (t === OFF) return <rect key="toff" x={TRAY_X + 0.4} y={midY + 0.8} width={TRAY - 0.8} height={BG_H / 2 - F - 1.2} rx={1} fill="rgba(80,200,140,0.35)" stroke="#5fd39a" strokeWidth={0.6} />;
        const { x, top } = pointPlace(t, view);
        const n = Math.min(Math.abs(pos.points[t]!), 5);
        const y = top ? F + R + n * 2 * R : BG_H - F - R - n * 2 * R;
        return <circle key={`t${t}`} cx={x} cy={y} r={R * 0.55} fill="rgba(95,211,154,0.9)" stroke="#0e3b2a" strokeWidth={0.3} />;
      })}
      {p.selected === null &&
        p.movable.map((m) => {
          if (m === BAR) return null;
          const { x, top } = pointPlace(m, view);
          return <circle key={`m${m}`} cx={x} cy={top ? F + PL + 2 : BG_H - F - PL - 2} r={0.9} fill="#f2b134" />;
        })}
      {p.showCube && (
        <g>
          <rect x={cubeX - 4.2} y={cubeY - 4.2} width={8.4} height={8.4} rx={1.2} fill="#f3ead2" stroke="#8a6a3a" strokeWidth={0.4} />
          <text x={cubeX} y={cubeY + 1.6} textAnchor="middle" fontSize={4.4} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#2b1d0c">
            {p.cube.value === 1 ? 64 : p.cube.value}
          </text>
        </g>
      )}
      {p.dice && (
        <g>
          {diceShown.map((value, k) => (
            <Die key={k} x={diceShown.length === 4 ? diceX - 15 + k * 10 : diceX - 6 + k * 12} y={midY} value={value} used={usedFlags[k]!} size={diceShown.length === 4 ? 7.5 : 8.5} />
          ))}
        </g>
      )}
      {/* Tap targets over everything. */}
      {Array.from({ length: 24 }, (_, i) => {
        const { x, top } = pointPlace(i, view);
        return (
          <rect
            key={`h${i}`}
            x={x - PW / 2}
            y={top ? F : midY}
            width={PW}
            height={BG_H / 2 - F}
            fill="transparent"
            role="button"
            aria-label={label(i)}
            onClick={() => p.onTap(i)}
            style={{ cursor: "pointer", outline: "none" }}
          />
        );
      })}
      <rect
        x={LEFT + HALF}
        y={F}
        width={BAR_W}
        height={BG_H - 2 * F}
        fill="transparent"
        role="button"
        aria-label={`Bar: ${pos.bar.w} white, ${pos.bar.b} black`}
        onClick={() => p.onTap(BAR)}
        style={{ outline: "none" }}
      />
      <rect
        x={TRAY_X}
        y={F}
        width={TRAY}
        height={BG_H - 2 * F}
        fill="transparent"
        role="button"
        aria-label={`Borne off: ${pos.off.w} white, ${pos.off.b} black${target(OFF) ? ", bear off here" : ""}`}
        onClick={() => p.onTap(OFF)}
        style={{ outline: "none" }}
      />
      {p.onDice && (
        <rect x={RIGHT} y={midY - MID / 2} width={HALF} height={MID} fill="transparent" role="button" aria-label="Roll the dice" onClick={p.onDice} style={{ cursor: "pointer", outline: "none" }} />
      )}
    </svg>
  );
}
