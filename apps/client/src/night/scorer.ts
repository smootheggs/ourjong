import { LIMIT_FAN, PATTERN_FAN, RULE_SETS, TW_TAI_NATIVE, calculateFan, calculateTai, faceIndex, readings, settleTai, settleWin } from "@ourjong/engine";
import type { Meld, Payment, SeatIndex, Tile, TileFace, WindName } from "@ourjong/engine";

/**
 * The mahjong scorer for real tables: the tiles of a winning hand go in, and out come the faan
 * or tai, worked out by the same engines the Ourjong tables use, and who pays whom.
 *
 * Hands are written as faces in the order they were added: the concealed tiles (winning tile
 * last), the exposed sets (chows, pungs and kongs, three or four at a time), and for Taiwanese
 * the flowers and seasons.
 */

export type ScorerRules = "hk" | "tw";

export interface ScorerHand {
  readonly concealed: readonly TileFace[];
  readonly exposed: readonly TileFace[];
  readonly flowers: readonly TileFace[];
}

export const EMPTY_HAND: ScorerHand = { concealed: [], exposed: [], flowers: [] };

export interface ScorerContext {
  readonly rules: ScorerRules;
  readonly seatWind: WindName;
  readonly prevailingWind: WindName;
  readonly selfDrawn: boolean;
  /** Faan or tai the table adds by its own house rules (flowers in Hong Kong, say). */
  readonly extras: number;
  /** Taiwanese only: the winning tile came from the back of the wall after a kong. */
  readonly afterKong?: boolean;
  /** Taiwanese only: the last tile of the wall, drawn or discarded. */
  readonly lastTile?: boolean;
  /** Taiwanese only: won on a tile added to a pung (搶槓). */
  readonly robbingKong?: boolean;
}

export interface ScoreLine {
  readonly name: string;
  readonly native?: string;
  readonly value: number;
}

export type HandScore =
  | {
      readonly ok: true;
      readonly unit: "faan" | "tai";
      readonly total: number;
      readonly lines: readonly ScoreLine[];
      /** Hong Kong's 3-faan minimum (0 for Taiwanese). */
      readonly minimum: number;
    }
  | { readonly ok: false; readonly reason: string };

/** How many tiles a finished hand holds, sets in play: 14 (Hong Kong) or 17 (Taiwanese), kongs adding one each. */
export const handSize = (rules: ScorerRules): number => (rules === "tw" ? 17 : 14);
export const HK_MINIMUM = RULE_SETS["hk-old-style"].minimumScore;

const sameFace = (a: TileFace, b: TileFace) => faceKey(a) === faceKey(b);

export function faceKey(face: TileFace): string {
  switch (face.kind) {
    case "suit":
      return `${face.suit}-${face.rank}`;
    case "wind":
      return `wind-${face.wind}`;
    case "dragon":
      return `dragon-${face.dragon}`;
    case "flower":
    case "season":
      return `${face.kind}-${face.number}`;
    default:
      return "custom";
  }
}

/** Tiles for the engine, with made-up ids (the scorer has no wall). */
function toTiles(faces: readonly TileFace[], start: number): Tile[] {
  const copies = new Map<string, number>();
  return faces.map((face, i) => {
    const key = faceKey(face);
    const copy = copies.get(key) ?? 0;
    copies.set(key, copy + 1);
    return { id: start + i, face, copy };
  });
}

/** How many of one face a hand may hold (four of each, one of each flower). */
export function canAdd(hand: ScorerHand, face: TileFace): boolean {
  const all = [...hand.concealed, ...hand.exposed, ...hand.flowers];
  const limit = face.kind === "flower" || face.kind === "season" ? 1 : 4;
  return all.filter((f) => sameFace(f, face)).length < limit;
}

/**
 * Reads the exposed tiles as sets, in the order they were added: four alike make a kong, three
 * alike a pung, three in a row of one suit a chow. Null when they don't divide into sets yet.
 */
export function exposedSets(faces: readonly TileFace[]): Meld[] | null {
  const tiles = toTiles(faces, 1000);
  const melds: Meld[] = [];
  let i = 0;
  while (i < tiles.length) {
    const four = tiles.slice(i, i + 4);
    if (four.length === 4 && four.every((t) => sameFace(t.face, four[0]!.face))) {
      melds.push({ type: "kong", tiles: four, isOpen: true, kongVariant: "exposed" } as Meld);
      i += 4;
      continue;
    }
    const three = tiles.slice(i, i + 3);
    if (three.length < 3) return null;
    if (three.every((t) => sameFace(t.face, three[0]!.face))) melds.push({ type: "pung", tiles: three, isOpen: true });
    else if (isChow(three.map((t) => t.face))) melds.push({ type: "chow", tiles: three, isOpen: true });
    else return null;
    i += 3;
  }
  return melds;
}

function isChow(faces: readonly TileFace[]): boolean {
  if (!faces.every((f) => f.kind === "suit")) return false;
  const suit = faces.map((f) => (f.kind === "suit" ? f : null));
  if (new Set(suit.map((f) => f!.suit)).size !== 1) return false;
  const ranks = suit.map((f) => f!.rank).sort((a, b) => a - b);
  return ranks[1] === ranks[0]! + 1 && ranks[2] === ranks[0]! + 2;
}

