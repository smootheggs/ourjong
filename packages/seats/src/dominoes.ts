import { fives as f, train as t } from "@ourjong/dominoes";
import type { Domino } from "@ourjong/dominoes";
import type { SeatAdapter } from "./types.ts";
import { turnSeat, turnSeats } from "./types.ts";

/**
 * The Dominoes table across devices: Mexican Train and All Fives, as their tables keep them
 * (the same game shapes as apps/client/src/dominoes). A view hides the other hands and the
 * boneyard; `names` are filled in by each device from the room.
 */
const blank = (seat: number, i: number): Domino => ({ id: -1 - seat * 200 - i, a: 0, b: 0 });
const hideTiles = (tiles: readonly Domino[], seat: number) => tiles.map((_, i) => blank(seat, i));
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => `Player ${i + 1}`);

/* ---------- Mexican Train ---------- */

export interface TrainGame {
  readonly names: readonly string[];
  readonly level: t.TrainLevel;
  readonly engines: readonly number[];
  readonly index: number;
  readonly round: t.TrainRound;
  readonly totals: readonly number[];
  readonly history: readonly (readonly number[])[];
}

export const TRAIN_ROUNDS = [3, 7, 13] as const;
const trainFinished = (g: TrainGame) => g.history.length === g.engines.length;

function settleTrain(g: TrainGame): TrainGame {
  if (!g.round.over || g.history.length > g.index) return g;
  const scores = g.round.hands.map(t.handScore);
  return { ...g, history: [...g.history, scores], totals: g.totals.map((x, i) => x + scores[i]!) };
}

/**
 * Actions: "play <tile id> <train>" (the train as the player sees the table: their own first,
 * the Mexican train last), "draw", "pass", "next" (the next round).
 */
export const trainSeats: SeatAdapter<TrainGame> = {
  kind: "train",
  seats: { min: 2, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { rounds?: unknown; level?: unknown }) : {};
    return { rounds: TRAIN_ROUNDS.includes(o.rounds as 13) ? (o.rounds as number) : 13, level: level(o.level) };
  },
  newGame: (o, players, rng) => {
    const engines = Array.from({ length: o.rounds ?? 13 }, (_, i) => t.ENGINE_TOP - i);
    return { names: seatsOf(players), level: level(o.level), engines, index: 0, round: t.dealTrain(players, engines[0]!, 0, rng), totals: Array(players).fill(0), history: [] };
  },
  toAct: (g) => (trainFinished(g) ? [] : g.round.over ? g.names.map((_, i) => i) : [g.round.turn]),
  act: (g, seat, action, rng) => {
    const r = g.round;
    const n = g.names.length;
    if (trainFinished(g)) return null;
    if (action === "next")
      return r.over && g.history.length > g.index && g.index + 1 < g.engines.length ? { ...g, index: g.index + 1, round: t.dealTrain(n, g.engines[g.index + 1]!, g.index + 1, rng) } : null;
    if (r.over || r.turn !== seat) return null;
    const [verb, tile, train, extra] = action.split(" ");
    if (extra !== undefined) return null;
    if (verb === "draw" && !tile) return t.canDraw(r) ? settleTrain({ ...g, round: t.drawTrain(r) }) : null;
    if (verb === "pass" && !tile) return t.canPass(r) ? settleTrain({ ...g, round: t.passTrain(r) }) : null;
    if (verb === "play" && /^\d{1,3}$/.test(tile ?? "") && /^\d{1,2}$/.test(train ?? "")) {
      const shown = Number(train);
      const real = shown < n ? (shown + seat) % n : shown;
      const m = t.trainMoves(r).find((x) => x.tile.id === Number(tile) && x.train === real);
      return m ? settleTrain({ ...g, round: t.playTrain(r, m) }) : null;
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const r = g.round;
    if (trainFinished(g) || r.over || r.turn !== seat) return null;
    const m = t.trainBot(r, lv, rng);
    const n = g.names.length;
    if (m) return `play ${m.tile.id} ${m.train < n ? turnSeat(m.train, seat, n) : m.train}`;
    return t.canDraw(r) ? "draw" : "pass";
  },
  view: (g, seat) => {
    const r = g.round;
    const n = g.names.length;
    const s = (x: number) => turnSeat(x, seat, n);
    const tr = (i: number) => (i < n ? s(i) : i);
    const own = r.trains.slice(0, n);
    return {
      ...g,
      round: {
        ...r,
        hands: turnSeats(
          r.hands.map((h, i) => (i === seat || r.over ? [...h] : hideTiles(h, i))),
          seat,
        ),
        boneyard: hideTiles(r.boneyard, 99),
        trains: [...turnSeats(own, seat).map((x) => ({ ...x, owner: x.owner < 0 ? x.owner : s(x.owner) })), ...r.trains.slice(n)],
        turn: s(r.turn),
        open: r.open === null ? null : tr(r.open),
        over: r.over ? { out: r.over.out === null ? null : s(r.over.out) } : null,
        last: r.last ? { ...r.last, seat: s(r.last.seat), ...(r.last.train !== undefined ? { train: tr(r.last.train) } : {}) } : null,
      },
      totals: turnSeats(g.totals, seat),
      history: g.history.map((row) => turnSeats(row, seat)),
    };
  },
  over: trainFinished,
};

