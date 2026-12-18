import { describe, expect, it } from "vitest";
import { seededRng } from "@ourjong/cards";
import { big2Seats, turnSeat, turnSeats } from "./index.ts";

describe("views", () => {
  it("turn seats so the viewer is 0", () => {
    expect([0, 1, 2, 3].map((s) => turnSeat(s, 2, 4))).toEqual([2, 3, 0, 1]);
    expect(turnSeats(["a", "b", "c", "d"], 1)).toEqual(["b", "c", "d", "a"]);
  });
});

describe("big 2", () => {
  it("each seat sees its own hand at 0 and the others face down", () => {
    const g = big2Seats.newGame(big2Seats.options({ deals: 4 }), 4, seededRng("b2"));
    const v = big2Seats.view(g, 2);
    expect(v.deal.hands[0]).toEqual(g.deal.hands[2]);
    expect(v.deal.hands[1]!.every((c) => c.id < 0)).toBe(true);
    expect(v.deal.turn).toBe(turnSeat(g.deal.turn, 2, 4));
  });

  it("plays out a deal with bots, refusing moves out of turn and cards not held", () => {
    const rng = seededRng("deal");
    let g = big2Seats.newGame({ deals: 4, level: 1 }, 4, rng);
    const other = (g.deal.turn + 1) % 4;
    expect(big2Seats.act(g, other, "pass", rng)).toBeNull();
    expect(big2Seats.act(g, g.deal.turn, `play ${g.deal.hands[other]![0]!.id}`, rng)).toBeNull();
    for (let i = 0; i < 400 && g.deal.winner === null; i++) {
      const seat = big2Seats.toAct(g)[0]!;
      g = big2Seats.act(g, seat, big2Seats.bot(g, seat, 1, rng)!, rng)!;
    }
    expect(g.deal.winner).not.toBeNull();
    expect(g.lastScores).not.toBeNull();
    expect(big2Seats.toAct(g)).toEqual([0, 1, 2, 3]);
    const next = big2Seats.act(g, 3, "next", rng)!;
    expect(next.dealNo).toBe(2);
    expect(next.totals).toEqual(g.totals);
  });
});
