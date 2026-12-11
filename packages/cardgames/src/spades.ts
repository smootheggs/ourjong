import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, Suit, SuitCard } from "@ourjong/cards";

/**
 * Spades: four players in two partnerships (seats 0 and 2 against 1 and 3), thirteen cards each.
 * Everyone bids the tricks they expect to take (0 is nil); spades are always trump and can't be
 * led until one has been played (unless a player holds nothing else). Follow suit if you can.
 *
 * A side that makes its combined bid scores ten a trick bid plus one for each extra trick (a
 * bag); every ten bags cost 100. Falling short costs ten a trick bid. A nil scores 100 if the
 * bidder takes no trick, and loses 100 if they take any (those tricks count as bags for the side).
 */
export const SPADES_SUITS: readonly Suit[] = ["clubs", "diamonds", "hearts", "spades"];
/** 2 → 2 … K → 13, A → 14. */
export const cardRank = (c: SuitCard) => (c.rank === 1 ? 14 : c.rank);
export const team = (seat: number) => seat % 2;
export const sortHand = (cards: readonly SuitCard[]) => cards.slice().sort((a, b) => SPADES_SUITS.indexOf(a.suit) - SPADES_SUITS.indexOf(b.suit) || cardRank(a) - cardRank(b));

export interface Trick {
  readonly leader: number;
  readonly plays: readonly { readonly seat: number; readonly card: SuitCard }[];
}

export interface SpadesDeal {
  readonly dealer: number;
  readonly hands: readonly (readonly SuitCard[])[];
  /** Bids so far, in seat order from the dealer's left; null until bid. */
  readonly bids: readonly (number | null)[];
  readonly turn: number;
  readonly phase: "bid" | "play" | "done";
  readonly trick: Trick;
  readonly tricks: readonly number[];
  readonly spadesBroken: boolean;
  readonly lastTrick: Trick | null;
}

export function dealSpades(dealer: number, rng: Rng): SpadesDeal {
  const deck = shuffle(makeDeck(), rng) as SuitCard[];
  const hands = [0, 1, 2, 3].map((p) => sortHand(deck.slice(p * 13, p * 13 + 13)));
  const first = (dealer + 1) % 4;
  return { dealer, hands, bids: [null, null, null, null], turn: first, phase: "bid", trick: { leader: first, plays: [] }, tricks: [0, 0, 0, 0], spadesBroken: false, lastTrick: null };
}

export function bid(deal: SpadesDeal, tricks: number): SpadesDeal {
  if (deal.phase !== "bid" || !(tricks >= 0 && tricks <= 13)) throw new Error("Bad bid");
  const bids = deal.bids.map((b, i) => (i === deal.turn ? tricks : b));
  const done = bids.every((b) => b !== null);
  const first = (deal.dealer + 1) % 4;
  return { ...deal, bids, turn: done ? first : (deal.turn + 1) % 4, phase: done ? "play" : "bid", trick: { leader: first, plays: [] } };
}

/** The cards the player to move may play. */
export function playable(deal: SpadesDeal): SuitCard[] {
  if (deal.phase !== "play") return [];
  const hand = deal.hands[deal.turn]!;
  const lead = deal.trick.plays[0]?.card.suit;
  if (lead) {
    const follow = hand.filter((c) => c.suit === lead);
    return follow.length ? follow : hand.slice();
  }
  // Leading: no spade until broken, unless that's all there is.
  const nonSpades = hand.filter((c) => c.suit !== "spades");
  return deal.spadesBroken || nonSpades.length === 0 ? hand.slice() : nonSpades;
}

/** Who wins a full trick: the highest spade, else the highest card of the suit led. */
export function trickWinner(trick: Trick): number {
  let best = trick.plays[0]!;
  for (const p of trick.plays.slice(1)) {
    const c = p.card;
    const b = best.card;
    if (c.suit === b.suit ? cardRank(c) > cardRank(b) : c.suit === "spades" && b.suit !== "spades") best = p;
  }
  return best.seat;
}

export function playCard(deal: SpadesDeal, card: SuitCard): SpadesDeal {
  if (!playable(deal).some((c) => c.id === card.id)) throw new Error("Can't play that card");
  const hands = deal.hands.map((h, i) => (i === deal.turn ? h.filter((c) => c.id !== card.id) : h));
  const trick: Trick = { ...deal.trick, plays: [...deal.trick.plays, { seat: deal.turn, card }] };
  const spadesBroken = deal.spadesBroken || card.suit === "spades";
  if (trick.plays.length < 4) return { ...deal, hands, trick, spadesBroken, turn: (deal.turn + 1) % 4 };
  const winner = trickWinner(trick);
  const tricks = deal.tricks.map((t, i) => (i === winner ? t + 1 : t));
  const over = hands.every((h) => h.length === 0);
  return { ...deal, hands, spadesBroken, tricks, lastTrick: trick, trick: { leader: winner, plays: [] }, turn: winner, phase: over ? "done" : "play" };
}

export interface TeamScore {
  readonly points: number;
  readonly bags: number;
}

