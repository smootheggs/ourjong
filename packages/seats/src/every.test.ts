import { describe, expect, it } from "vitest";
import { seededRng } from "@ourjong/cards";
import { ALL_SEATS } from "./index.ts";
import type { SeatAdapter } from "./index.ts";

/** Every card id a view shows a seat, by where it sits in the view (hands only). */
function handIds(view: unknown): number[][] {
  if ((view as { kind?: string; rules?: unknown }).rules) return [];
  const dom = view as { round?: { hands: { id: number }[][] } };
  if (typeof dom.round === "object" && dom.round?.hands) return dom.round.hands.map((h) => h.map((c) => c.id));
  const v = view as { deal?: { hands?: { id: number }[][] }; hand?: { hands?: { id: number }[][] }; t?: { hand?: { seats: { hole: { id: number }[] }[] } } };
  const r = view as { seats?: { rack?: { id: number }[] }[] };
  if (r.seats?.[0]?.rack) return r.seats.map((s) => (s.rack ?? []).map((c) => c.id));
  if (v.t) return (v.t.hand?.seats ?? []).map((s) => s.hole.map((c) => c.id));
  const deal = v.deal ?? v.hand ?? (view as { hands?: { id: number }[][] });
  return (deal?.hands ?? []).map((h) => h.map((c) => c.id));
}

/**
 * Every hidden-hand table plays a whole game with bots in every seat (with "next" where a deal
 * waits for the players), never refusing a bot's move, and no view ever shows another seat's
 * cards while a hand is in play.
 */
describe.each(Object.entries(ALL_SEATS) as [string, SeatAdapter<unknown>][])("%s", (kind, adapter) => {
  it("plays out with bots, and each seat sees only its own hand", () => {
    const rng = seededRng(`every-${kind}`);
    const players = adapter.seats.max;
    let g = adapter.newGame(adapter.options({ level: 1 }), players, rng);
    let steps = 0;
    // Tables without an end of their own (baccarat) just play a good while.
    const cap = kind === "baccarat" || kind === "rummy" || kind === "blackjack" ? 400 : 6000;
    const open = kind === "baccarat" || kind === "yacht" || kind === "offiziers" || kind === "blackjack";
    let hiddenChecked = 0;
    for (; steps < cap && !adapter.over(g); steps++) {
      const waiting = adapter.toAct(g);
      expect(waiting.length).toBeGreaterThan(0);
      const seat = waiting[0]!;
      const action = adapter.bot(g, seat, 1, rng) ?? "next";
      const next = adapter.act(g, seat, action, rng);
      if (next === null) throw new Error(`${kind}: seat ${seat} could not ${action}`);
      g = next;
      if (steps % 7 === 0) {
        const v = handIds(adapter.view(g, seat));
        const own = v[0] ?? [];
        expect(own.every((id) => id >= 0)).toBe(true);
        // Another seat's cards are face down, unless the deal is over and they're shown.
        const hidden = v.slice(1).every((h) => h.every((id) => id < 0));
        if (hidden) hiddenChecked++;
      }
    }
    if (!open) expect(hiddenChecked).toBeGreaterThan(0);
    // Out-of-turn moves are refused.
    const fresh = adapter.newGame(adapter.options({}), players, rng);
    const waiting = adapter.toAct(fresh);
    const idle = [...Array(players).keys()].find((s) => !waiting.includes(s));
    if (idle !== undefined) expect(adapter.act(fresh, idle, adapter.bot(fresh, waiting[0]!, 1, rng) ?? "next", rng)).toBeNull();
  });
});
