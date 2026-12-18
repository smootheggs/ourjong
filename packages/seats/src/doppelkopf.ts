import { doppelkopf as dk } from "@ourjong/cardgames";
import type { SeatAdapter } from "./types.ts";
import { TRICK_PAUSE_MS, cardsById, ownHand, turnSeat, turnSeats } from "./types.ts";

/**
 * Doppelkopf for four seats, as its table keeps it. Actions: "play <id>", "next" (the next deal).
 * Who is Re stays secret until the ♣ queens fall: a view names only what that seat can know
 * (itself, and queens played), with -1 for a Re player it can't see yet.
 */
export interface DoppelGame {
  readonly deal: dk.DoppelDeal;
  readonly level: dk.DoppelLevel;
  readonly totals: readonly number[];
  readonly deals: number;
  readonly dealNo: number;
  readonly result: dk.DoppelResult | null;
}

export const DOPPEL_DEALS = [4, 8, 12] as const;

export function settleDoppel(g: DoppelGame): DoppelGame {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = dk.doppelResult(g.deal);
  return { ...g, result, totals: g.totals.map((t, i) => t + result.delta[i]!) };
}

const finished = (g: DoppelGame) => !!g.result && g.dealNo >= g.deals;
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
type Play = { readonly seat: number; readonly card: dk.DoppelDeal["trick"][number]["card"] };
const trickSeats = (trick: readonly Play[], viewer: number) => trick.map((p) => ({ ...p, seat: turnSeat(p.seat, viewer, 4) }));

/** The Re players as `seat` knows them (absolute seats; -1 for one not yet shown). */
function knownRe(d: dk.DoppelDeal, seat: number): number[] {
  if (d.phase === "done") return [...d.re];
  const shown = [...new Set(d.revealed)];
  if (d.re.includes(seat)) return d.re.length === 1 ? [seat] : [seat, shown.find((s) => s !== seat) ?? -1];
  // Kontra: a solo shows once one player has laid both queens.
  if (d.revealed.length === 2 && shown.length === 1) return shown;
  return [...shown, -1, -1].slice(0, 2);
}

export const doppelSeats: SeatAdapter<DoppelGame> = {
  kind: "doppelkopf",
  seats: { min: 4, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { deals?: unknown; level?: unknown }) : {};
    return { deals: DOPPEL_DEALS.includes(o.deals as 8) ? (o.deals as number) : 8, level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ deal: dk.dealDoppel(3, rng), level: level(o.level), totals: [0, 0, 0, 0], deals: o.deals ?? 8, dealNo: 1, result: null }),
  toAct: (g) => (finished(g) ? [] : g.deal.phase === "done" ? [0, 1, 2, 3] : [g.deal.turn]),
  act: (g, seat, action, rng) => {
    const d = g.deal;
    if (finished(g)) return null;
    if (action === "next") return d.phase === "done" ? { ...g, dealNo: g.dealNo + 1, result: null, deal: dk.dealDoppel((d.dealer + 1) % 4, rng) } : null;
    const [verb, arg, extra] = action.split(" ");
    if (verb !== "play" || extra !== undefined || d.phase !== "play" || d.turn !== seat) return null;
    const card = cardsById(dk.doppelPlayable(d), [arg ?? ""])?.[0];
    return card ? settleDoppel({ ...g, deal: dk.playDoppel(d, card) }) : null;
  },
  bot: (g, seat, lv, rng) => (finished(g) || g.deal.phase !== "play" || g.deal.turn !== seat ? null : `play ${dk.doppelBotPlay(g.deal, lv, rng).id}`),
  view: (g, seat) => {
    const d = g.deal;
    const t = (s: number) => turnSeat(s, seat, 4);
    return {
      ...g,
      deal: {
        ...d,
        dealer: t(d.dealer),
        hands: turnSeats(ownHand(d.hands, seat), seat),
        re: knownRe(d, seat).map(t),
        turn: t(d.turn),
        trick: trickSeats(d.trick, seat),
        won: turnSeats(d.won, seat).map((ts) => ts.map((trick) => trickSeats(trick, seat))),
        lastTrick: d.lastTrick ? trickSeats(d.lastTrick, seat) : null,
        revealed: d.revealed.map(t),
      },
      totals: turnSeats(g.totals, seat),
      result: g.result ? { ...g.result, delta: turnSeats(g.result.delta, seat) } : null,
    };
  },
  over: finished,
  pause: (g) => (g.deal.trick.length === 0 && g.deal.lastTrick ? TRICK_PAUSE_MS : undefined),
};