/* ---------- All Fives ---------- */

export interface FivesGame {
  readonly names: readonly string[];
  readonly level: f.FivesLevel;
  readonly target: number;
  readonly hand: f.FivesHand;
  readonly handNo: number;
}

export const FIVES_TARGETS = [100, 150, 250] as const;
const fivesWinner = (g: FivesGame) => Math.max(...g.hand.scores) >= g.target;
const ARMS: readonly string[] = f.ARMS;

/** Actions: "play <tile id> <arm|first>", "draw", "pass", "next" (the next hand). */
export const fivesSeats: SeatAdapter<FivesGame> = {
  kind: "fives",
  seats: { min: 2, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { target?: unknown; level?: unknown }) : {};
    return { target: FIVES_TARGETS.includes(o.target as 150) ? (o.target as number) : 150, level: level(o.level) };
  },
  newGame: (o, players, rng) => ({ names: seatsOf(players), level: level(o.level), target: o.target ?? 150, hand: f.dealFives(players, Array(players).fill(0), null, rng), handNo: 1 }),
  toAct: (g) => (fivesWinner(g) ? [] : g.hand.over ? g.names.map((_, i) => i) : [g.hand.turn]),
  act: (g, seat, action, rng) => {
    const h = g.hand;
    if (fivesWinner(g)) return null;
    if (action === "next") return h.over ? { ...g, handNo: g.handNo + 1, hand: f.dealFives(g.names.length, h.scores, h.over.winner, rng) } : null;
    if (h.over || h.turn !== seat) return null;
    const [verb, tile, arm, extra] = action.split(" ");
    if (extra !== undefined) return null;
    if (verb === "draw" && !tile) return h.boneyard.length ? { ...g, hand: f.drawFives(h) } : null;
    if (verb === "pass" && !tile) return !h.boneyard.length && !f.fivesMoves(h).length ? { ...g, hand: f.passFives(h) } : null;
    if (verb === "play" && /^\d{1,3}$/.test(tile ?? "") && (arm === "first" || ARMS.includes(arm ?? ""))) {
      const m = f.fivesMoves(h).find((x) => x.tile.id === Number(tile) && (x.arm ?? "first") === arm);
      return m ? { ...g, hand: f.playFives(h, m) } : null;
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const h = g.hand;
    if (fivesWinner(g) || h.over || h.turn !== seat) return null;
    const m = f.fivesBot(h, lv, rng);
    if (m) return `play ${m.tile.id} ${m.arm ?? "first"}`;
    return h.boneyard.length ? "draw" : "pass";
  },
  view: (g, seat) => {
    const h = g.hand;
    const n = g.names.length;
    const s = (x: number) => turnSeat(x, seat, n);
    return {
      ...g,
      hand: {
        ...h,
        hands: turnSeats(
          h.hands.map((tiles, i) => (i === seat || h.over ? [...tiles] : hideTiles(tiles, i))),
          seat,
        ),
        boneyard: hideTiles(h.boneyard, 99),
        turn: s(h.turn),
        scores: turnSeats(h.scores, seat),
        over: h.over ? { ...h.over, winner: s(h.over.winner) } : null,
        last: h.last ? { ...h.last, seat: s(h.last.seat) } : null,
      },
    };
  },
  over: fivesWinner,
};
