import { gin as gr } from "@ourjong/cardgames";
import type { SeatAdapter } from "./types.ts";
import { cardsById, hide, turnSeat, turnSeats } from "./types.ts";

/**
 * Gin Rummy for two, as its table keeps it. Actions: "draw stock|discard", "discard <id>",
 * "knock <id>" (gin when no deadwood is left), "next" (the next hand).
 */
export interface GinGame {
  readonly hand: gr.GinHand;
  readonly score: readonly [number, number];
  readonly level: gr.GinLevel;
  readonly target: number;
  readonly counted: boolean;
}

export const GIN_TARGETS = [50, 100, 150] as const;

export function countGin(g: GinGame): GinGame {
  if (g.hand.phase !== "done" || g.counted) return g;
  const r = g.hand.result!;
  const score: [number, number] = [g.score[0], g.score[1]];
  if (r.winner !== null) score[r.winner] += r.points;
  if (Math.max(...score) >= g.target) score[score[0] >= g.target ? 0 : 1] += gr.GAME_BONUS;
  return { ...g, score, counted: true };
}

const over = (g: GinGame) => g.counted && Math.max(...g.score) >= g.target;
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
const turnPair = <T>(p: readonly T[], seat: number) => turnSeats(p, seat) as unknown as readonly [T, T];

export const ginSeats: SeatAdapter<GinGame> = {
  kind: "gin",
  seats: { min: 2, max: 2 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { target?: unknown; level?: unknown }) : {};
    return { target: GIN_TARGETS.includes(o.target as 100) ? (o.target as number) : 100, level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ hand: gr.dealGin(1, rng), score: [0, 0], level: level(o.level), target: o.target ?? 100, counted: false }),
  toAct: (g) => (over(g) ? [] : g.hand.phase === "done" ? [0, 1] : [g.hand.turn]),
  act: (g, seat, action, rng) => {
    const h = g.hand;
    if (over(g)) return null;
    if (action === "next") return h.phase === "done" ? { ...g, hand: gr.dealGin(1 - h.dealer, rng), counted: false } : null;
    if (h.phase === "done" || h.turn !== seat) return null;
    const [verb, arg, extra] = action.split(" ");
    if (extra !== undefined) return null;
    if (verb === "draw" && h.phase === "draw" && (arg === "stock" || arg === "discard")) return { ...g, hand: gr.drawGin(h, arg) };
    if ((verb === "discard" || verb === "knock") && h.phase === "discard") {
      const card = cardsById(h.hands[seat]!, [arg ?? ""])?.[0];
      if (!card || !(verb === "knock" ? gr.canKnock(h, card) : gr.canDiscard(h, card))) return null;
      return countGin({ ...g, hand: gr.discardGin(h, card, verb === "knock") });
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const h = g.hand;
    if (over(g) || h.phase === "done" || h.turn !== seat) return null;
    if (h.phase === "draw") return `draw ${gr.ginBotDraw(h, lv, rng)}`;
    const { card, knock } = gr.ginBotDiscard(h, lv, rng);
    return `${knock ? "knock" : "discard"} ${card.id}`;
  },
  view: (g, seat) => {
    const h = g.hand;
    const t = (s: number) => turnSeat(s, seat, 2);
    const open = h.phase === "done";
    const r = h.result;
    return {
      ...g,
      hand: {
        ...h,
        dealer: t(h.dealer),
        hands: turnSeats(
          h.hands.map((cards, i) => (i === seat || open ? [...cards] : hide(cards, i))),
          seat,
        ),
        stock: hide(h.stock, 5),
        turn: t(h.turn),
        result: r
          ? {
              ...r,
              knocker: r.knocker === null ? null : t(r.knocker),
              winner: r.winner === null ? null : t(r.winner),
              arrangements: turnSeats(r.arrangements, seat),
              deadwood: turnSeats(r.deadwood, seat),
            }
          : null,
      },
      score: turnPair(g.score, seat),
    };
  },
  over,
};
