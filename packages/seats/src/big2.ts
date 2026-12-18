import { big2 } from "@ourjong/cardgames";
import type { SeatAdapter } from "./types.ts";
import { cardsById, hide, turnSeat, turnSeats } from "./types.ts";

/**
 * Big 2 for four seats: the deals, the running totals and the last deal's scores, as the Big 2
 * table keeps them (apps/client/src/cardgames/Big2App.tsx). Actions: "play <card ids>", "pass",
 * "next" (deal again, once a deal is over).
 */
export interface Big2Game {
  readonly deal: big2.Big2Deal;
  readonly totals: readonly number[];
  readonly dealNo: number;
  readonly deals: number;
  readonly level: big2.Big2Level;
  readonly lastScores: readonly number[] | null;
}

export const BIG2_DEALS = [4, 8, 12] as const;

/** Adds up a finished deal. */
export function finishBig2(g: Big2Game): Big2Game {
  if (g.deal.winner === null || g.lastScores) return g;
  const scores = big2.scoreDeal(g.deal);
  return { ...g, totals: g.totals.map((t, i) => t + scores[i]!), lastScores: scores };
}

const over = (g: Big2Game) => g.dealNo >= g.deals && g.deal.winner !== null;

export const big2Seats: SeatAdapter<Big2Game> = {
  kind: "big2",
  seats: { min: 4, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { deals?: unknown; level?: unknown }) : {};
    return { deals: BIG2_DEALS.includes(o.deals as 4) ? (o.deals as number) : 8, level: o.level === 1 || o.level === 3 ? o.level : 2 };
  },
  newGame: (options, _players, rng) => ({ deal: big2.dealBig2(rng), totals: [0, 0, 0, 0], dealNo: 1, deals: options.deals ?? 8, level: (options.level ?? 2) as big2.Big2Level, lastScores: null }),
  toAct: (g) => (over(g) ? [] : g.deal.winner !== null ? [0, 1, 2, 3] : [g.deal.turn]),
  act: (g, seat, action, rng) => {
    if (over(g)) return null;
    const d = g.deal;
    if (action === "next") return d.winner !== null ? { ...g, deal: big2.dealBig2(rng), dealNo: g.dealNo + 1, lastScores: null } : null;
    if (d.winner !== null || d.turn !== seat) return null;
    if (action === "pass") return big2.canPass(d) ? finishBig2({ ...g, deal: big2.pass(d) }) : null;
    const [verb, ...ids] = action.split(" ");
    if (verb !== "play" || ids.length === 0) return null;
    const cards = cardsById(d.hands[seat]!, ids);
    if (!cards || !big2.canPlay(d, cards)) return null;
    return finishBig2({ ...g, deal: big2.playCards(d, cards) });
  },
  bot: (g, seat, level, rng) => {
    const d = g.deal;
    if (over(g) || d.winner !== null || d.turn !== seat) return null;
    const play = big2.big2Bot(d, level, rng);
    return play ? `play ${play.map((c) => c.id).join(" ")}` : "pass";
  },
  view: (g, seat) => {
    const d = g.deal;
    const t = (s: number) => turnSeat(s, seat, 4);
    // Once someone goes out, every hand is shown (they count against their holders).
    const hands = d.hands.map((h, i) => (i === seat || d.winner !== null ? h : hide(h, i)));
    return {
      ...g,
      deal: {
        ...d,
        hands: turnSeats(hands, seat),
        turn: t(d.turn),
        current: d.current ? { ...d.current, by: t(d.current.by) } : null,
        winner: d.winner === null ? null : t(d.winner),
        log: d.log.map((l) => ({ ...l, seat: t(l.seat) })),
      },
      totals: turnSeats(g.totals, seat),
      lastScores: g.lastScores ? turnSeats(g.lastScores, seat) : null,
    };
  },
  over,
};
