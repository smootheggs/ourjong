import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, SuitCard } from "@ourjong/cards";

/**
 * Texas hold'em, no limit, as a sit-and-go: two to six players with equal stacks, the button
 * moving round, blinds rising every ten hands, until one player has every chip.
 *
 * Each hand: two cards each, a round of betting, the flop (three cards), the turn, the river, a
 * round of betting after each, then the showdown — best five of seven. All-in players get side
 * pots; ties split (an odd chip goes to the first winner left of the button).
 */
export const pokerRank = (c: SuitCard) => (c.rank === 1 ? 14 : c.rank);

export const HAND_NAMES = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"] as const;

/** A five-card hand's strength: category first, then the ranks that break ties. */
export function score5(cards: readonly SuitCard[]): number {
  const ranks = cards.map(pokerRank).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0]!.suit);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let straightHigh = 0;
  if (counts.size === 5) {
    if (ranks[0]! - ranks[4]! === 4) straightHigh = ranks[0]!;
    else if (ranks[0] === 14 && ranks[1] === 5) straightHigh = 5; // the wheel, A-2-3-4-5
  }
  const pack = (cat: number, tie: readonly number[]) => tie.reduce((n, r) => n * 16 + r, cat) * 16 ** (5 - tie.length);
  if (straightHigh && flush) return pack(8, [straightHigh]);
  if (groups[0]![1] === 4) return pack(7, [groups[0]![0], groups[1]![0]]);
  if (groups[0]![1] === 3 && groups[1]![1] === 2) return pack(6, [groups[0]![0], groups[1]![0]]);
  if (flush) return pack(5, ranks);
  if (straightHigh) return pack(4, [straightHigh]);
  if (groups[0]![1] === 3)
    return pack(
      3,
      groups.map((g) => g[0]),
    );
  if (groups[0]![1] === 2 && groups[1]![1] === 2)
    return pack(
      2,
      groups.map((g) => g[0]),
    );
  if (groups[0]![1] === 2)
    return pack(
      1,
      groups.map((g) => g[0]),
    );
  return pack(0, ranks);
}

export const categoryOf = (score: number) => Math.floor(score / 16 ** 5);

/** The best five of up to seven cards: its score and the cards. */
export function bestHand(cards: readonly SuitCard[]): { score: number; cards: SuitCard[] } {
  const n = cards.length;
  if (n <= 5) return { score: score5(cards), cards: cards.slice() };
  let best = { score: -1, cards: [] as SuitCard[] };
  // Leave out n − 5 cards: one (six cards) or two (seven).
  const skip = (drop: readonly number[]) => {
    const five = cards.filter((_, i) => !drop.includes(i));
    const s = score5(five);
    if (s > best.score) best = { score: s, cards: five };
  };
  for (let a = 0; a < n; a++) {
    if (n === 6) skip([a]);
    else for (let b = a + 1; b < n; b++) skip([a, b]);
  }
  return best;
}

export const handName = (score: number) => {
  const cat = categoryOf(score);
  if (cat === 8 && Math.floor(score / 16 ** 4) % 16 === 14) return "Royal flush";
  return HAND_NAMES[cat]!;
};

export type Street = "preflop" | "flop" | "turn" | "river" | "showdown";

export interface Seat {
  readonly chips: number;
  readonly hole: readonly SuitCard[];
  readonly folded: boolean;
  /** Out of the tournament (no chips at the start of the hand). */
  readonly out: boolean;
  /** Bet in the current round. */
  readonly bet: number;
  /** Put in this hand altogether. */
  readonly committed: number;
  /** Has acted since the last bet or raise. */
  readonly acted: boolean;
}

export interface Award {
  readonly seat: number;
  readonly amount: number;
  /** The winning hand's name, if it was shown down. */
  readonly hand: string | null;
}

export interface PokerHand {
  readonly seats: readonly Seat[];
  readonly button: number;
  readonly sb: number;
  readonly bb: number;
  readonly deck: readonly SuitCard[];
  readonly board: readonly SuitCard[];
  readonly street: Street;
  readonly turn: number;
  /** The bet to call this round. */
  readonly toCall: number;
  /** The smallest raise allowed (the size of the last bet or raise). */
  readonly minRaise: number;
  readonly awards: readonly Award[] | null;
  readonly log: readonly { readonly seat: number; readonly text: string }[];
}

const live = (s: Seat) => !s.out && !s.folded;
const canAct = (s: Seat) => live(s) && s.chips > 0;
const nextFrom = (seats: readonly Seat[], from: number, test: (s: Seat) => boolean) => {
  for (let k = 1; k <= seats.length; k++) {
    const i = (from + k) % seats.length;
    if (test(seats[i]!)) return i;
  }
  return -1;
};

