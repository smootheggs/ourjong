import { doudizhu as dz } from "@ourjong/cardgames";
import type { SeatAdapter } from "./types.ts";
import { cardsById, hide, turnSeat, turnSeats } from "./types.ts";

/**
 * Dou Dizhu for three seats, as its table keeps it. Actions: "bid <0-3>", "play <card ids>",
 * "pass", "redeal" (after nobody bid), "next" (the next deal).
 */
export interface DdzGame {
  readonly deal: dz.DdzDeal;
  readonly level: dz.DdzLevel;
  readonly totals: readonly number[];
  readonly deals: number;
  readonly dealNo: number;
  readonly result: dz.DdzResult | null;
}

export const DDZ_DEALS = [3, 6, 12] as const;

export function settleDdz(g: DdzGame): DdzGame {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = dz.ddzResult(g.deal);
  return { ...g, result, totals: g.totals.map((t, i) => t + result.delta[i]!) };
}

const finished = (g: DdzGame) => !!g.result && g.dealNo >= g.deals;
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);

export const ddzSeats: SeatAdapter<DdzGame> = {
  kind: "doudizhu",
  seats: { min: 3, max: 3 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { deals?: unknown; level?: unknown }) : {};
    return { deals: DDZ_DEALS.includes(o.deals as 6) ? (o.deals as number) : 6, level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ deal: dz.dealDdz(0, rng), level: level(o.level), totals: [0, 0, 0], deals: o.deals ?? 6, dealNo: 1, result: null }),
  toAct: (g) => (finished(g) ? [] : g.deal.phase === "done" || g.deal.phase === "redeal" ? [0, 1, 2] : [g.deal.turn]),
  act: (g, seat, action, rng) => {
    const d = g.deal;
    if (finished(g)) return null;
    if (action === "redeal") return d.phase === "redeal" ? { ...g, deal: dz.dealDdz((d.first + 1) % 3, rng) } : null;
    if (action === "next") return d.phase === "done" ? { ...g, dealNo: g.dealNo + 1, result: null, deal: dz.dealDdz((d.first + 1) % 3, rng) } : null;
    if (d.turn !== seat) return null;
    const [verb, ...args] = action.split(" ");
    if (verb === "bid" && d.phase === "bid" && args.length === 1 && /^[0-3]$/.test(args[0]!)) return { ...g, deal: dz.bidDdz(d, Number(args[0])) };
    if (verb === "pass" && dz.canPass(d)) return { ...g, deal: dz.passDdz(d) };
    if (verb === "play" && d.phase === "play") {
      const cards = cardsById(d.hands[seat]!, args);
      return cards && dz.checkPlay(d, cards) === null ? settleDdz({ ...g, deal: dz.playDdz(d, cards) }) : null;
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const d = g.deal;
    if (finished(g)) return null;
    if (d.phase === "redeal") return "redeal";
    if (d.turn !== seat) return null;
    if (d.phase === "bid") return `bid ${dz.ddzBotBid(d, lv)}`;
    if (d.phase !== "play") return null;
    const p = dz.ddzBotPlay(d, lv, rng);
    return p ? `play ${p.map((c) => c.id).join(" ")}` : "pass";
  },
  view: (g, seat) => {
    const d = g.deal;
    const t = (s: number) => turnSeat(s, seat, 3);
    return {
      ...g,
      deal: {
        ...d,
        hands: turnSeats(
          d.hands.map((h, i) => (i === seat ? [...h] : hide(h, i))),
          seat,
        ),
        kitty: d.landlord === null ? hide(d.kitty, 9) : d.kitty,
        first: t(d.first),
        bids: turnSeats(d.bids, seat),
        landlord: d.landlord === null ? null : t(d.landlord),
        turn: t(d.turn),
        current: d.current ? { ...d.current, seat: t(d.current.seat) } : null,
        history: d.history.map((h) => ({ ...h, seat: t(h.seat) })),
        plays: turnSeats(d.plays, seat),
        winner: d.winner === null ? null : t(d.winner),
      },
      totals: turnSeats(g.totals, seat),
      result: g.result ? { ...g.result, delta: turnSeats(g.result.delta, seat) } : null,
    };
  },
  over: finished,
  pause: (g) => (g.deal.phase === "redeal" ? 1500 : undefined),
};
