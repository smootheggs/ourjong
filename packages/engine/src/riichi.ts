import { DRAGON_BASE, WIND_BASE, faceIndex, isSuitIndex, meldToGroup, readings } from "./scoring.ts";
import type { Meld, Payment, SeatIndex, Tile, WindName } from "./types.ts";

/**
 * Japanese Riichi (立直麻雀) scoring: yaku, han, fu, dora and the payments they make.
 *
 * Faces use scoring.ts's indices: 0-8 bamboo (索), 9-17 characters (萬), 18-26 dots (筒), 27-30
 * East/South/West/North, 31 red (中), 32 green (發), 33 white (白).
 *
 * Rules as played here (the common "Tenhou-style" set): open tanyao is allowed, red fives are
 * dora, kiriage mangan is off, 13+ han is a counted yakuman, double yakuman count once each
 * (so a 13-sided Thirteen Orphans is one yakuman), and an open hand of under 30 fu scores 30.
 */

/* ---------- Faces ---------- */

const WINDS: readonly WindName[] = ["east", "south", "west", "north"];
const RED = DRAGON_BASE; // 中
const GREEN = DRAGON_BASE + 1; // 發
const WHITE = DRAGON_BASE + 2; // 白

const isHonor = (i: number) => !isSuitIndex(i);
const isTerminal = (i: number) => isSuitIndex(i) && (i % 9 === 0 || i % 9 === 8);
const isTermOrHonor = (i: number) => isHonor(i) || isTerminal(i);
const isSimple = (i: number) => isSuitIndex(i) && !isTerminal(i);
const suitOf = (i: number) => Math.floor(i / 9);
const windIndex = (w: WindName) => WIND_BASE + WINDS.indexOf(w);

