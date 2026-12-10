import { DRAGON_BASE, WIND_BASE, faceIndex, isDragonIndex, isSuitIndex, isWindIndex, meldToGroup, readings } from "./scoring.ts";
import type { Group } from "./scoring.ts";
import type { Meld, Payment, SeatIndex, Tile, WindName } from "./types.ts";

/**
 * Taiwanese 16-tile scoring (台灣麻將): a hand is five sets and a pair, worth a base plus so much
 * per 台 (tai). Tables differ on the details; this is one written standard, and the Reference
 * Guide says so. Any complete hand may win (no minimum).
 *
 *   Self-drawn 自摸 1 · Concealed hand 門清 1 · Concealed self-draw 門清自摸 3 (instead of both)
 *   All chows 平胡 2 · All pungs 碰碰胡 4 · Fully melded 全求人 2
 *   Half flush 混一色 4 · Full flush 清一色 8 · All honors 字一色 16
 *   Dragon pung 三元牌 1 each · Small three dragons 小三元 4 · Big three dragons 大三元 8
 *   Seat wind 門風 1 · Round wind 圈風 1 · Small four winds 小四喜 8 · Big four winds 大四喜 16
 *   Three / four / five concealed pungs 三暗刻 2 · 四暗刻 5 · 五暗刻 8
 *   Own flower 正花 1 each · All four flowers or all four seasons 花槓 2
 *   Win on a kong replacement 槓上開花 1 · Robbing a kong 搶槓 1
 *   Last tile drawn 海底撈月 1 · Last tile discarded 河底撈魚 1
 *
 * The dealer: when the dealer is in the hand (winning, or paying), each payment between them
 * and the winner carries 1 more tai, plus 2 for every hand the dealer has kept the deal (連莊).
 */

export const TW_SETS = 5;

export const TW_TAI = {
  "Self-drawn": 1,
  "Concealed hand": 1,
  "Concealed self-draw": 3,
  "All chows": 2,
  "All pungs": 4,
  "Fully melded": 2,
  "Half flush": 4,
  "Full flush": 8,
  "All honors": 16,
  "Red dragon": 1,
  "Green dragon": 1,
  "White dragon": 1,
  "Small three dragons": 4,
  "Big three dragons": 8,
  "Seat wind": 1,
  "Round wind": 1,
  "Small four winds": 8,
  "Big four winds": 16,
  "Three concealed pungs": 2,
  "Four concealed pungs": 5,
  "Five concealed pungs": 8,
  "Own flower": 1,
  "All four flowers": 2,
  "All four seasons": 2,
  "Kong replacement win": 1,
  "Robbing a kong": 1,
  "Last tile drawn": 1,
  "Last tile discarded": 1,
} as const satisfies Record<string, number>;

export type TaiName = keyof typeof TW_TAI;

/** The Chinese name for each, shown beside the English on the score card. */
export const TW_TAI_NATIVE: Record<TaiName, string> = {
  "Self-drawn": "自摸",
  "Concealed hand": "門清",
  "Concealed self-draw": "門清自摸",
  "All chows": "平胡",
  "All pungs": "碰碰胡",
  "Fully melded": "全求人",
  "Half flush": "混一色",
  "Full flush": "清一色",
  "All honors": "字一色",
  "Red dragon": "紅中",
  "Green dragon": "青發",
  "White dragon": "白板",
  "Small three dragons": "小三元",
  "Big three dragons": "大三元",
  "Seat wind": "門風",
  "Round wind": "圈風",
  "Small four winds": "小四喜",
  "Big four winds": "大四喜",
  "Three concealed pungs": "三暗刻",
  "Four concealed pungs": "四暗刻",
  "Five concealed pungs": "五暗刻",
  "Own flower": "正花",
  "All four flowers": "花槓",
  "All four seasons": "花槓",
  "Kong replacement win": "槓上開花",
  "Robbing a kong": "搶槓",
  "Last tile drawn": "海底撈月",
  "Last tile discarded": "河底撈魚",
};

export interface TaiItem {
  readonly name: TaiName;
  readonly tai: number;
  /** How many times it counts (e.g. two own flowers). */
  readonly times: number;
}

export interface TaiResult {
  readonly totalTai: number;
  readonly items: readonly TaiItem[];
}