export const potTotal = (h: PokerHand) => h.seats.reduce((n, s) => n + s.committed, 0);

/** Deals a new hand from the stacks (a stack of 0 sits out). */
export function startHand(stacks: readonly number[], button: number, sb: number, bb: number, rng: Rng): PokerHand {
  let deck = shuffle(makeDeck(), rng) as SuitCard[];
  let seats: Seat[] = stacks.map((chips) => ({ chips, hole: [], folded: false, out: chips <= 0, bet: 0, committed: 0, acted: false }));
  const players = seats.filter((s) => !s.out).length;
  for (let round = 0; round < 2; round++)
    for (let k = 1; k <= seats.length; k++) {
      const i = (button + k) % seats.length;
      if (seats[i]!.out) continue;
      seats[i] = { ...seats[i]!, hole: [...seats[i]!.hole, deck[deck.length - 1]!] };
      deck = deck.slice(0, -1);
    }
  // Heads-up the button posts the small blind and acts first before the flop.
  const sbSeat = players === 2 ? button : nextFrom(seats, button, (s) => !s.out);
  const bbSeat = nextFrom(seats, sbSeat, (s) => !s.out);
  const post = (i: number, amount: number) => {
    const s = seats[i]!;
    const paid = Math.min(amount, s.chips);
    seats[i] = { ...s, chips: s.chips - paid, bet: paid, committed: paid };
  };
  post(sbSeat, sb);
  post(bbSeat, bb);
  const first = nextFrom(seats, bbSeat, canAct);
  const hand: PokerHand = {
    seats,
    button,
    sb,
    bb,
    deck,
    board: [],
    street: "preflop",
    turn: first,
    toCall: bb,
    minRaise: bb,
    awards: null,
    log: [
      { seat: sbSeat, text: `small blind ${sb}` },
      { seat: bbSeat, text: `big blind ${bb}` },
    ],
  };
  return first < 0 || roundOver(hand) ? endRound(hand) : hand;
}

export type PokerAction = { kind: "fold" } | { kind: "check" } | { kind: "call" } | { kind: "raise"; to: number };

/** What the player to move may do: the call amount and the raise range. */
export function options(h: PokerHand): { canCheck: boolean; call: number; minTo: number; maxTo: number; canRaise: boolean } {
  const s = h.seats[h.turn]!;
  const call = Math.min(h.toCall - s.bet, s.chips);
  const maxTo = s.bet + s.chips;
  const minTo = Math.min(maxTo, h.toCall + h.minRaise);
  // Raising needs more than a call, and someone else still able to answer it. A player who has
  // acted since the last full raise only faces a short all-in: the betting isn't open to them
  // again (a full raise sets everyone else's `acted` back to false).
  const others = h.seats.some((o, i) => i !== h.turn && canAct(o));
  return { canCheck: call === 0, call, minTo, maxTo, canRaise: maxTo > h.toCall && others && !s.acted };
}

function roundOver(h: PokerHand): boolean {
  const inHand = h.seats.filter(live);
  if (inHand.length <= 1) return true;
  return h.seats.every((s) => !canAct(s) || (s.acted && s.bet === h.toCall));
}

export function act(h: PokerHand, a: PokerAction): PokerHand {
  if (h.street === "showdown") throw new Error("The hand is over");
  const i = h.turn;
  const s = h.seats[i]!;
  const o = options(h);
  let seats = h.seats.slice();
  let toCall = h.toCall;
  let minRaise = h.minRaise;
  let text: string;
  if (a.kind === "fold") {
    seats[i] = { ...s, folded: true, acted: true };
    text = "folds";
  } else if (a.kind === "check") {
    if (!o.canCheck) throw new Error("Can't check");
    seats[i] = { ...s, acted: true };
    text = "checks";
  } else if (a.kind === "call") {
    seats[i] = { ...s, chips: s.chips - o.call, bet: s.bet + o.call, committed: s.committed + o.call, acted: true };
    text = s.chips - o.call === 0 ? `calls ${o.call}, all in` : `calls ${o.call}`;
  } else {
    const to = Math.max(o.minTo, Math.min(o.maxTo, Math.floor(a.to)));
    if (!o.canRaise) throw new Error("Can't raise");
    const added = to - s.bet;
    const raise = to - toCall;
    // A full raise reopens the betting; a short all-in only raises the amount to call.
    if (raise >= minRaise) {
      minRaise = raise;
      seats = seats.map((x, j) => (j === i ? x : { ...x, acted: false }));
    }
    seats[i] = { ...seats[i]!, chips: s.chips - added, bet: to, committed: s.committed + added, acted: true };
    text = `${h.toCall === 0 ? "bets" : "raises to"} ${to}${s.chips - added === 0 ? ", all in" : ""}`;
    toCall = Math.max(toCall, to);
  }
  const next: PokerHand = { ...h, seats, toCall, minRaise, log: [...h.log, { seat: i, text }] };
  if (roundOver(next)) return endRound(next);
  return { ...next, turn: nextFrom(seats, i, canAct) };
}

