import { MAX_PLAYERS, MIN_PLAYERS, sortRack } from "@ourjong/rummy";
import type { BotLevel, RummyState, SeatConfig, Tile } from "@ourjong/rummy";

/**
 * The Rummy Tiles screens' own small rules: who sits where, what the seats are called, and how a
 * rack keeps the order its player gave it. Names live only in memory, like mahjong's.
 */

export type SeatKind = "person" | "bot";

export interface SeatChoice {
  readonly kind: SeatKind;
  /** A person's name as typed; blank means "Player n". Ignored for bots. */
  readonly name: string;
}

export interface RummySetup {
  readonly seats: readonly SeatChoice[];
  readonly botLevel: BotLevel;
  /** Seconds a person has for a turn; 0 for no clock. */
  readonly timer: number;
}

export const TIMER_CHOICES = [0, 60, 120, 180] as const;
export const NAME_MAX = 16;

export const LEVEL_NAMES: Record<BotLevel, string> = { 1: "Novice", 2: "Intermediate", 3: "Expert" };

export function defaultSetup(botLevel: BotLevel): RummySetup {
  return {
    seats: [
      { kind: "person", name: "" },
      { kind: "bot", name: "" },
      { kind: "bot", name: "" },
      { kind: "bot", name: "" },
    ],
    botLevel,
    timer: 0,
  };
}

/** Changes the number of seats, keeping the ones already set up. New seats are bots. */
export function withPlayerCount(setup: RummySetup, count: number): RummySetup {
  const n = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.round(count)));
  const seats = setup.seats.slice(0, n);
  while (seats.length < n) seats.push({ kind: "bot", name: "" });
  return { ...setup, seats };
}

/** The first seat is always a person: someone has to hold the tablet. */
export function withSeat(setup: RummySetup, index: number, seat: Partial<SeatChoice>): RummySetup {
  return {
    ...setup,
    seats: setup.seats.map((s, i) => (i === index ? { kind: i === 0 ? "person" : (seat.kind ?? s.kind), name: (seat.name ?? s.name).slice(0, NAME_MAX) } : s)),
  };
}

/** The engine's seats: people by name (or "Player n"), bots numbered when there is more than one. */
export function seatConfigs(setup: RummySetup): SeatConfig[] {
  const botCount = setup.seats.filter((s) => s.kind === "bot").length;
  let botNumber = 0;
  const used = new Set<string>();
  return setup.seats.map((seat, i) => {
    if (seat.kind === "bot") {
      botNumber++;
      return { name: `Bot${botCount > 1 ? ` ${botNumber}` : ""} · ${LEVEL_NAMES[setup.botLevel]}`, bot: setup.botLevel };
    }
    let name = seat.name.trim().replace(/\s+/g, " ") || `Player ${i + 1}`;
    // Two people with the same name would make "Pass to Sam" ambiguous.
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${seat.name.trim() || `Player ${i + 1}`} ${k}`;
    used.add(name.toLowerCase());
    return { name };
  });
}

export const peopleIn = (seats: readonly SeatConfig[]): number[] => seats.flatMap((s, i) => (s.bot ? [] : [i]));

/**
 * A rack in the order its player arranged it. `order` holds tile ids; tiles it doesn't know (just
 * drawn, or back from the table) go on the end in the order the engine gives them.
 */
export function arrangeRack(rack: readonly Tile[], order: readonly number[]): Tile[] {
  const at = new Map(order.map((id, i) => [id, i] as const));
  return rack
    .map((tile, i) => ({ tile, key: at.get(tile.id) ?? order.length + i }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.tile);
}

/** A new order after a sort button. */
export const sortedOrder = (rack: readonly Tile[], by: "runs" | "groups"): number[] => sortRack(rack, by).map((t) => t.id);

/** "0:42". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Now and then a bot reacts to a turn with a quick-chat emoji, the way people at a real table
 * do. Rare on purpose: a big play, a long run of draws, a round won. `random` returns 0–1.
 */
export function botReaction(
  before: RummyState,
  after: RummyState,
  played: number,
  random: () => number,
): { seat: number; emoji: string } | null {
  const mover = before.turn;
  const moverIsBot = Boolean(before.seats[mover]!.bot);
  const bots = before.seats.flatMap((s, i) => (s.bot && i !== mover ? [i] : []));
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length) % list.length]!;

  if (after.end) {
    const winner = after.end.winner;
    if (before.seats[winner]!.bot) return random() < 0.7 ? { seat: winner, emoji: pick(["🙏", "😂", "👋"]) } : null;
    return bots.length > 0 && random() < 0.7 ? { seat: pick(bots), emoji: pick(["👏", "😤"]) } : null;
  }
  if (moverIsBot && played >= 4) return random() < 0.5 ? { seat: mover, emoji: pick(["😂", "🀄"]) } : null;
  if (!moverIsBot && played >= 5 && bots.length > 0) return random() < 0.6 ? { seat: pick(bots), emoji: pick(["👏", "😤", "🤔"]) } : null;
  if (moverIsBot && played === 0 && after.seats[mover]!.rack.length >= 20) return random() < 0.25 ? { seat: mover, emoji: "😅" } : null;
  return null;
}
