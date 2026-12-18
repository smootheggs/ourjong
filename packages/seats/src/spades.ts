import { spades as sp } from "@ourjong/cardgames";
import type { SeatAdapter } from "./types.ts";
import { TRICK_PAUSE_MS, cardsById, ownHand, turnSeat, turnSeats, turnTeams, turnTrick } from "./types.ts";

/**
 * Spades for four seats in two partnerships (0 and 2 against 1 and 3), as the Spades table keeps
 * it. Actions: "bid <n>" (0 is nil), "play <card id>", "next" (deal again once a deal is done).
 */
export interface SpadesGame {
  readonly deal: sp.SpadesDeal;
  readonly scores: readonly sp.TeamScore[];
  readonly target: number;
  readonly level: sp.SpadesLevel;
  readonly lines: readonly string[][] | null;
  /** The winning team (0: seats 0 and 2), or null. */
  readonly winner: number | null;
}

export const SPADES_TARGETS = [200, 300, 500] as const;

export function settleSpades(g: SpadesGame): SpadesGame {
  if (g.deal.phase !== "done" || g.lines) return g;
  const { scores, lines } = sp.scoreSpades(g.deal, g.scores);
  return { ...g, scores, lines, winner: sp.spadesWinner(scores, g.target) };
}

const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);

export const spadesSeats: SeatAdapter<SpadesGame> = {
  kind: "spades",
  seats: { min: 4, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { target?: unknown; level?: unknown }) : {};
    return { target: SPADES_TARGETS.includes(o.target as 300) ? (o.target as number) : 300, level: level(o.level) };
  },
  newGame: (o, _players, rng) => ({
    deal: sp.dealSpades(3, rng),
    scores: [
      { points: 0, bags: 0 },
      { points: 0, bags: 0 },
    ],
    target: o.target ?? 300,
    level: level(o.level),
    lines: null,
    winner: null,
  }),
  toAct: (g) => (g.winner !== null ? [] : g.deal.phase === "done" ? [0, 1, 2, 3] : [g.deal.turn]),
  act: (g, seat, action, rng) => {
    const d = g.deal;
    if (g.winner !== null) return null;
    if (action === "next") return d.phase === "done" ? { ...g, deal: sp.dealSpades((d.dealer + 1) % 4, rng), lines: null } : null;
    if (d.turn !== seat || d.phase === "done") return null;
    const [verb, arg] = action.split(" ");
    if (verb === "bid" && d.phase === "bid" && /^\d{1,2}$/.test(arg ?? "") && Number(arg) <= 13) return { ...g, deal: sp.bid(d, Number(arg)) };
    if (verb === "play" && d.phase === "play") {
      const card = cardsById(sp.playable(d), [arg ?? ""])?.[0];
      return card ? settleSpades({ ...g, deal: sp.playCard(d, card) }) : null;
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const d = g.deal;
    if (g.winner !== null || d.phase === "done" || d.turn !== seat) return null;
    return d.phase === "bid" ? `bid ${sp.spadesBotBid(d, lv)}` : `play ${sp.spadesBotPlay(d, lv, rng).id}`;
  },
  view: (g, seat) => {
    const d = g.deal;
    const t = (s: number) => turnSeat(s, seat, 4);
    return {
      ...g,
      deal: {
        ...d,
        dealer: t(d.dealer),
        hands: turnSeats(ownHand(d.hands, seat), seat),
        bids: turnSeats(d.bids, seat),
        turn: t(d.turn),
        trick: turnTrick(d.trick, seat, 4),
        tricks: turnSeats(d.tricks, seat),
        lastTrick: d.lastTrick ? turnTrick(d.lastTrick, seat, 4) : null,
      },
      scores: turnTeams(g.scores, seat),
      lines: g.lines ? turnTeams(g.lines, seat) : null,
      winner: g.winner === null ? null : (g.winner + seat) % 2,
    };
  },
  over: (g) => g.winner !== null,
  pause: (g) => (g.deal.trick.plays.length === 0 && g.deal.lastTrick ? TRICK_PAUSE_MS : undefined),
};
