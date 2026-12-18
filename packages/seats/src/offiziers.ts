import { offiziers as of, skat as sk } from "@ourjong/cardgames";
import type { Suit, SuitCard } from "@ourjong/cards";
import type { SeatAdapter } from "./types.ts";
import { TRICK_PAUSE_MS, turnSeat, turnSeats } from "./types.ts";

/**
 * Offiziersskat for two: eight piles each, a card face down under each face-up one. Nobody sees
 * a face-down card (not even its owner) until it turns up. Actions: "declare suit <suit>|grand",
 * "kontra yes|no", "play <pile>", "next".
 */
export interface OffiziersGame {
  readonly deal: of.OffiziersDeal;
  readonly level: of.OffiziersLevel;
  readonly totals: readonly [number, number];
  readonly deals: number;
  readonly dealNo: number;
  readonly result: of.OffiziersResult | null;
}

export const OFFIZIERS_DEALS = [4, 8, 16] as const;
const SUITS: readonly Suit[] = ["diamonds", "hearts", "spades", "clubs"];

export function settleOffiziers(g: OffiziersGame): OffiziersGame {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = of.offiziersResult(g.deal);
  const totals: [number, number] = [g.totals[0], g.totals[1]];
  totals[result.winner as 0 | 1] += result.value;
  return { ...g, result, totals };
}

const finished = (g: OffiziersGame) => !!g.result && g.dealNo >= g.deals;
const actor = (d: of.OffiziersDeal) => (d.phase === "declare" ? of.forehandOf(d.dealer) : d.phase === "kontra" ? d.dealer : d.turn);
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
const facedown = (seat: number, i: number): SuitCard => ({ id: -1 - seat * 100 - i, suit: "spades", rank: 1 });

export const offiziersSeats: SeatAdapter<OffiziersGame> = {
  kind: "offiziers",
  seats: { min: 2, max: 2 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { deals?: unknown; level?: unknown }) : {};
    return { deals: OFFIZIERS_DEALS.includes(o.deals as 8) ? (o.deals as number) : 8, level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ deal: of.dealOffiziers(1, rng), level: level(o.level), totals: [0, 0], deals: o.deals ?? 8, dealNo: 1, result: null }),
  toAct: (g) => (finished(g) ? [] : g.deal.phase === "done" ? [0, 1] : [actor(g.deal)]),
  act: (g, seat, action, rng) => {
    const d = g.deal;
    if (finished(g)) return null;
    if (action === "next") return d.phase === "done" ? { ...g, dealNo: g.dealNo + 1, result: null, deal: of.dealOffiziers(1 - d.dealer, rng) } : null;
    if (d.phase === "done" || actor(d) !== seat) return null;
    const [verb, a, b] = action.split(" ");
    const up = (deal: of.OffiziersDeal) => settleOffiziers({ ...g, deal });
    if (verb === "declare" && d.phase === "declare") {
      if (a === "grand" && !b) return up(of.declareOffiziers(d, { kind: "grand" }));
      if (a === "suit" && SUITS.includes(b as Suit)) return up(of.declareOffiziers(d, { kind: "suit", suit: b as Suit }));
      return null;
    }
    if (verb === "kontra" && d.phase === "kontra" && (a === "yes" || a === "no") && !b) return up(of.answerKontra(d, a === "yes"));
    if (verb === "play" && d.phase === "play" && /^[0-7]$/.test(a ?? "") && !b && of.playablePiles(d).includes(Number(a))) return up(of.playOffiziers(d, Number(a)));
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const d = g.deal;
    if (finished(g) || d.phase === "done" || actor(d) !== seat) return null;
    if (d.phase === "declare") {
      const game = of.offiziersBotDeclare(d);
      return game.kind === "suit" ? `declare suit ${game.suit}` : "declare grand";
    }
    if (d.phase === "kontra") return `kontra ${of.offiziersBotKontra(d, lv) ? "yes" : "no"}`;
    return `play ${of.offiziersBotPlay(d, lv, rng)}`;
  },
  view: (g, seat) => {
    const d = g.deal;
    const t = (s: number) => turnSeat(s, seat, 2);
    const trick = <T extends { seat: number }>(x: readonly T[]) => x.map((p) => ({ ...p, seat: t(p.seat) }));
    const r = g.result;
    return {
      ...g,
      deal: {
        ...d,
        dealer: t(d.dealer),
        piles: turnSeats(
          d.piles.map((rows, s) => rows.map((p, i) => ({ ...p, down: p.down ? facedown(s, i) : null }))),
          seat,
        ),
        turn: t(d.turn),
        trick: trick(d.trick),
        won: turnSeats(d.won, seat),
        tricks: turnSeats(d.tricks, seat),
        lastTrick: d.lastTrick ? trick(d.lastTrick) : null,
      },
      totals: turnSeats(g.totals, seat) as unknown as readonly [number, number],
      result: r ? { ...r, declarer: t(r.declarer), winner: t(r.winner) } : null,
    };
  },
  over: finished,
  pause: (g) => (g.deal.trick.length === 0 && g.deal.lastTrick ? TRICK_PAUSE_MS : undefined),
};

// The skat import keeps the card-points helpers one place for both Skat tables.
export const offiziersCardPoints = (cards: readonly SuitCard[]) => cards.reduce((n, c) => n + sk.cardPoints(c), 0);