/** How the hand was won, as far as scoring cares. */
export interface TaiContext {
  readonly seatWind: WindName;
  readonly prevailingWind: WindName;
  readonly selfDrawn: boolean;
  readonly robbingKong?: boolean;
  /** The winning tile was a replacement after a kong. */
  readonly afterKong?: boolean;
  /** The live wall is empty: this was the last tile drawn, or the last discard. */
  readonly lastTile?: boolean;
  /** The winner's flowers and seasons. */
  readonly flowers?: readonly Tile[];
}

const WIND_ORDER: readonly WindName[] = ["east", "south", "west", "north"];
const FACE_COUNT = 34;
const DRAGON_NAMES: readonly TaiName[] = ["Red dragon", "Green dragon", "White dragon"];

/**
 * Scores a won hand. `hand` is the concealed tiles (with or without the winning tile; it is
 * added when the count says it is missing). Returns null when the tiles are not five sets and a
 * pair, so the caller can refuse the win.
 */
export function calculateTai(hand: readonly Tile[], melds: readonly Meld[], winningTile: Tile, ctx: TaiContext): TaiResult | null {
  const openGroups: Group[] = [];
  let concealedKongs = 0;
  for (const meld of melds) {
    const group = meldToGroup(meld);
    if (group === null) return null;
    openGroups.push(group);
    if (meld.type === "kong" && meld.kongVariant === "concealed") concealedKongs++;
  }
  if (openGroups.length > TW_SETS) return null;

  const concealed = hand.length % 3 === 2 ? [...hand] : [...hand, winningTile];
  if (concealed.length !== 3 * (TW_SETS - openGroups.length) + 2) return null;

  const counts = new Array<number>(FACE_COUNT).fill(0);
  for (const tile of concealed) {
    const i = faceIndex(tile.face);
    if (i === null) return null;
    counts[i]!++;
    if (counts[i]! > 4) return null;
  }
  const winIndex = faceIndex(winningTile.face);

  let best: TaiResult | null = null;
  for (const { pair, groups } of readings(counts)) {
    const result = scoreReading(pair, groups, openGroups, melds, concealedKongs, winIndex, ctx);
    if (best === null || result.totalTai > best.totalTai) best = result;
  }
  return best;
}

