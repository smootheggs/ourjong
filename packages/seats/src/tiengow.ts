import { tiengow as tg } from "@ourjong/dominoes";
import type { SeatAdapter } from "./types.ts";
import { cardsById, turnSeat, turnSeats } from "./types.ts";

/**
 * Tien Gow for four seats, as its table keeps it. Actions: "play <ids>" (face up), "down <ids>"
 * (a face-down discard), "next" (the next hand, banked by the last trick's winner).
 */
export interface TienGowGame {
  readonly hand: tg.TienGowHand;
  readonly level: tg.TienGowLevel;
  readonly hands: number;
  readonly handNo: number;
}

export const TIENGOW_HANDS = [4, 8, 16] as const;

/** A tile no one may see: the right shape, nothing on it. */
const blank = (seat: number, i: number): tg.Tile => ({ id: -1 - seat * 100 - i, a: 0, b: 0, suit: "civil", rank: 0, name: "" });
const hideTiles = (tiles: readonly tg.Tile[], seat: number) => tiles.map((_, i) => blank(seat, i));

const finished = (g: TienGowGame) => !!g.hand.over && g.handNo >= g.hands;
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);

export const tienGowSeats: SeatAdapter<TienGowGame> = {
  kind: "tiengow",
  seats: { min: 4, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { hands?: unknown; level?: unknown }) : {};
    return { hands: TIENGOW_HANDS.includes(o.hands as 8) ? (o.hands as number) : 8, level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ hand: tg.dealTienGow(0, [0, 0, 0, 0], rng), level: level(o.level), hands: o.hands ?? 8, handNo: 1 }),
  toAct: (g) => (finished(g) ? [] : g.hand.over ? [0, 1, 2, 3] : [g.hand.turn]),
  act: (g, seat, action, rng) => {
    const h = g.hand;
    if (finished(g)) return null;
    if (action === "next") return h.over ? { ...g, handNo: g.handNo + 1, hand: tg.dealTienGow(h.over.winner, h.scores, rng) } : null;
    if (h.over || h.turn !== seat) return null;
    const [verb, ...ids] = action.split(" ");
    if ((verb !== "play" && verb !== "down") || !ids.length) return null;
    const tiles = cardsById(h.hands[seat]!, ids);
    if (!tiles) return null;
    const play = { tiles, down: verb === "down" };
    return tg.legalPlay(h, play) === null ? { ...g, hand: tg.playTienGow(h, play) } : null;
  },
  bot: (g, seat, lv, rng) => {
    const h = g.hand;
    if (finished(g) || h.over || h.turn !== seat) return null;
    const p = tg.tienGowBot(h, lv, rng);
    return `${p.down ? "down" : "play"} ${p.tiles.map((t) => t.id).join(" ")}`;
  },
  view: (g, seat) => {
    const h = g.hand;
    const t = (s: number) => turnSeat(s, seat, 4);
    const plays = (trick: readonly tg.TrickPlay[]) => trick.map((p) => ({ ...p, seat: t(p.seat), tiles: p.down && p.seat !== seat ? hideTiles(p.tiles, 50 + p.seat) : p.tiles }));
    return {
      ...g,
      hand: {
        ...h,
        hands: turnSeats(
          h.hands.map((tiles, i) => (i === seat ? [...tiles] : hideTiles(tiles, i))),
          seat,
        ),
        banker: t(h.banker),
        turn: t(h.turn),
        trick: plays(h.trick),
        taken: turnSeats(h.taken, seat),
        scores: turnSeats(h.scores, seat),
        lastTrick: h.lastTrick ? { plays: plays(h.lastTrick.plays), winner: t(h.lastTrick.winner) } : null,
        over: h.over ? { winner: t(h.over.winner), delta: turnSeats(h.over.delta, seat) } : null,
      },
    };
  },
  over: finished,
  pause: (g) => (g.hand.trick.length === 0 && g.hand.lastTrick ? 1500 : undefined),
};