/** A deal's result for both sides, added to the running scores. */
export function scoreSpades(deal: SpadesDeal, before: readonly TeamScore[]): { scores: TeamScore[]; lines: string[][] } {
  const lines: string[][] = [[], []];
  const scores = [0, 1].map((t) => {
    const seats = [t, t + 2];
    let points = before[t]!.points;
    let bags = before[t]!.bags;
    let bidTotal = 0;
    let taken = 0;
    for (const s of seats) {
      const b = deal.bids[s]!;
      if (b === 0) {
        if (deal.tricks[s] === 0) {
          points += 100;
          lines[t]!.push("Nil made: +100");
        } else {
          points -= 100;
          bags += deal.tricks[s]!;
          lines[t]!.push(`Nil lost: −100`);
        }
      } else {
        bidTotal += b;
        taken += deal.tricks[s]!;
      }
    }
    if (bidTotal > 0) {
      if (taken >= bidTotal) {
        const over = taken - bidTotal;
        points += bidTotal * 10 + over;
        bags += over;
        lines[t]!.push(`Bid ${bidTotal}, took ${taken}: +${bidTotal * 10 + over}`);
      } else {
        points -= bidTotal * 10;
        lines[t]!.push(`Bid ${bidTotal}, took ${taken}: −${bidTotal * 10}`);
      }
    }
    while (bags >= 10) {
      bags -= 10;
      points -= 100;
      lines[t]!.push("Ten bags: −100");
    }
    return { points, bags };
  });
  return { scores, lines };
}

/** The game ends when a side reaches the target (higher score wins; a tie plays on) or falls to −200. */
export function spadesWinner(scores: readonly TeamScore[], target: number): number | null {
  const [a, b] = [scores[0]!.points, scores[1]!.points];
  if ((a >= target || b >= target) && a !== b) return a > b ? 0 : 1;
  if (a <= -200 && b > a) return 1;
  if (b <= -200 && a > b) return 0;
  return null;
}

export type SpadesLevel = 1 | 2 | 3;

/** The bot's bid: sure tricks (aces, guarded kings), spades by length and strength, and voids. */
export function spadesBotBid(deal: SpadesDeal, level: SpadesLevel): number {
  const hand = deal.hands[deal.turn]!;
  let tricks = 0;
  const bySuit = (s: Suit) => hand.filter((c) => c.suit === s);
  for (const s of SPADES_SUITS) {
    const cards = bySuit(s);
    const ranks = cards.map(cardRank);
    if (s === "spades") {
      tricks += ranks.filter((r) => r >= 13).length;
      if (ranks.includes(12) && cards.length >= 3) tricks += 0.6;
      tricks += Math.max(0, cards.length - 3) * 0.8;
    } else {
      if (ranks.includes(14)) tricks += cards.length <= 5 ? 1 : 0.6;
      if (ranks.includes(13) && cards.length >= 2 && cards.length <= 4) tricks += 0.7;
      // Short suits let spades ruff.
      const spades = bySuit("spades").length;
      if (cards.length <= 1 && spades >= 3) tricks += cards.length === 0 ? 1 : 0.5;
    }
  }
  const total = Math.round(level === 1 ? tricks + 0.5 : tricks);
  // A nil, when the hand is very low and the partner can carry it (expert only).
  const high = hand.filter((c) => cardRank(c) >= 11 || (c.suit === "spades" && cardRank(c) >= 8)).length;
  if (level === 3 && total <= 1 && high === 0) return 0;
  return Math.max(1, Math.min(13, total));
}

/** The bot's card. */
export function spadesBotPlay(deal: SpadesDeal, level: SpadesLevel, rng: Rng): SuitCard {
  const options = sortHand(playable(deal));
  const me = deal.turn;
  if (level === 1 && rng() < 0.25) return options[Math.floor(rng() * options.length)]!;
  const nil = deal.bids[me] === 0;
  const plays = deal.trick.plays;
  const low = (cs: readonly SuitCard[]) => cs.slice().sort((a, b) => (a.suit === "spades" ? 1 : 0) - (b.suit === "spades" ? 1 : 0) || cardRank(a) - cardRank(b))[0]!;
  const high = (cs: readonly SuitCard[]) => cs.slice().sort((a, b) => cardRank(b) - cardRank(a))[0]!;
  if (plays.length === 0) {
    if (nil) return low(options);
    // Lead an ace or king of a side suit if held, else the lowest of the longest side suit.
    const aces = options.filter((c) => c.suit !== "spades" && cardRank(c) === 14);
    if (aces.length) return aces[0]!;
    return low(options);
  }
  const current = trickWinner({ leader: deal.trick.leader, plays });
  const winning = (c: SuitCard) => trickWinner({ leader: deal.trick.leader, plays: [...plays, { seat: me, card: c }] }) === me;
  const partnerWinning = team(current) === team(me) && current !== me;
  if (nil) {
    // Duck: the highest card that still loses, or the lowest.
    const losers = options.filter((c) => !winning(c));
    return losers.length ? high(losers) : low(options);
  }
  const partnerNil = deal.bids[(me + 2) % 4] === 0;
  if (partnerWinning && !(partnerNil && level === 3)) return low(options);
  const winners = options.filter(winning);
  if (winners.length) {
    // Last to play: the cheapest winner. Otherwise a winner that is likely to hold.
    if (plays.length === 3) return winners.slice().sort((a, b) => (a.suit === "spades" ? 1 : 0) - (b.suit === "spades" ? 1 : 0) || cardRank(a) - cardRank(b))[0]!;
    return level >= 2 ? high(winners.filter((c) => c.suit === winners[0]!.suit)) : winners[0]!;
  }
  return low(options);
}