/** Scores the hand, or says what is still missing. */
export function scoreHand(hand: ScorerHand, ctx: ScorerContext): HandScore {
  const melds = exposedSets(hand.exposed);
  if (melds === null) return { ok: false, reason: "The exposed tiles don't make whole sets yet" };
  const kongs = melds.filter((m) => m.type === "kong").length;
  const sets = ctx.rules === "tw" ? 5 : 4;
  const wanted = 3 * (sets - melds.length) + 2;
  if (hand.concealed.length < wanted) {
    const left = wanted - hand.concealed.length;
    return { ok: false, reason: `Add ${left} more tile${left === 1 ? "" : "s"} (the winning tile last)` };
  }
  if (hand.concealed.length > wanted) {
    const extra = hand.concealed.length - wanted;
    return { ok: false, reason: `That's ${extra} tile${extra === 1 ? "" : "s"} too many${kongs === 0 ? " (put kongs with the exposed sets)" : ""}` };
  }

  const concealed = toTiles(hand.concealed, 0);
  const winning = concealed[concealed.length - 1]!;

  if (ctx.rules === "hk") {
    const result = calculateFan(concealed, melds, winning, ctx.seatWind, ctx.prevailingWind);
    // A hand of plain sets is still a win, worth 0 faan: tell it apart from tiles that aren't a hand.
    if (result.patterns.length === 0 && !isFourSetsAndAPair(hand.concealed)) return { ok: false, reason: "Not a winning hand: four sets and a pair are needed" };
    const lines: ScoreLine[] = result.patterns.map((name) => ({ name, value: (PATTERN_FAN as Record<string, number>)[name] ?? 0 }));
    if (ctx.extras > 0) lines.push({ name: "House extras", value: ctx.extras });
    const total = Math.min(LIMIT_FAN, result.totalFan + ctx.extras);
    return { ok: true, unit: "faan", total, lines, minimum: HK_MINIMUM };
  }

  const result = calculateTai(concealed, melds, winning, {
    seatWind: ctx.seatWind,
    prevailingWind: ctx.prevailingWind,
    selfDrawn: ctx.selfDrawn,
    afterKong: ctx.afterKong,
    lastTile: ctx.lastTile,
    robbingKong: ctx.robbingKong,
    flowers: toTiles(hand.flowers, 2000),
  });
  if (result === null) return { ok: false, reason: "Not a winning hand: five sets and a pair are needed" };
  const lines: ScoreLine[] = result.items.map((item) => ({
    name: item.times > 1 ? `${item.name} ×${item.times}` : item.name,
    native: TW_TAI_NATIVE[item.name],
    value: item.tai * item.times,
  }));
  if (ctx.extras > 0) lines.push({ name: "House extras", value: ctx.extras });
  return { ok: true, unit: "tai", total: result.totalTai + ctx.extras, lines, minimum: 0 };
}

function isFourSetsAndAPair(faces: readonly TileFace[]): boolean {
  const counts = new Array<number>(34).fill(0);
  for (const face of faces) {
    const i = faceIndex(face);
    if (i === null) return false;
    counts[i]++;
  }
  return readings(counts).length > 0;
}

export interface TableSeats {
  /** Players at the table, 2 to 4. */
  readonly count: number;
  readonly winner: number;
  /** Who discarded the winning tile, when it wasn't self-drawn. */
  readonly discarder: number | null;
  /** Taiwanese: the dealer, and the hands they have kept (連莊). */
  readonly dealer: number;
  readonly dealerRepeats: number;
}

export const TW_BASE = 50;
export const TW_PER_TAI = 20;

/** Who pays whom, by Ourjong's rules for each variant. */
export function settle(score: Extract<HandScore, { ok: true }>, ctx: ScorerContext, seats: TableSeats): Payment[] {
  const winner = seats.winner as SeatIndex;
  const chucker = seats.discarder === null ? undefined : (seats.discarder as SeatIndex);
  if (score.unit === "faan") {
    return settleWin(seats.count, { winners: [winner], selfDrawn: ctx.selfDrawn, chucker, result: { totalFan: score.total, patterns: [] } });
  }
  return settleTai({
    playerCount: seats.count,
    winner,
    selfDrawn: ctx.selfDrawn,
    chucker,
    handTai: score.total,
    dealerSeat: seats.dealer as SeatIndex,
    dealerRepeats: seats.dealerRepeats,
    base: TW_BASE,
    perTai: TW_PER_TAI,
  });
}

/** Each seat's change from the payments, for the score pad. */
export function deltas(count: number, payments: readonly Payment[]): number[] {
  const out = new Array<number>(count).fill(0);
  for (const p of payments) {
    out[p.from] -= p.amount;
    out[p.to] += p.amount;
  }
  return out;
}

/* ---------- The tile picker ---------- */

export type PickerTab = "dots" | "characters" | "bamboo" | "honors" | "flowers";

export function pickerFaces(tab: PickerTab): TileFace[] {
  if (tab === "honors") {
    return [
      ...(["east", "south", "west", "north"] as const).map((wind) => ({ kind: "wind", wind }) as TileFace),
      ...(["red", "green", "white"] as const).map((dragon) => ({ kind: "dragon", dragon }) as TileFace),
    ];
  }
  if (tab === "flowers") {
    return [
      ...([1, 2, 3, 4] as const).map((number) => ({ kind: "flower", number }) as TileFace),
      ...([1, 2, 3, 4] as const).map((number) => ({ kind: "season", number }) as TileFace),
    ];
  }
  return ([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((rank) => ({ kind: "suit", suit: tab, rank }) as TileFace);
}

/** A face as a tile the table's TileView can draw. */
export const faceTile = (face: TileFace, id: number): Tile => ({ id, face, copy: 0 });
