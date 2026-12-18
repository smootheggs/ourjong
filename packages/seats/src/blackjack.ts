import { blackjack as bj } from "@ourjong/cardgames";
import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, SuitCard } from "@ourjong/cards";
import type { SeatAdapter } from "./types.ts";
import { hide, turnSeat, turnSeats } from "./types.ts";

/**
 * Blackjack for one to five seats at one dealer and one shoe. Everyone bets ("deal <chips>", or
 * "sit" to sit a round out); when every seat has, the cards come out, and the seats play their
 * hands in turn ("hit", "stand", "double", "split"); then the dealer draws and each is paid.
 * No insurance across devices. A view carries the viewing seat's table in the solo table's
 * shape (bankroll, hands, outcomes…) with `seats` for everyone, the viewer first, and `turn`
 * (0: the viewer's own turn to play).
 */
export interface BjSeat {
  readonly bankroll: number;
  readonly ready: boolean;
  readonly hands: readonly bj.BjHand[];
  readonly active: number;
  readonly outcomes: readonly bj.BjOutcome[];
  readonly net: number;
  readonly lastBet: number;
}

export interface BlackjackGame extends bj.BjTable {
  readonly seats: readonly BjSeat[];
  /** The seat playing its hands, or -1. */
  readonly turn: number;
}

export const BJ_BANKROLL = 1000;

function freshShoe(rules: bj.BjRules, rng: Rng): SuitCard[] {
  const cards = Array.from({ length: rules.decks }, (_, d) => (makeDeck() as SuitCard[]).map((c) => ({ ...c, id: c.id + d * 52 }))).flat();
  return shuffle(cards, rng) as SuitCard[];
}

/** The seat's own table, in the solo table's shape (for the rules' helpers and the bots). */
function tableOf(g: BlackjackGame, s: BjSeat, phase: bj.BjPhase): bj.BjTable {
  return {
    rules: g.rules,
    shoe: g.shoe,
    cut: g.cut,
    bankroll: s.bankroll,
    phase,
    hands: s.hands,
    active: s.active,
    dealer: g.dealer,
    holeShown: g.holeShown,
    insurance: 0,
    outcomes: s.outcomes,
    net: s.net,
    lastBet: s.lastBet,
  };
}
const mirror = (_g: BlackjackGame, s: BjSeat) => ({ bankroll: s.bankroll, hands: s.hands, active: s.active, outcomes: s.outcomes, net: s.net, lastBet: s.lastBet, insurance: 0 });
const broke = (s: BjSeat) => s.bankroll <= 0;
const unfinished = (s: BjSeat) => s.hands.some((h) => !h.done);

function take(shoe: SuitCard[], g: BlackjackGame, rng: Rng): { card: SuitCard; shoe: SuitCard[] } {
  const s = shoe.length ? shoe.slice() : freshShoe(g.rules, rng);
  return { card: s.pop()!, shoe: s };
}

/** Everyone has bet: two cards each, the dealer's second face down. */
function dealRound(g: BlackjackGame, bets: readonly number[], rng: Rng): BlackjackGame {
  let shoe = g.shoe.length <= g.cut ? freshShoe(g.rules, rng) : g.shoe.slice();
  const draw = () => {
    const r = take(shoe, g, rng);
    shoe = r.shoe;
    return r.card;
  };
  const firsts = bets.map((b) => (b ? draw() : null));
  const d1 = draw();
  const seconds = bets.map((b) => (b ? draw() : null));
  const d2 = draw();
  const dealer = [d1, d2];
  const dealerBj = bj.isBlackjack(dealer);
  const seats = g.seats.map((s, i): BjSeat => {
    const b = bets[i]!;
    if (!b) return { ...s, ready: false, hands: [], active: 0, outcomes: [], net: 0 };
    const cards = [firsts[i]!, seconds[i]!];
    const hand: bj.BjHand = { cards, bet: b, doubled: false, splitAces: false, fromSplit: false, done: dealerBj || bj.isBlackjack(cards) };
    return { ...s, ready: false, bankroll: s.bankroll - b, hands: [hand], active: 0, outcomes: [], net: 0, lastBet: b };
  });
  return nextTurn({ ...g, shoe, dealer, holeShown: false, phase: "play", seats, turn: -1 }, rng);
}