const ORPHANS: readonly number[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
/** Bamboo 2, 3, 4, 6, 8 and green dragon: the tiles of All Green. */
const GREENS = new Set([1, 2, 3, 5, 7, GREEN]);

/** The face a dora indicator points at: the next in its suit (9 → 1), wind or dragon (白 → 發 → 中 → 白). */
export function doraOf(indicator: number): number {
  if (isSuitIndex(indicator)) return indicator % 9 === 8 ? indicator - 8 : indicator + 1;
  if (indicator < DRAGON_BASE) return indicator === WIND_BASE + 3 ? WIND_BASE : indicator + 1;
  return indicator === WHITE ? GREEN : indicator === GREEN ? RED : WHITE;
}

const indexOf = (tile: Tile): number => faceIndex(tile.face) ?? -1;

/** A red five (赤ドラ): counts as one dora wherever it is. */
export const isRedFive = (tile: Tile): boolean => tile.attributes?.red === true;

/* ---------- Yaku ---------- */

/** Every yaku with its han closed and open (null: closed only). Yakuman are 13. */
export const YAKU = {
  Riichi: { native: "立直", closed: 1, open: null },
  "Double Riichi": { native: "ダブル立直", closed: 2, open: null },
  Ippatsu: { native: "一発", closed: 1, open: null },
  "Fully Concealed Hand": { native: "門前清自摸和", closed: 1, open: null },
  Pinfu: { native: "平和", closed: 1, open: null },
  "All Simples": { native: "断幺九", closed: 1, open: 1 },
  "Pure Double Sequence": { native: "一盃口", closed: 1, open: null },
  "Twice Pure Double Sequence": { native: "二盃口", closed: 3, open: null },
  "White Dragon": { native: "白", closed: 1, open: 1 },
  "Green Dragon": { native: "發", closed: 1, open: 1 },
  "Red Dragon": { native: "中", closed: 1, open: 1 },
  "Seat Wind": { native: "自風", closed: 1, open: 1 },
  "Round Wind": { native: "場風", closed: 1, open: 1 },
  "Under the Sea": { native: "海底摸月", closed: 1, open: 1 },
  "Under the River": { native: "河底撈魚", closed: 1, open: 1 },
  "After a Kong": { native: "嶺上開花", closed: 1, open: 1 },
  "Robbing a Kong": { native: "槍槓", closed: 1, open: 1 },
  "Seven Pairs": { native: "七対子", closed: 2, open: null },
  "Mixed Triple Sequence": { native: "三色同順", closed: 2, open: 1 },
  "Pure Straight": { native: "一気通貫", closed: 2, open: 1 },
  "Half Outside Hand": { native: "混全帯幺九", closed: 2, open: 1 },
  "Fully Outside Hand": { native: "純全帯幺九", closed: 3, open: 2 },
  "All Triplets": { native: "対々和", closed: 2, open: 2 },
  "Three Concealed Triplets": { native: "三暗刻", closed: 2, open: 2 },
  "Triple Triplets": { native: "三色同刻", closed: 2, open: 2 },
  "Three Kongs": { native: "三槓子", closed: 2, open: 2 },
  "All Terminals and Honors": { native: "混老頭", closed: 2, open: 2 },
  "Little Three Dragons": { native: "小三元", closed: 2, open: 2 },
  "Half Flush": { native: "混一色", closed: 3, open: 2 },
  "Full Flush": { native: "清一色", closed: 6, open: 5 },
  // Yakuman
  "Thirteen Orphans": { native: "国士無双", closed: 13, open: null },
  "Four Concealed Triplets": { native: "四暗刻", closed: 13, open: null },
  "Big Three Dragons": { native: "大三元", closed: 13, open: 13 },
  "Little Four Winds": { native: "小四喜", closed: 13, open: 13 },
  "Big Four Winds": { native: "大四喜", closed: 13, open: 13 },
  "All Honors": { native: "字一色", closed: 13, open: 13 },
  "All Terminals": { native: "清老頭", closed: 13, open: 13 },
  "All Green": { native: "緑一色", closed: 13, open: 13 },
  "Nine Gates": { native: "九蓮宝燈", closed: 13, open: null },
  "Four Kongs": { native: "四槓子", closed: 13, open: 13 },
  "Blessing of Heaven": { native: "天和", closed: 13, open: null },
  "Blessing of Earth": { native: "地和", closed: 13, open: null },
} as const satisfies Record<string, { native: string; closed: number; open: number | null }>;

export type YakuName = keyof typeof YAKU;

export interface YakuItem {
  readonly name: YakuName | "Dora" | "Red Five" | "Ura Dora";
  readonly native: string;
  readonly han: number;
}

/** How the hand was won and what the table shows: everything scoring needs beyond the tiles. */
export interface RiichiContext {
  readonly seatWind: WindName;
  readonly roundWind: WindName;
  /** Won on its own draw (tsumo) rather than a discard (ron). */
  readonly tsumo: boolean;
  readonly riichi?: boolean;
  readonly doubleRiichi?: boolean;
  readonly ippatsu?: boolean;
  /** Tsumo on the last tile of the live wall. */
  readonly haitei?: boolean;
  /** Ron on the last discard. */
  readonly houtei?: boolean;
  /** Tsumo on a kong's replacement tile. */
  readonly rinshan?: boolean;
  readonly chankan?: boolean;
  /** Dealer wins on the first draw / a non-dealer wins on their first draw, no calls made. */
  readonly tenhou?: boolean;
  readonly chiihou?: boolean;
  readonly doraIndicators?: readonly Tile[];
  /** Read only for a riichi hand. */
  readonly uraIndicators?: readonly Tile[];
}

export type LimitName = "" | "Mangan" | "Haneman" | "Baiman" | "Sanbaiman" | "Yakuman" | "Counted Yakuman";

export interface RiichiScore {
  /** Yaku first, then dora, red fives and ura dora (only when there is at least one yaku). */
  readonly items: readonly YakuItem[];
  /** False: a complete hand with no yaku, which may not win (dora alone is not enough). */
  readonly hasYaku: boolean;
  readonly han: number;
  readonly fu: number;
  /** Yakuman counted (0 for an ordinary hand). */
  readonly yakuman: number;
  readonly dora: number;
  readonly redFives: number;
  readonly uraDora: number;
  /** The "basic points" (基本点) the payments are multiples of. */
  readonly basic: number;
  readonly limit: LimitName;
}

/* ---------- Hand shapes ---------- */

interface Set3 {
  readonly kind: "chow" | "pung";
  readonly index: number;
  /** Called from a discard (an open meld); concealed kongs are not open. */
  readonly open: boolean;
  readonly kong: boolean;
  /** Counts as a concealed triplet (暗刻): concealed, and not completed by the ron tile. */
  readonly concealedPung: boolean;
}

type Wait = "ryanmen" | "kanchan" | "penchan" | "shanpon" | "tanki";

interface Shape {
  readonly pair: number;
  readonly sets: readonly Set3[];
  readonly wait: Wait;
}

const countsOf = (tiles: readonly Tile[]): number[] => {
  const counts = new Array<number>(34).fill(0);
  for (const t of tiles) {
    const i = indexOf(t);
    if (i >= 0) counts[i]!++;
  }
  return counts;
};

function isKokushi(counts: readonly number[]): boolean {
  const total = counts.reduce((a, b) => a + b, 0);
  const orphans = ORPHANS.reduce((n, i) => n + counts[i]!, 0);
  return total === 14 && orphans === 14 && ORPHANS.every((i) => counts[i]! >= 1);
}

function isSevenPairs(counts: readonly number[]): boolean {
  return counts.filter((c) => c === 2).length === 7;
}

/** Every reading of the 14 tiles with the winning tile placed in each group it could have completed. */
function shapesOf(concealed: readonly number[], melds: readonly Meld[], win: number, tsumo: boolean): Shape[] {
  const meldSets: Set3[] = [];
  for (const m of melds) {
    const g = meldToGroup(m);
    if (g === null) return [];
    const kong = m.type === "kong";
    meldSets.push({ kind: g.kind, index: g.index, open: m.isOpen, kong, concealedPung: g.kind === "pung" && !m.isOpen });
  }
  const shapes: Shape[] = [];
  for (const { pair, groups } of readings([...concealed])) {
    if (groups.length + meldSets.length !== 4) continue;
    const base = groups.map((g): Set3 => ({ kind: g.kind, index: g.index, open: false, kong: false, concealedPung: g.kind === "pung" }));
    if (pair === win) shapes.push({ pair, sets: [...base, ...meldSets], wait: "tanki" });
    const seen = new Set<string>();
    base.forEach((g, k) => {
      const key = `${g.kind}${g.index}`;
      if (seen.has(key)) return;
      if (g.kind === "pung" && g.index === win) {
        seen.add(key);
        const sets = base.map((s, j) => (j === k && !tsumo ? { ...s, concealedPung: false } : s));
        shapes.push({ pair, sets: [...sets, ...meldSets], wait: "shanpon" });
      } else if (g.kind === "chow" && win >= g.index && win <= g.index + 2) {
        seen.add(key);
        const pos = win - g.index;
        const r = g.index % 9;
        const wait: Wait = pos === 1 ? "kanchan" : (pos === 2 && r === 0) || (pos === 0 && r === 6) ? "penchan" : "ryanmen";
        shapes.push({ pair, sets: [...base, ...meldSets], wait });
      }
    });
  }
  return shapes;
}

/* ---------- Points ---------- */

const roundUp = (n: number, to: number) => Math.ceil(n / to) * to;

/** Basic points from han and fu, with the limits. */
export function basicPoints(han: number, fu: number, yakuman = 0): { basic: number; limit: LimitName } {
  if (yakuman > 0) return { basic: 8000 * yakuman, limit: "Yakuman" };
  if (han >= 13) return { basic: 8000, limit: "Counted Yakuman" };
  if (han >= 11) return { basic: 6000, limit: "Sanbaiman" };
  if (han >= 8) return { basic: 4000, limit: "Baiman" };
  if (han >= 6) return { basic: 3000, limit: "Haneman" };
  const basic = fu * 2 ** (han + 2);
  if (han >= 5 || basic >= 2000) return { basic: 2000, limit: "Mangan" };
  return { basic, limit: "" };
}

/* ---------- Scoring ---------- */

interface Scored {
  readonly yaku: YakuItem[];
  readonly yakuman: number;
  readonly fu: number;
}

function item(name: YakuName, menzen: boolean): YakuItem | null {
  const y = YAKU[name];
  const han = menzen ? y.closed : y.open;
  return han === null ? null : { name, native: y.native, han };
}

/** The yaku a special (situational) context adds, whatever the shape. */
function situational(ctx: RiichiContext, menzen: boolean): YakuItem[] {
  const out: (YakuItem | null)[] = [];
  if (ctx.doubleRiichi) out.push(item("Double Riichi", menzen));
  else if (ctx.riichi) out.push(item("Riichi", menzen));
  if ((ctx.riichi || ctx.doubleRiichi) && ctx.ippatsu) out.push(item("Ippatsu", menzen));
  if (ctx.tsumo && menzen) out.push(item("Fully Concealed Hand", menzen));
  if (ctx.haitei && ctx.tsumo) out.push(item("Under the Sea", menzen));
  if (ctx.houtei && !ctx.tsumo) out.push(item("Under the River", menzen));
  if (ctx.rinshan && ctx.tsumo) out.push(item("After a Kong", menzen));
  if (ctx.chankan && !ctx.tsumo) out.push(item("Robbing a Kong", menzen));
  return out.filter((y): y is YakuItem => y !== null);
}

function situationalYakuman(ctx: RiichiContext): YakuName[] {
  const out: YakuName[] = [];
  if (ctx.tenhou && ctx.tsumo) out.push("Blessing of Heaven");
  if (ctx.chiihou && ctx.tsumo) out.push("Blessing of Earth");
  return out;
}

const yakumanItems = (names: readonly YakuName[]): YakuItem[] => names.map((name) => ({ name, native: YAKU[name].native, han: 13 }));

function scoreStandard(shape: Shape, ctx: RiichiContext, menzen: boolean, counts: readonly number[]): Scored {
  const { pair, sets, wait } = shape;
  const seat = windIndex(ctx.seatWind);
  const round = windIndex(ctx.roundWind);
  const pungs = sets.filter((s) => s.kind === "pung");
  const chows = sets.filter((s) => s.kind === "chow");
  const allTiles = [pair, ...sets.flatMap((s) => (s.kind === "chow" ? [s.index, s.index + 1, s.index + 2] : [s.index]))];
  const concealedPungs = pungs.filter((s) => s.concealedPung).length;
  const kongs = sets.filter((s) => s.kong).length;
  const hasPung = (i: number) => pungs.some((p) => p.index === i);
  const suits = new Set(allTiles.filter(isSuitIndex).map(suitOf));
  const honors = allTiles.some(isHonor);

  // Yakuman.
  const yakuman: YakuName[] = situationalYakuman(ctx);
  if (concealedPungs === 4) yakuman.push("Four Concealed Triplets");
  if ([RED, GREEN, WHITE].every(hasPung)) yakuman.push("Big Three Dragons");
  const windPungs = [0, 1, 2, 3].filter((w) => hasPung(WIND_BASE + w)).length;
  if (windPungs === 4) yakuman.push("Big Four Winds");
  else if (windPungs === 3 && pair >= WIND_BASE && pair < DRAGON_BASE) yakuman.push("Little Four Winds");
  if (allTiles.every(isHonor)) yakuman.push("All Honors");
  if (allTiles.every(isTerminal)) yakuman.push("All Terminals");
  if (allTiles.every((i) => GREENS.has(i))) yakuman.push("All Green");
  if (kongs === 4) yakuman.push("Four Kongs");
  if (menzen && sets.every((s) => !s.open && !s.kong) && suits.size === 1 && !honors) {
    const s = suitOf(pair) * 9;
    const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    if (need.every((n, r) => counts[s + r]! >= n)) yakuman.push("Nine Gates");
  }
  if (yakuman.length > 0) return { yaku: yakumanItems(yakuman), yakuman: yakuman.length, fu: 0 };

  const yaku: YakuItem[] = situational(ctx, menzen);
  const add = (name: YakuName) => {
    const y = item(name, menzen);
    if (y) yaku.push(y);
  };

  const yakuhaiPair = pair === RED || pair === GREEN || pair === WHITE || pair === seat || pair === round;
  const pinfu = menzen && chows.length === 4 && !yakuhaiPair && wait === "ryanmen";
  if (pinfu) add("Pinfu");
  if (allTiles.every(isSimple)) add("All Simples");

  if (menzen) {
    const seen = new Map<number, number>();
    for (const c of chows) seen.set(c.index, (seen.get(c.index) ?? 0) + 1);
    const doubles = [...seen.values()].reduce((n, k) => n + Math.floor(k / 2), 0);
    if (doubles >= 2) add("Twice Pure Double Sequence");
    else if (doubles === 1) add("Pure Double Sequence");
  }

  if (hasPung(WHITE)) add("White Dragon");
  if (hasPung(GREEN)) add("Green Dragon");
  if (hasPung(RED)) add("Red Dragon");
  if (hasPung(seat)) add("Seat Wind");
  if (hasPung(round)) add("Round Wind");

  const chowAt = (i: number) => chows.some((c) => c.index === i);
  for (let r = 0; r < 7; r++) {
    if (chowAt(r) && chowAt(r + 9) && chowAt(r + 18)) {
      add("Mixed Triple Sequence");
      break;
    }
  }
  for (let s = 0; s < 3; s++) {
    if (chowAt(s * 9) && chowAt(s * 9 + 3) && chowAt(s * 9 + 6)) {
      add("Pure Straight");
      break;
    }
  }

  const outside = (s: Set3) => (s.kind === "pung" ? isTermOrHonor(s.index) : s.index % 9 === 0 || s.index % 9 === 6);
  if (chows.length > 0 && isTermOrHonor(pair) && sets.every(outside)) {
    add(honors ? "Half Outside Hand" : "Fully Outside Hand");
  }

  if (pungs.length === 4) add("All Triplets");
  if (concealedPungs === 3) add("Three Concealed Triplets");
  for (let r = 0; r < 9; r++) {
    if (hasPung(r) && hasPung(r + 9) && hasPung(r + 18)) add("Triple Triplets");
  }
  if (kongs === 3) add("Three Kongs");
  if (allTiles.every(isTermOrHonor)) add("All Terminals and Honors");
  const dragonPungs = [RED, GREEN, WHITE].filter(hasPung).length;
  if (dragonPungs === 2 && pair >= DRAGON_BASE) add("Little Three Dragons");
  if (suits.size === 1) add(honors ? "Half Flush" : "Full Flush");

  // Fu.
  let fu: number;
  if (pinfu) fu = ctx.tsumo ? 20 : 30;
  else {
    fu = 20;
    if (menzen && !ctx.tsumo) fu += 10;
    if (ctx.tsumo) fu += 2;
    for (const p of pungs) {
      let f = 2;
      if (p.concealedPung) f *= 2;
      if (isTermOrHonor(p.index)) f *= 2;
      if (p.kong) f *= 4;
      fu += f;
    }
    if (pair === RED || pair === GREEN || pair === WHITE) fu += 2;
    if (pair === seat) fu += 2;
    if (pair === round) fu += 2;
    if (wait === "kanchan" || wait === "penchan" || wait === "tanki") fu += 2;
    fu = fu === 20 && !menzen ? 30 : roundUp(fu, 10);
  }
  return { yaku, yakuman: 0, fu };
}

function scoreSevenPairs(counts: readonly number[], ctx: RiichiContext): Scored {
  const faces = counts.flatMap((c, i) => (c === 2 ? [i] : []));
  const yakuman = situationalYakuman(ctx);
  if (faces.every(isHonor)) yakuman.push("All Honors");
  if (yakuman.length > 0) return { yaku: yakumanItems(yakuman), yakuman: yakuman.length, fu: 0 };
  const yaku = situational(ctx, true);
  const add = (name: YakuName) => yaku.push(item(name, true)!);
  add("Seven Pairs");
  if (faces.every(isSimple)) add("All Simples");
  if (faces.every(isTermOrHonor)) add("All Terminals and Honors");
  const suits = new Set(faces.filter(isSuitIndex).map(suitOf));
  if (suits.size === 1) add(faces.some(isHonor) ? "Half Flush" : "Full Flush");
  return { yaku, yakuman: 0, fu: 25 };
}

/** How many dora, red fives and ura dora the hand holds (melds included, kongs as four). */
export function countDora(tiles: readonly Tile[], indicators: readonly Tile[]): number {
  const dora = indicators.map((t) => doraOf(indexOf(t)));
  return tiles.reduce((n, t) => n + dora.filter((d) => d === indexOf(t)).length, 0);
}

/**
 * Scores `hand` (the concealed tiles, without the winning tile) completed by `winTile`, with its
 * `melds`. Null when the 14 tiles are not a complete hand. A complete hand with no yaku comes
 * back with `hasYaku: false`: it may not win.
 */
export function scoreRiichi(hand: readonly Tile[], melds: readonly Meld[], winTile: Tile, ctx: RiichiContext): RiichiScore | null {
  const concealedTiles = [...hand, winTile];
  const counts = countsOf(concealedTiles);
  const win = indexOf(winTile);
  if (win < 0) return null;
  const menzen = melds.every((m) => !m.isOpen);
  const candidates: Scored[] = [];

  if (melds.length === 0 && isKokushi(counts)) {
    const yakuman: YakuName[] = ["Thirteen Orphans", ...situationalYakuman(ctx)];
    candidates.push({ yaku: yakumanItems(yakuman), yakuman: yakuman.length, fu: 0 });
  }
  if (melds.length === 0 && isSevenPairs(counts)) candidates.push(scoreSevenPairs(counts, ctx));
  for (const shape of shapesOf(counts, melds, win, ctx.tsumo)) candidates.push(scoreStandard(shape, ctx, menzen, counts));
  if (candidates.length === 0) return null;

  const allTiles = [...concealedTiles, ...melds.flatMap((m) => m.tiles)];
  const doraCount = countDora(allTiles, ctx.doraIndicators ?? []);
  const redCount = allTiles.filter(isRedFive).length;
  const riichi = ctx.riichi || ctx.doubleRiichi;
  const uraCount = riichi ? countDora(allTiles, ctx.uraIndicators ?? []) : 0;

  const finish = (c: Scored): RiichiScore => {
    const hasYaku = c.yaku.length > 0;
    if (c.yakuman > 0) {
      const { basic, limit } = basicPoints(13, 0, c.yakuman);
      return { items: c.yaku, hasYaku, han: 13 * c.yakuman, fu: c.fu, yakuman: c.yakuman, dora: 0, redFives: 0, uraDora: 0, basic, limit };
    }
    const items: YakuItem[] = [...c.yaku];
    if (hasYaku) {
      if (doraCount > 0) items.push({ name: "Dora", native: "ドラ", han: doraCount });
      if (redCount > 0) items.push({ name: "Red Five", native: "赤ドラ", han: redCount });
      if (uraCount > 0) items.push({ name: "Ura Dora", native: "裏ドラ", han: uraCount });
    }
    const han = items.reduce((n, y) => n + y.han, 0);
    const { basic, limit } = hasYaku ? basicPoints(han, c.fu) : { basic: 0, limit: "" as const };
    return { items, hasYaku, han, fu: c.fu, yakuman: 0, dora: hasYaku ? doraCount : 0, redFives: hasYaku ? redCount : 0, uraDora: hasYaku ? uraCount : 0, basic, limit };
  };

  return candidates
    .map(finish)
    .sort((a, b) => Number(b.hasYaku) - Number(a.hasYaku) || b.basic - a.basic || b.han - a.han || b.fu - a.fu)[0]!;
}

/** Labels for a result card: "Riichi 立直 (1)", "Dora ドラ (2)". */
export function riichiLabels(score: RiichiScore): string[] {
  return score.items.map((y) => `${y.name} ${y.native} (${score.yakuman > 0 ? "Yakuman" : y.han})`);
}

/* ---------- Waits ---------- */

/**
 * The faces that would complete `hand` (13 - 3 per meld tiles), by shape alone: a standard hand,
 * Seven Pairs or Thirteen Orphans. A face the hand already holds all four of is not a wait.
 * Empty: not ready (noten).
 */
export function riichiWaits(hand: readonly Tile[], meldCount: number): number[] {
  const counts = countsOf(hand);
  const waits: number[] = [];
  for (let f = 0; f < 34; f++) {
    if (counts[f]! >= 4) continue;
    counts[f]!++;
    const ok =
      readings([...counts]).some((r) => r.groups.length + meldCount === 4) ||
      (meldCount === 0 && (isSevenPairs(counts) || isKokushi(counts)));
    counts[f]!--;
    if (ok) waits.push(f);
  }
  return waits;
}

/** The face index of a tile (0-33), or -1 for a flower. */
export const riichiFace = indexOf;

/* ---------- Payments ---------- */

export interface RiichiSettlement {
  readonly playerCount: number;
  readonly winner: SeatIndex;
  readonly dealerSeat: SeatIndex;
  readonly tsumo: boolean;
  /** Ron: the seat that dealt in pays alone. */
  readonly chucker?: SeatIndex;
  readonly basic: number;
  /** Counters on the table (本場): 300 more per counter, split on a tsumo. */
  readonly honba: number;
}

const up100 = (n: number) => roundUp(n, 100);

/**
 * Who pays whom. Ron: the discarder pays 4 × basic (6 × for a dealer winner) plus 300 a counter.
 * Tsumo: a dealer winner takes 2 × basic from each; a non-dealer takes 2 × from the dealer and
 * 1 × from the others; each payer adds 100 a counter. Every amount rounds up to 100.
 */
export function settleRiichi(s: RiichiSettlement): Payment[] {
  const dealerWins = s.winner === s.dealerSeat;
  if (!s.tsumo) {
    if (s.chucker === undefined || s.chucker === s.winner) return [];
    return [{ from: s.chucker, to: s.winner, amount: up100(s.basic * (dealerWins ? 6 : 4)) + 300 * s.honba }];
  }
  const payments: Payment[] = [];
  for (let seat = 0; seat < s.playerCount; seat++) {
    if (seat === s.winner) continue;
    const times = dealerWins || seat === s.dealerSeat ? 2 : 1;
    payments.push({ from: seat as SeatIndex, to: s.winner, amount: up100(s.basic * times) + 100 * s.honba });
  }
  return payments;
}

/**
 * Tenpai payments at an exhaustive draw (ノーテン罰符): 3000 from the noten seats to the tenpai
 * seats, split evenly. Nothing moves when all or none are ready.
 */
export function settleNoten(playerCount: number, tenpai: readonly SeatIndex[]): Payment[] {
  const ready = tenpai.length;
  if (ready === 0 || ready === playerCount) return [];
  const noten = Array.from({ length: playerCount }, (_, i) => i as SeatIndex).filter((s) => !tenpai.includes(s));
  const each = 3000 / noten.length / ready;
  const payments: Payment[] = [];
  for (const from of noten) for (const to of tenpai) payments.push({ from, to, amount: each });
  return payments;
}
