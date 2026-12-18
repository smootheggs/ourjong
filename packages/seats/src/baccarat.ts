import { baccarat as bac } from "@ourjong/cardgames";
import type { SuitCard } from "@ourjong/cards";
import type { SeatAdapter } from "./types.ts";
import { hide, turnSeats } from "./types.ts";

/**
 * Baccarat (punto banco) for one to six seats sharing one shoe: everyone puts chips on Player,
 * Banker or Tie, and when every seat has said "deal" the coup is dealt and each is paid.
 * Actions: "bet player|banker|tie <chips>" (that spot's whole stake), "bets <player> <banker>
 * <tie>" (all three at once), "clear", "deal".
 * The top-level bankroll, bets and settled are the viewing seat's own (as the solo table keeps
 * them); `seats` has everyone, the viewer first.
 */
export interface BaccaratSeat {
  readonly bankroll: number;
  readonly bets: bac.Bets;
  readonly ready: boolean;
  readonly settled: { readonly bets: bac.Bets; readonly back: number } | null;
}

export interface BaccaratGame {
  readonly shoe: readonly SuitCard[];
  readonly coup: bac.Coup | null;
  readonly road: readonly bac.Side[];
  readonly seats: readonly BaccaratSeat[];
  readonly bankroll: number;
  readonly bets: bac.Bets;
  readonly settled: BaccaratSeat["settled"];
}

export const BACCARAT_BANKROLL = 1000;
const NONE: bac.Bets = { player: 0, banker: 0, tie: 0 };
const SIDES: readonly bac.Side[] = ["player", "banker", "tie"];
const stake = (b: bac.Bets) => b.player + b.banker + b.tie;

function dealAll(g: BaccaratGame, rng: () => number): BaccaratGame {
  const fresh = bac.needsShuffle(g.shoe);
  const r = bac.dealCoup(fresh ? bac.newShoe(rng) : g.shoe);
  const seats = g.seats.map((s) => {
    const put = stake(s.bets);
    if (!put) return { ...s, ready: false, settled: null };
    const back = bac.payout(s.bets, r.coup.winner);
    return { bankroll: s.bankroll - put + back, bets: NONE, ready: false, settled: { bets: s.bets, back } };
  });
  return { ...g, shoe: r.shoe, coup: r.coup, road: fresh ? [r.coup.winner] : [...g.road, r.coup.winner], seats, ...mirror(seats[0]!) };
}

const mirror = (s: BaccaratSeat) => ({ bankroll: s.bankroll, bets: s.bets, settled: s.settled });
const broke = (s: BaccaratSeat) => s.bankroll <= 0 && !stake(s.bets);

export const baccaratSeats: SeatAdapter<BaccaratGame> = {
  kind: "baccarat",
  seats: { min: 1, max: 6 },
  options: () => ({}),
  newGame: (_o, players, rng) => {
    const seats = Array.from({ length: players }, (): BaccaratSeat => ({ bankroll: BACCARAT_BANKROLL, bets: NONE, ready: false, settled: null }));
    return { shoe: bac.newShoe(rng), coup: null, road: [], seats, ...mirror(seats[0]!) };
  },
  toAct: (g) => g.seats.flatMap((s, i) => (s.ready || broke(s) ? [] : [i])),
  act: (g, seat, action, rng) => {
    const s = g.seats[seat];
    if (!s || s.ready || broke(s)) return null;
    const [verb, side, amount, extra] = action.split(" ");
    let next: BaccaratSeat;
    if (verb === "bet" && SIDES.includes(side as bac.Side) && /^\d{1,7}$/.test(amount ?? "") && extra === undefined) {
      const bets = { ...s.bets, [side as bac.Side]: Number(amount) };
      if (stake(bets) > s.bankroll) return null;
      next = { ...s, bets };
    } else if (verb === "bets" && [side, amount, extra].every((x) => /^\d{1,7}$/.test(x ?? "")) && action.split(" ").length === 4) {
      const bets = { player: Number(side), banker: Number(amount), tie: Number(extra) };
      if (stake(bets) > s.bankroll) return null;
      next = { ...s, bets };
    } else if (verb === "clear" && !side) next = { ...s, bets: NONE };
    else if (verb === "deal" && !side) next = { ...s, ready: true };
    else return null;
    const seats = g.seats.map((x, i) => (i === seat ? next : x));
    const all = { ...g, seats, ...mirror(seats[0]!) };
    // Everyone who can play has said deal (and someone has a bet down).
    if (!seats.every((x) => x.ready || broke(x))) return all;
    if (seats.some((x) => stake(x.bets) > 0)) return dealAll(all, rng);
    // Everyone said deal with nothing on the table: nothing to deal; bet again.
    const reset = seats.map((x) => ({ ...x, ready: false }));
    return { ...g, seats: reset, ...mirror(reset[0]!) };
  },
  bot: (g, seat) => {
    const s = g.seats[seat];
    if (!s || s.ready || broke(s)) return null;
    return stake(s.bets) === 0 && s.bankroll >= 10 ? "bet banker 10" : "deal";
  },
  view: (g, seat) => {
    const seats = turnSeats(g.seats, seat);
    return { ...g, shoe: hide(g.shoe, 9), seats, ...mirror(seats[0]!) };
  },
  over: (g) => g.seats.every(broke),
};