/** On to the next seat with a hand to play, or the dealer. */
function nextTurn(g: BlackjackGame, rng: Rng): BlackjackGame {
  const turn = g.seats.findIndex(unfinished);
  if (turn >= 0) return { ...g, turn, seats: g.seats.map((s, i) => (i === turn ? { ...s, active: s.hands.findIndex((h) => !h.done) } : s)) };
  return dealerPlays({ ...g, turn: -1 }, rng);
}

function dealerPlays(g: BlackjackGame, rng: Rng): BlackjackGame {
  let shoe = g.shoe.slice();
  const dealer = g.dealer.slice();
  const live = g.seats.some((s) => s.hands.some((h) => bj.handValue(h.cards).total <= 21 && !(bj.isBlackjack(h.cards) && !h.fromSplit && s.hands.length === 1)));
  for (;;) {
    if (!live || bj.isBlackjack(dealer)) break;
    const v = bj.handValue(dealer);
    if (v.total > 17 || (v.total === 17 && !(v.soft && g.rules.hitSoft17))) break;
    const r = take(shoe, g, rng);
    shoe = r.shoe;
    dealer.push(r.card);
  }
  const total = bj.handValue(dealer).total;
  const dealerBj = bj.isBlackjack(dealer);
  const seats = g.seats.map((s): BjSeat => {
    if (!s.hands.length) return s;
    let back = 0;
    const outcomes = s.hands.map((h): bj.BjOutcome => {
      const v = bj.handValue(h.cards).total;
      const natural = bj.isBlackjack(h.cards) && !h.fromSplit && s.hands.length === 1;
      if (v > 21) return "bust";
      if (natural && !dealerBj) {
        back += h.bet + Math.floor((h.bet * 3) / 2);
        return "blackjack";
      }
      if (dealerBj) {
        if (natural) {
          back += h.bet;
          return "push";
        }
        return "lose";
      }
      if (total > 21 || v > total) {
        back += h.bet * 2;
        return "win";
      }
      if (v === total) {
        back += h.bet;
        return "push";
      }
      return "lose";
    });
    const staked = s.hands.reduce((n, h) => n + h.bet, 0);
    return { ...s, bankroll: s.bankroll + back, outcomes, net: back - staked, hands: s.hands.map((h) => ({ ...h, done: true })) };
  });
  return { ...g, shoe, dealer, holeShown: true, phase: "settled", seats };
}

/** One move on the seat's hand in play, through the solo table's own rules. */
function move(g: BlackjackGame, seat: number, verb: string, rng: Rng): BlackjackGame | null {
  const s = g.seats[seat]!;
  const t = tableOf(g, s, "play");
  if (verb === "double" && !bj.canDouble(t)) return null;
  if (verb === "split" && !bj.canSplit(t)) return null;
  // The solo table's moves let its dealer play once its last hand is done: a hand that would end
  // the seat is played here with a spare hand behind it, so the dealer waits for everyone.
  const spare: bj.BjHand = { cards: [], bet: 0, doubled: false, splitAces: false, fromSplit: false, done: false };
  const solo: bj.BjTable = { ...t, hands: [...t.hands, spare] };
  const after = verb === "hit" ? bj.hit(solo, rng) : verb === "stand" ? bj.stand(solo, rng) : verb === "double" ? bj.double(solo, rng) : verb === "split" ? bj.split(solo, rng) : null;
  if (!after) return null;
  const hands = after.hands.slice(0, -1);
  const done = after.active >= hands.length;
  const seats = g.seats.map((x, i) => (i === seat ? { ...x, bankroll: after.bankroll, hands, active: done ? 0 : after.active } : x));
  const next = { ...g, shoe: after.shoe, seats };
  return done || !seats[seat]!.hands.some((h) => !h.done) ? nextTurn(next, rng) : next;
}