/** A betting round is over: deal the next street, or show down, or pay the last player standing. */
function endRound(h: PokerHand): PokerHand {
  const inHand = h.seats.filter(live);
  if (inHand.length <= 1) return showdown(h);
  let deck = h.deck.slice();
  let board = h.board.slice();
  const seats = h.seats.map((s) => ({ ...s, bet: 0, acted: false }));
  const order: Street[] = ["preflop", "flop", "turn", "river", "showdown"];
  let street = order[order.indexOf(h.street) + 1]!;
  const dealTo = (n: number) => {
    while (board.length < n) {
      board = [...board, deck[deck.length - 1]!];
      deck = deck.slice(0, -1);
    }
  };
  if (street === "flop") dealTo(3);
  if (street === "turn") dealTo(4);
  if (street === "river") dealTo(5);
  const next: PokerHand = { ...h, seats, deck, board, street, toCall: 0, minRaise: h.bb, turn: nextFrom(seats, h.button, canAct) };
  // Nobody left to bet (all in, or one player against all-ins): run the board out.
  const able = seats.filter(canAct).length;
  if (street === "showdown" || able <= 1) {
    dealTo(5);
    street = "showdown";
    return showdown({ ...next, deck, board, street });
  }
  return next;
}

/** Pays the pots: side pots by what each player put in, best hand of those still in each. */
function showdown(h: PokerHand): PokerHand {
  const seats = h.seats.slice();
  const inHand = seats.map((s, i) => ({ s, i })).filter(({ s }) => live(s));
  const awards = new Map<number, { amount: number; hand: string | null }>();
  const give = (seat: number, amount: number, hand: string | null) => {
    const a = awards.get(seat) ?? { amount: 0, hand };
    awards.set(seat, { amount: a.amount + amount, hand: hand ?? a.hand });
  };
  if (inHand.length === 1) {
    give(inHand[0]!.i, potTotal(h), null);
  } else {
    const scores = new Map(inHand.map(({ s, i }) => [i, bestHand([...s.hole, ...h.board]).score]));
    const levels = [...new Set(inHand.map(({ s }) => s.committed))].sort((a, b) => a - b);
    let prev = 0;
    for (const level of levels) {
      const slice = seats.reduce((n, s) => n + Math.max(0, Math.min(s.committed, level) - prev), 0);
      const eligible = inHand.filter(({ s }) => s.committed >= level).map(({ i }) => i);
      const top = Math.max(...eligible.map((i) => scores.get(i)!));
      // Winners in order round the table from the button's left (for the odd chip).
      const winners = eligible.filter((i) => scores.get(i) === top).sort((a, b) => ((a - h.button + seats.length) % seats.length) - ((b - h.button + seats.length) % seats.length));
      const each = Math.floor(slice / winners.length);
      winners.forEach((w, k) => give(w, each + (k < slice - each * winners.length ? 1 : 0), handName(top)));
      prev = level;
    }
    // Chips above the highest stake still in the hand were matched by nobody (a bet someone
    // folded behind, over all-ins for less): each goes back to the player who put it in.
    const top = levels[levels.length - 1] ?? 0;
    seats.forEach((s, i) => {
      if (s.committed > top) seats[i] = { ...s, chips: s.chips + (s.committed - top) };
    });
  }
  for (const [i, a] of awards) seats[i] = { ...seats[i]!, chips: seats[i]!.chips + a.amount };
  return { ...h, seats: seats.map((s) => ({ ...s, bet: 0 })), street: "showdown", awards: [...awards.entries()].map(([seat, a]) => ({ seat, amount: a.amount, hand: a.hand })) };
}

/* ---------- The bot ---------- */

export type PokerLevel = 1 | 2 | 3;

