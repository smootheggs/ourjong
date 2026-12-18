import { euchre as eu } from "@ourjong/cardgames";
import type { Suit } from "@ourjong/cards";
import type { SeatAdapter } from "./types.ts";
import { TRICK_PAUSE_MS, cardsById, ownHand, turnSeat, turnSeats, turnTeams } from "./types.ts";

/**
 * Euchre for four seats in two partnerships (0 and 2 against 1 and 3), as its table keeps it.
 * Actions: "pass", "order" or "order alone", "name <suit>" (+ " alone"), "discard <id>" (the
 * dealer, after an order up), "play <id>", "next" (the next hand).
 */
export interface EuchreGame {
  readonly deal: eu.EuchreDeal;
  readonly score: readonly [number, number];
  readonly level: eu.EuchreLevel;
  readonly target: number;
  readonly result: eu.EuchreScore | null;
}

export const EUCHRE_TARGETS = [5, 10, 15] as const;
const SUITS: readonly Suit[] = ["spades", "hearts", "clubs", "diamonds"];

export function settleEuchre(g: EuchreGame): EuchreGame {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = eu.scoreEuchre(g.deal);
  const score: [number, number] = [g.score[0], g.score[1]];
  score[result.team] += result.points;
  return { ...g, score, result };
}

const over = (g: EuchreGame) => Math.max(...g.score) >= g.target;
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
const trickSeats = <T extends { seat: number }>(trick: readonly T[], viewer: number) => trick.map((p) => ({ ...p, seat: turnSeat(p.seat, viewer, 4) }));

export const euchreSeats: SeatAdapter<EuchreGame> = {
  kind: "euchre",
  seats: { min: 4, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { target?: unknown; level?: unknown }) : {};
    return { target: EUCHRE_TARGETS.includes(o.target as 10) ? (o.target as number) : 10, level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ deal: eu.dealEuchre(3, rng), score: [0, 0], level: level(o.level), target: o.target ?? 10, result: null }),
  toAct: (g) => (over(g) ? [] : g.deal.phase === "done" ? [0, 1, 2, 3] : g.deal.phase === "discard" ? [g.deal.dealer] : [g.deal.turn]),
  act: (g, seat, action, rng) => {
    const d = g.deal;
    if (over(g)) return null;
    if (action === "next") return d.phase === "done" ? { ...g, deal: eu.dealEuchre((d.dealer + 1) % 4, rng), result: null } : null;
    const [verb, arg, extra] = action.split(" ");
    if (d.phase === "discard") {
      if (verb !== "discard" || seat !== d.dealer) return null;
      const card = cardsById(d.hands[seat]!, [arg ?? ""])?.[0];
      return card ? { ...g, deal: eu.dealerDiscard(d, card) } : null;
    }
    if (d.turn !== seat || d.phase === "done") return null;
    if (verb === "pass" && (d.phase === "order" || (d.phase === "name" && d.turn !== d.dealer))) return { ...g, deal: eu.passBid(d) };
    if (verb === "order" && d.phase === "order") return { ...g, deal: eu.orderUp(d, arg === "alone") };
    if (verb === "name" && d.phase === "name" && SUITS.includes(arg as Suit) && arg !== d.upcard.suit) return { ...g, deal: eu.nameTrump(d, arg as Suit, extra === "alone") };
    if (verb === "play" && d.phase === "play") {
      const card = cardsById(eu.euchrePlayable(d), [arg ?? ""])?.[0];
      return card ? settleEuchre({ ...g, deal: eu.playEuchre(d, card) }) : null;
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const d = g.deal;
    if (over(g) || d.phase === "done") return null;
    if (d.phase === "discard") return seat === d.dealer ? `discard ${eu.euchreBotDiscard(d).id}` : null;
    if (d.turn !== seat) return null;
    if (d.phase === "play") return `play ${eu.euchreBotPlay(d, lv, rng).id}`;
    const c = eu.euchreBotBid(d, lv);
    return c.call === "pass" ? "pass" : c.call === "order" ? `order${c.alone ? " alone" : ""}` : `name ${c.suit}${c.alone ? " alone" : ""}`;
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
        turn: t(d.turn),
        maker: d.maker === null ? null : t(d.maker),
        trick: trickSeats(d.trick, seat),
        tricks: turnSeats(d.tricks, seat),
        lastTrick: d.lastTrick ? trickSeats(d.lastTrick, seat) : null,
      },
      score: turnTeams(g.score, seat) as unknown as readonly [number, number],
      result: g.result ? { ...g.result, team: (g.result.team + seat) % 2 } : null,
    };
  },
  over,
  pause: (g) => (g.deal.phase === "play" || g.deal.phase === "done" ? (g.deal.trick.length === 0 && g.deal.lastTrick ? TRICK_PAUSE_MS : undefined) : undefined),
};
