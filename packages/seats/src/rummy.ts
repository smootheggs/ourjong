import * as rm from "@ourjong/rummy";
import type { SeatAdapter } from "./types.ts";
import { turnSeat, turnSeats } from "./types.ts";

/**
 * Rummy Tiles for two to four seats. A turn goes as a whole: "turn <set>;<set>…" names every set
 * on the table afterwards by tile ids ("12,40,7;3,4,5"), checked as the table checks a turn;
 * or "draw". "next" deals the next round. The deal's seed is the host's own and never sent, and
 * a view hides the pool and the other racks; every seat but the viewer's is marked as a bot, so
 * the table treats them as players to watch.
 */
export const encodeTurn = (table: readonly rm.TableSet[]) => `turn ${table.map((s) => s.tiles.map((t) => t.id).join(",")).join(";")}`;

function decodeTurn(state: rm.RummyState, text: string): rm.Draft | null {
  if (!/^[0-9,;]{1,700}$/.test(text)) return null;
  const seat = state.seats[state.turn]!;
  const byId = new Map([...state.table.flatMap((s) => s.tiles), ...seat.rack].map((t) => [t.id, t]));
  const used = new Set<number>();
  let next = state.nextSetId;
  const table: rm.TableSet[] = [];
  for (const part of text.split(";")) {
    const tiles: rm.Tile[] = [];
    for (const raw of part.split(",")) {
      const tile = byId.get(Number(raw));
      if (!/^\d{1,3}$/.test(raw) || !tile || used.has(tile.id)) return null;
      used.add(tile.id);
      tiles.push(tile);
    }
    const same = state.table.find((s) => s.tiles.length === tiles.length && s.tiles.every((t) => used.has(t.id) && tiles.some((u) => u.id === t.id)));
    table.push({ id: same && !table.some((s) => s.id === same.id) ? same.id : `s${next++}`, tiles });
  }
  return { table, rack: seat.rack.filter((t) => !used.has(t.id)), nextSetId: next };
}

const hidden = (n: number, seat: number): rm.Tile[] => Array.from({ length: n }, (_, i) => ({ id: -1 - seat * 200 - i, kind: "joker" as const }));
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
const seedOf = (rng: () => number) => Array.from({ length: 4 }, () => Math.floor(rng() * 2 ** 32).toString(36)).join("");

export const rummySeats: SeatAdapter<rm.RummyState> = {
  kind: "rummy",
  seats: { min: 2, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { level?: unknown }) : {};
    return { level: level(o.level) };
  },
  newGame: (_o, players, rng) =>
    rm.newGame(
      Array.from({ length: players }, (_, i) => ({ name: `Player ${i + 1}` })),
      seedOf(rng),
    ),
  toAct: (g) => (g.end ? g.seats.map((_, i) => i) : [g.turn]),
  act: (g, seat, action, rng) => {
    if (action === "next") return g.end ? rm.nextRound(g, seedOf(rng)) : null;
    if (g.end || g.turn !== seat) return null;
    if (action === "draw") return rm.drawTile(g);
    if (!action.startsWith("turn ")) return null;
    const draft = decodeTurn(g, action.slice(5));
    return draft && rm.checkTurn(g, draft).ok ? rm.commitTurn(g, draft) : null;
  },
  bot: (g, seat, lv) => {
    if (g.end || g.turn !== seat) return null;
    const plan = rm.botTurn(g, lv);
    return plan ? encodeTurn(plan.table) : "draw";
  },
  view: (g, seat) => {
    const n = g.seats.length;
    return {
      ...g,
      seed: "",
      seats: turnSeats(
        g.seats.map((s, i) => (i === seat ? { ...s } : { ...s, rack: g.end ? s.rack : hidden(s.rack.length, i) })),
        seat,
      ).map((s, i) => (i === 0 ? { name: s.name, rack: s.rack, melded: s.melded } : { ...s, bot: 2 as const })),
      pool: hidden(g.pool.length, 9),
      turn: turnSeat(g.turn, seat, n),
      scores: turnSeats(g.scores, seat),
      end: g.end ? { ...g.end, winner: turnSeat(g.end.winner, seat, n) } : null,
      roundScores: g.roundScores ? turnSeats(g.roundScores, seat) : null,
    };
  },
  over: () => false,
  pause: () => 1100,
};
