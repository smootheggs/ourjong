import { skat as sk } from "@ourjong/cardgames";
import type { Suit } from "@ourjong/cards";
import type { SeatAdapter } from "./types.ts";
import { TRICK_PAUSE_MS, cardsById, hide, turnSeat, turnSeats } from "./types.ts";

/**
 * Skat for three seats, as its table keeps it. Actions: "bid" (the next value), "hold", "pass";
 * the declarer's "take" (the skat) or "hand", "discard <id> <id>", "declare suit <suit>|grand|
 * null|nullouvert"; "play <id>"; "next". Bots declare in one go: "auto take|hand [ids] <game>".
 */
export interface SkatGameState {
  readonly deal: sk.SkatDeal;
  readonly totals: readonly number[];
  readonly dealNo: number;
  readonly deals: number;
  readonly level: sk.SkatLevel;
  readonly result: sk.SkatResult | null;
}

export const SKAT_DEALS = [3, 9, 18] as const;
const SUITS: readonly Suit[] = ["diamonds", "hearts", "spades", "clubs"];

export function settleSkat(g: SkatGameState): SkatGameState {
  if (g.deal.phase !== "done" || g.result) return g;
  const result = sk.skatResult(g.deal);
  return { ...g, result, totals: g.totals.map((t, i) => (i === g.deal.declarer ? t + result.score : t)) };
}

export const gameAction = (g: sk.SkatGame) => (g.kind === "suit" ? `suit ${g.suit}` : g.kind === "grand" ? "grand" : g.ouvert ? "nullouvert" : "null");
function parseGame(words: readonly string[]): sk.SkatGame | null {
  const [a, b] = words;
  if (a === "suit" && SUITS.includes(b as Suit)) return { kind: "suit", suit: b as Suit };
  if (a === "grand" && !b) return { kind: "grand" };
  if ((a === "null" || a === "nullouvert") && !b) return { kind: "null", ouvert: a === "nullouvert" };
  return null;
}

const ended = (d: sk.SkatDeal) => d.phase === "done" || d.phase === "passed";
const finished = (g: SkatGameState) => g.dealNo >= g.deals && ended(g.deal);
const actor = (d: sk.SkatDeal) => (d.phase === "bid" ? sk.auctionTurn(d) : d.phase === "skat" || d.phase === "discard" || d.phase === "declare" ? d.declarer! : d.turn);
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
const trickSeats = <T extends { seat: number }>(trick: readonly T[], viewer: number) => trick.map((p) => ({ ...p, seat: turnSeat(p.seat, viewer, 3) }));

export const skatSeats: SeatAdapter<SkatGameState> = {
  kind: "skat",
  seats: { min: 3, max: 3 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { deals?: unknown; level?: unknown }) : {};
    return { deals: SKAT_DEALS.includes(o.deals as 9) ? (o.deals as number) : 9, level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ deal: sk.dealSkat(2, rng), totals: [0, 0, 0], dealNo: 1, deals: o.deals ?? 9, level: level(o.level), result: null }),
  toAct: (g) => (finished(g) ? [] : ended(g.deal) ? [0, 1, 2] : [actor(g.deal)]),
  act: (g, seat, action, rng) => {
    const d = g.deal;
    if (finished(g)) return null;
    if (action === "next") return ended(d) ? { ...g, deal: sk.dealSkat((d.dealer + 1) % 3, rng), dealNo: g.dealNo + 1, result: null } : null;
    if (ended(d) || actor(d) !== seat) return null;
    const [verb, ...args] = action.split(" ");
    const up = (deal: sk.SkatDeal) => settleSkat({ ...g, deal });
    switch (d.phase) {
      case "bid":
        if (verb === "bid" && !args.length) return up(sk.bidUp(d));
        if (verb === "hold" && !args.length) return up(sk.hold(d));
        if (verb === "pass" && !args.length) return up(sk.passBid(d));
        return null;
      case "skat":
        if (verb === "take" || verb === "hand") return up(sk.takeSkat(d, verb === "take"));
        if (verb === "auto") {
          const pickUp = args[0] === "take";
          let deal = sk.takeSkat(d, pickUp);
          let rest = args.slice(1);
          if (pickUp) {
            const cards = cardsById(deal.hands[seat]!, rest.slice(0, 2));
            if (!cards || cards.length !== 2) return null;
            deal = sk.putAway(deal, cards);
            rest = rest.slice(2);
          }
          const game = parseGame(rest);
          return game ? up(sk.declare(deal, game)) : null;
        }
        return null;
      case "discard": {
        const cards = verb === "discard" ? cardsById(d.hands[seat]!, args) : null;
        return cards && cards.length === 2 ? up(sk.putAway(d, cards)) : null;
      }
      case "declare": {
        const game = verb === "declare" ? parseGame(args) : null;
        return game ? up(sk.declare(d, game)) : null;
      }
      case "play": {
        const card = verb === "play" ? cardsById(sk.skatPlayable(d), args)?.[0] : undefined;
        return card && args.length === 1 ? up(sk.skatPlay(d, card)) : null;
      }
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const d = g.deal;
    if (finished(g) || ended(d) || actor(d) !== seat) return null;
    if (d.phase === "bid") return sk.skatBotBid(d, lv);
    if (d.phase === "skat") {
      const plan = sk.skatBotDeclare(d, lv);
      return `auto ${plan.pickUp ? `take ${plan.discard!.map((c) => c.id).join(" ")}` : "hand"} ${gameAction(plan.game)}`;
    }
    if (d.phase === "play") return `play ${sk.skatBotPlay(d, lv, rng).id}`;
    return null;
  },
  view: (g, seat) => {
    const d = g.deal;
    const t = (s: number) => turnSeat(s, seat, 3);
    const open = ended(d);
    const mine = d.declarer === seat;
    // A hand game is played without looking at the skat: the declarer sees it (as the discard, and
    // in their twelve cards) only once the deal is over, like everyone else. It was sent to them
    // as soon as they declared.
    const seesSkat = mine && !d.hand;
    const ouvert = d.phase === "play" && d.game?.kind === "null" && d.game.ouvert;
    return {
      ...g,
      deal: {
        ...d,
        dealer: t(d.dealer),
        hands: turnSeats(
          d.hands.map((h, i) => (i === seat || (ouvert && i === d.declarer) ? [...h] : hide(h, i))),
          seat,
        ),
        skat: open || (seesSkat && d.phase !== "bid" && d.phase !== "skat") ? d.skat : hide(d.skat, 7),
        auction: { ...d.auction, asker: t(d.auction.asker), listener: t(d.auction.listener) },
        declarer: d.declarer === null ? null : t(d.declarer),
        discard: open || seesSkat ? d.discard : hide(d.discard, 8),
        declarerCards: open || seesSkat ? d.declarerCards : hide(d.declarerCards, 9),
        turn: t(d.turn),
        trick: trickSeats(d.trick, seat),
        leader: t(d.leader),
        won: turnSeats(d.won, seat),
        tricksWon: turnSeats(d.tricksWon, seat),
        lastTrick: d.lastTrick ? trickSeats(d.lastTrick, seat) : null,
      },
      totals: turnSeats(g.totals, seat),
    };
  },
  over: finished,
  pause: (g) => (g.deal.phase !== "bid" && g.deal.trick.length === 0 && g.deal.lastTrick ? TRICK_PAUSE_MS : undefined),
};