function scoreReading(
  pair: number,
  concealedGroups: readonly Group[],
  openGroups: readonly Group[],
  melds: readonly Meld[],
  concealedKongs: number,
  winIndex: number | null,
  ctx: TaiContext,
): TaiResult {
  const items: TaiItem[] = [];
  const add = (name: TaiName, times = 1) => {
    if (times > 0) items.push({ name, tai: TW_TAI[name] * times, times });
  };

  const all = [...openGroups, ...concealedGroups];
  const openMelds = melds.filter((m) => m.isOpen);
  const isConcealedHand = openMelds.length === 0;

  // How the hand was won.
  if (isConcealedHand && ctx.selfDrawn) add("Concealed self-draw");
  else {
    if (ctx.selfDrawn) add("Self-drawn");
    if (isConcealedHand) add("Concealed hand");
  }
  if (ctx.afterKong && ctx.selfDrawn) add("Kong replacement win");
  if (ctx.robbingKong) add("Robbing a kong");
  if (ctx.lastTile) add(ctx.selfDrawn ? "Last tile drawn" : "Last tile discarded");
  if (!ctx.selfDrawn && openMelds.length === TW_SETS && concealedKongs === 0) add("Fully melded");

  // Shape.
  const pungs = all.filter((g) => g.kind === "pung");
  const chows = all.filter((g) => g.kind === "chow");
  const flowers = ctx.flowers ?? [];
  if (chows.length === TW_SETS && isSuitIndex(pair) && flowers.length === 0 && !ctx.selfDrawn) add("All chows");
  if (pungs.length === TW_SETS) add("All pungs");

  // Concealed pungs: pungs from the concealed hand, plus concealed kongs. A pung finished by a
  // discard is not concealed (unless the tile could sit elsewhere, e.g. as the pair).
  let hiddenPungs = concealedGroups.filter((g) => g.kind === "pung").length + concealedKongs;
  if (!ctx.selfDrawn && winIndex !== null && pair !== winIndex) {
    const completedByDiscard =
      concealedGroups.some((g) => g.kind === "pung" && g.index === winIndex) &&
      !concealedGroups.some((g) => g.kind === "chow" && winIndex >= g.index && winIndex <= g.index + 2);
    if (completedByDiscard) hiddenPungs--;
  }
  if (hiddenPungs >= 5) add("Five concealed pungs");
  else if (hiddenPungs === 4) add("Four concealed pungs");
  else if (hiddenPungs === 3) add("Three concealed pungs");

  // Suits and honors.
  const faces = [...all.map((g) => g.index), pair];
  const suits = new Set(faces.filter(isSuitIndex).map((i) => Math.floor(i / 9)));
  const hasHonors = faces.some((i) => !isSuitIndex(i));
  if (suits.size === 0) add("All honors");
  else if (suits.size === 1) add(hasHonors ? "Half flush" : "Full flush");

  // Dragons.
  const dragonPungs = pungs.filter((g) => isDragonIndex(g.index)).map((g) => g.index);
  if (dragonPungs.length === 3) add("Big three dragons");
  else if (dragonPungs.length === 2 && isDragonIndex(pair)) add("Small three dragons");
  else for (const d of dragonPungs) add(DRAGON_NAMES[d - DRAGON_BASE]!);

  // Winds.
  const windPungs = pungs.filter((g) => isWindIndex(g.index)).map((g) => g.index);
  if (windPungs.length === 4) add("Big four winds");
  else if (windPungs.length === 3 && isWindIndex(pair)) add("Small four winds");
  else {
    const seat = WIND_BASE + WIND_ORDER.indexOf(ctx.seatWind);
    const round = WIND_BASE + WIND_ORDER.indexOf(ctx.prevailingWind);
    if (windPungs.includes(seat)) add("Seat wind");
    if (windPungs.includes(round)) add("Round wind");
  }

  // Flowers: each seat owns flower n and season n (East 1, South 2, West 3, North 4).
  const own = WIND_ORDER.indexOf(ctx.seatWind) + 1;
  add("Own flower", flowers.filter((t) => (t.face.kind === "flower" || t.face.kind === "season") && t.face.number === own).length);
  if (new Set(flowers.filter((t) => t.face.kind === "flower").map((t) => (t.face.kind === "flower" ? t.face.number : 0))).size === 4) add("All four flowers");
  if (new Set(flowers.filter((t) => t.face.kind === "season").map((t) => (t.face.kind === "season" ? t.face.number : 0))).size === 4) add("All four seasons");

  return { totalTai: items.reduce((sum, item) => sum + item.tai, 0), items };
}

/** "Self-drawn 自摸 (1)", "Own flower 正花 ×2 (2)". */
export function taiLabels(result: TaiResult): string[] {
  return result.items.map((item) => `${item.name} ${TW_TAI_NATIVE[item.name]}${item.times > 1 ? ` ×${item.times}` : ""} (${item.tai})`);
}

/* ---------- Payments ---------- */

export interface TaiSettlement {
  readonly playerCount: number;
  readonly winner: SeatIndex;
  readonly selfDrawn: boolean;
  /** The seat that discarded (or added the robbed kong); everyone pays on a self-draw. */
  readonly chucker?: SeatIndex;
  readonly handTai: number;
  readonly dealerSeat: SeatIndex;
  /** Hands the dealer has kept the deal (連莊). */
  readonly dealerRepeats: number;
  readonly base: number;
  readonly perTai: number;
}

/** Extra tai between the dealer and the winner: 1 for the dealer, 2 per hand kept. */
export const dealerTai = (repeats: number): number => 1 + 2 * Math.max(0, repeats);

/**
 * Who pays whom: each payer owes base + tai × perTai, where the tai are the hand's plus the
 * dealer's extra when the payment is between the dealer and the winner.
 */
export function settleTai(win: TaiSettlement): Payment[] {
  const payers: SeatIndex[] = win.selfDrawn
    ? Array.from({ length: win.playerCount }, (_, s) => s as SeatIndex).filter((s) => s !== win.winner)
    : win.chucker !== undefined && win.chucker !== win.winner
      ? [win.chucker]
      : [];
  return payers.map((from) => {
    const dealerInvolved = from === win.dealerSeat || win.winner === win.dealerSeat;
    const tai = win.handTai + (dealerInvolved ? dealerTai(win.dealerRepeats) : 0);
    return { from, to: win.winner, amount: win.base + tai * win.perTai };
  });
}
