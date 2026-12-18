import { poker as pk } from "@ourjong/cardgames";
import type { SeatAdapter } from "./types.ts";
import { hide, turnSeat, turnSeats } from "./types.ts";

/**
 * Texas hold'em, no limit, for two to six seats: a sit-and-go as its table plays it (1,000 chips
 * each, blinds 10/20 doubling every ten hands). Actions: "fold", "check", "call", "raise <to>",
 * "next" (the next hand, after a showdown).
 */
export interface PokerGame {
  readonly t: pk.Tournament;
  readonly level: pk.PokerLevel;
}

export const POKER_STACK = 1000;
export const POKER_START_BB = 20;

const over = (g: PokerGame) => pk.tournamentWinner(g.t) !== null;
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
export const pokerAction = (a: pk.PokerAction) => (a.kind === "raise" ? `raise ${a.to}` : a.kind);

export const pokerSeats: SeatAdapter<PokerGame> = {
  kind: "poker",
  seats: { min: 2, max: 6 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { level?: unknown }) : {};
    return { level: level(o.level) };
  },
  newGame: (o, players, rng) => ({ t: pk.nextHand(pk.newTournament(players, POKER_STACK, POKER_START_BB, rng), POKER_START_BB, rng), level: level(o.level) }),
  toAct: (g) => {
    const h = g.t.hand;
    if (over(g) || !h) return [];
    return h.street === "showdown" ? h.seats.map((_, i) => i) : [h.turn];
  },
  act: (g, seat, action, rng) => {
    const h = g.t.hand;
    if (over(g) || !h) return null;
    if (action === "next") return h.street === "showdown" ? { ...g, t: pk.nextHand(g.t, POKER_START_BB, rng) } : null;
    if (h.street === "showdown" || h.turn !== seat) return null;
    const o = pk.options(h);
    const [verb, arg, extra] = action.split(" ");
    if (extra !== undefined) return null;
    let a: pk.PokerAction | null = null;
    if (verb === "fold" && !arg) a = { kind: "fold" };
    else if (verb === "check" && !arg && o.canCheck) a = { kind: "check" };
    else if (verb === "call" && !arg && !o.canCheck) a = { kind: "call" };
    else if (verb === "raise" && o.canRaise && /^\d{1,7}$/.test(arg ?? "") && Number(arg) >= o.minTo && Number(arg) <= o.maxTo) a = { kind: "raise", to: Number(arg) };
    return a ? { ...g, t: { ...g.t, hand: pk.act(h, a) } } : null;
  },
  bot: (g, seat, lv, rng) => {
    const h = g.t.hand;
    if (over(g) || !h || h.street === "showdown" || h.turn !== seat) return null;
    return pokerAction(pk.pokerBot(h, lv, rng));
  },
  view: (g, seat) => {
    const t = g.t;
    const h = t.hand;
    const n = t.stacks.length;
    const r = (s: number) => turnSeat(s, seat, n);
    const shown = !!h && h.street === "showdown" && h.seats.filter((s) => !s.folded && !s.out).length > 1;
    return {
      ...g,
      t: {
        ...t,
        stacks: turnSeats(t.stacks, seat),
        button: r(t.button),
        hand: h
          ? {
              ...h,
              seats: turnSeats(
                h.seats.map((s, i) => (i === seat || (shown && !s.folded && !s.out) ? s : { ...s, hole: hide(s.hole, i) })),
                seat,
              ),
              button: r(h.button),
              deck: hide(h.deck, 9),
              turn: r(h.turn),
              awards: h.awards ? h.awards.map((a) => ({ ...a, seat: r(a.seat) })) : null,
              log: h.log.map((l) => ({ ...l, seat: r(l.seat) })),
            }
          : null,
      },
    };
  },
  over,
  pause: (g) => (g.t.hand?.street === "showdown" ? 1500 : undefined),
};