/** The chance of winning at showdown against `opponents` random hands, by simulation. */
export function equity(hole: readonly SuitCard[], board: readonly SuitCard[], opponents: number, trials: number, rng: Rng): number {
  const used = new Set([...hole, ...board].map((c) => `${c.suit}${c.rank}`));
  const rest = (makeDeck() as SuitCard[]).filter((c) => !used.has(`${c.suit}${c.rank}`));
  let wins = 0;
  for (let t = 0; t < trials; t++) {
    // A partial shuffle: just enough cards for the board and the opponents.
    const need = 5 - board.length + opponents * 2;
    const pool = rest.slice();
    for (let k = 0; k < need; k++) {
      const j = k + Math.floor(rng() * (pool.length - k));
      [pool[k], pool[j]] = [pool[j]!, pool[k]!];
    }
    const full = [...board, ...pool.slice(0, 5 - board.length)];
    const mine = bestHand([...hole, ...full]).score;
    let best = 0;
    let ties = 0;
    let lost = false;
    for (let o = 0; o < opponents; o++) {
      const theirs = bestHand([pool[5 - board.length + o * 2]!, pool[5 - board.length + o * 2 + 1]!, ...full]).score;
      if (theirs > mine) {
        lost = true;
        break;
      }
      if (theirs === mine) ties++;
      best = Math.max(best, theirs);
    }
    if (!lost) wins += ties > 0 ? 1 / (ties + 1) : 1;
  }
  return wins / trials;
}

/** The bot's action: its equity against the players still in, the price to call, and the pot. */
export function pokerBot(h: PokerHand, level: PokerLevel, rng: Rng): PokerAction {
  const me = h.seats[h.turn]!;
  const o = options(h);
  const opponents = h.seats.filter((s, i) => i !== h.turn && live(s)).length;
  const trials = level === 1 ? 80 : level === 2 ? 220 : 450;
  const eq = equity(me.hole, h.board, Math.max(1, opponents), trials, rng);
  const pot = potTotal(h);
  const priceOdds = o.call / (pot + o.call || 1);
  // What counts as strong shrinks with more players in.
  const strong = level === 1 ? 0.7 : 0.55 + 0.25 / (opponents + 1);
  const raiseTo = (fraction: number) => Math.min(o.maxTo, Math.max(o.minTo, Math.round((h.toCall + pot * fraction) / h.bb) * h.bb));
  const bluff = level === 3 ? 0.08 : level === 2 ? 0.04 : 0.01;
  if (eq > strong && o.canRaise && rng() < (level === 1 ? 0.5 : 0.8)) return { kind: "raise", to: raiseTo(eq > 0.8 ? 1 : 0.6) };
  if (o.canCheck) {
    if (o.canRaise && rng() < bluff + (eq > 0.5 ? 0.25 : 0)) return { kind: "raise", to: raiseTo(0.5) };
    return { kind: "check" };
  }
  // A novice calls far too much; better bots weigh the price.
  const margin = level === 1 ? -0.12 : level === 2 ? 0.02 : 0.05;
  if (eq >= priceOdds + margin) return { kind: "call" };
  if (o.call <= h.bb && eq > 0.2) return { kind: "call" };
  return { kind: "fold" };
}

/* ---------- The tournament ---------- */

export interface Tournament {
  readonly stacks: readonly number[];
  readonly button: number;
  readonly handNo: number;
  readonly hand: PokerHand | null;
  readonly blinds: { readonly sb: number; readonly bb: number };
}

/** Blinds double every ten hands. */
export const blindsFor = (handNo: number, startBb: number) => {
  const bb = startBb * 2 ** Math.floor(handNo / 10);
  return { sb: bb / 2, bb };
};

export function newTournament(players: number, stack: number, bb: number, rng: Rng): Tournament {
  const button = Math.floor(rng() * players);
  return { stacks: Array.from({ length: players }, () => stack), button, handNo: 0, hand: null, blinds: { sb: bb / 2, bb } };
}

/** Deals the next hand: the button moves to the next player still in. */
export function nextHand(t: Tournament, startBb: number, rng: Rng): Tournament {
  const stacks = t.hand ? t.hand.seats.map((s) => s.chips) : t.stacks;
  const blinds = blindsFor(t.handNo, startBb);
  let button = t.button;
  if (t.hand) {
    for (let k = 1; k <= stacks.length; k++) {
      const i = (t.button + k) % stacks.length;
      if (stacks[i]! > 0) {
        button = i;
        break;
      }
    }
  }
  return { stacks, button, handNo: t.handNo + 1, blinds, hand: startHand(stacks, button, blinds.sb, blinds.bb, rng) };
}

/** The last player with chips, once the tournament is over. */
export function tournamentWinner(t: Tournament): number | null {
  const stacks = t.hand ? t.hand.seats.map((s) => s.chips) : t.stacks;
  const left = stacks.map((c, i) => ({ c, i })).filter((x) => x.c > 0);
  return left.length === 1 ? left[0]!.i : null;
}
