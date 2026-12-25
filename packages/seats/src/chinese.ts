import { chinese as cc } from "@ourjong/boardgames";
import type { SeatAdapter } from "./types.ts";
import { turnSeat } from "./types.ts";

/**
 * Chinese Checkers for two, three, four or six seats. Nothing is hidden; the host keeps the game
 * so the seats agree. Action: "move <hole> <hole> …", the holes a marble passes through. Option
 * `long` (0/1): long hops. In a view the players are renumbered so the viewer is player 0 (the
 * table turns the star so their point is at the bottom) and the others are marked as not theirs.
 */
export const chineseSeats: SeatAdapter<cc.CCGame> = {
  kind: "chinese",
  seats: { min: 2, max: 6 },
  allowedPlayers: [2, 3, 4, 6],
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    return { long: o.long === 1 ? 1 : 0, level: o.level === 1 || o.level === 3 ? o.level : 2 };
  },
  newGame: (o, players) => {
    const n = ([2, 3, 4, 6] as number[]).includes(players) ? players : players > 4 ? 6 : players;
    return cc.newGame(
      Array.from({ length: n }, (_, i) => ({ name: `Player ${i + 1}`, bot: 0 as const })),
      o.long === 1,
    );
  },
  toAct: (g) => (g.over ? [] : [g.turn]),
  act: (g, seat, action) => {
    if (g.over || g.turn !== seat) return null;
    const m = /^move((?: \d{1,3}){2,40})$/.exec(action);
    if (!m) return null;
    const path = m[1]!.trim().split(" ").map(Number);
    return cc.isLegal(g, path) ? cc.play(g, path) : null;
  },
  bot: (g, seat, level, rng) => {
    if (g.over || g.turn !== seat) return null;
    const m = cc.botMove(g, rng, level);
    return m ? `move ${m.join(" ")}` : null;
  },
  view: (g, seat) => {
    const n = g.players.length;
    const players = g.players.map((_, i) => g.players[(i + seat) % n]!).map((p, i) => ({ ...p, bot: (i === 0 ? 0 : 2) as 0 | 2 }));
    return {
      ...g,
      players,
      board: g.board.map((p) => (p < 0 ? p : turnSeat(p, seat, n))),
      turn: turnSeat(g.turn, seat, n),
      winner: g.winner === null ? null : turnSeat(g.winner, seat, n),
    };
  },
  over: (g) => g.over,
};