const betting = (g: BlackjackGame) => g.phase === "bet" || g.phase === "settled";

export const blackjackSeats: SeatAdapter<BlackjackGame> = {
  kind: "blackjack",
  seats: { min: 1, max: 5 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { decks?: unknown; h17?: unknown }) : {};
    return { decks: o.decks === 1 || o.decks === 2 || o.decks === 8 ? o.decks : 6, h17: o.h17 === 1 ? 1 : 0 };
  },
  newGame: (o, players, rng) => {
    const rules = { decks: o.decks ?? 6, hitSoft17: o.h17 === 1 };
    const shoe = freshShoe(rules, rng);
    const seats = Array.from({ length: players }, (): BjSeat => ({ bankroll: BJ_BANKROLL, ready: false, hands: [], active: 0, outcomes: [], net: 0, lastBet: 0 }));
    const g: BlackjackGame = {
      rules,
      shoe,
      cut: Math.floor(shoe.length * 0.25),
      bankroll: BJ_BANKROLL,
      phase: "bet",
      hands: [],
      active: 0,
      dealer: [],
      holeShown: false,
      insurance: 0,
      outcomes: [],
      net: 0,
      lastBet: 0,
      seats,
      turn: -1,
    };
    return g;
  },
  toAct: (g) => (betting(g) ? g.seats.flatMap((s, i) => (s.ready || broke(s) ? [] : [i])) : g.turn >= 0 ? [g.turn] : []),
  act: (g, seat, action, rng) => {
    const s = g.seats[seat];
    if (!s) return null;
    const [verb, arg, extra] = action.split(" ");
    if (extra !== undefined) return null;
    if (betting(g)) {
      if (s.ready || broke(s)) return null;
      let bet = 0;
      if (verb === "deal" && /^\d{1,7}$/.test(arg ?? "") && Number(arg) > 0 && Number(arg) <= s.bankroll) bet = Number(arg);
      else if (!(verb === "sit" && !arg)) return null;
      const pending = g.seats.map((x, i) => (i === seat ? { ...x, ready: true, lastBet: bet || x.lastBet } : x));
      const bets = (g as BlackjackGame & { bets?: readonly number[] }).bets ?? g.seats.map(() => 0);
      const nextBets = bets.map((b, i) => (i === seat ? bet : b));
      const all = { ...g, seats: pending, bets: nextBets } as BlackjackGame;
      if (!pending.every((x) => x.ready || broke(x))) return all;
      if (!nextBets.some((b) => b > 0)) return { ...g, seats: g.seats.map((x) => ({ ...x, ready: false })), bets: g.seats.map(() => 0) } as BlackjackGame;
      const dealt = dealRound(all, nextBets, rng);
      return { ...dealt, bets: g.seats.map(() => 0) } as BlackjackGame;
    }
    if (g.phase !== "play" || g.turn !== seat || arg) return null;
    return ["hit", "stand", "double", "split"].includes(verb!) ? move(g, seat, verb!, rng) : null;
  },
  bot: (g, seat) => {
    const s = g.seats[seat];
    if (!s) return null;
    if (betting(g)) return s.ready || broke(s) ? null : s.bankroll >= 10 ? "deal 10" : "sit";
    if (g.phase !== "play" || g.turn !== seat) return null;
    return bj.basicStrategy(tableOf(g, s, "play")) ?? "stand";
  },
  view: (g, seat) => {
    const n = g.seats.length;
    const seats = turnSeats(g.seats, seat);
    const me = seats[0]!;
    // The table as this seat sees it, in the solo table's shape: it plays only when `turn` is 0.
    return {
      ...g,
      ...mirror(g, me),
      shoe: hide(g.shoe, 9),
      dealer: g.holeShown || g.dealer.length < 2 ? g.dealer : [g.dealer[0]!, ...hide(g.dealer.slice(1), 8)],
      seats,
      turn: g.turn < 0 ? -1 : turnSeat(g.turn, seat, n),
    };
  },
  over: (g) => g.seats.every(broke) && betting(g),
  pause: (g) => (g.phase === "settled" ? 1500 : undefined),
};
