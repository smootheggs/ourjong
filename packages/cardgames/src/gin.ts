import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, Suit, SuitCard } from "@ourjong/cards";

/**
 * Gin rummy, two players, 52 cards, ten each. On your turn draw the top of the stock or the
 * discard pile, then discard one. Melds are sets (three or four of a rank) and runs (three or more
 * in a suit; ace low). Cards in no meld are deadwood, counted at face value (picture cards 10,
 * ace 1).
 *
 * With 10 or fewer deadwood after your discard you may knock: both hands are shown, the defender
 * lays off what they can on the knocker's melds, and the knocker scores the difference in deadwood.
 * If the defender's deadwood is no more than the knocker's they undercut, scoring the difference
 * plus 25. Gin (no deadwood) scores 25 plus the defender's deadwood, and nothing can be laid off.
 * With two cards left in the stock and no knock, the hand is a draw. Game to 100, worth 100 more.
 */
export const GIN_BONUS = 25;
export const UNDERCUT_BONUS = 25;
export const GAME_BONUS = 100;

export const deadwoodValue = (c: SuitCard) => Math.min(10, c.rank);

export interface Meld {
  readonly kind: "set" | "run";
  readonly cards: readonly SuitCard[];
}

/** Every set and run that can be made from these cards (runs of every length, sets of 3 and 4). */
export function possibleMelds(cards: readonly SuitCard[]): Meld[] {
  const out: Meld[] = [];
  for (let rank = 1; rank <= 13; rank++) {
    const same = cards.filter((c) => c.rank === rank);
    if (same.length >= 3) {
      out.push({ kind: "set", cards: same.slice(0, 4) });
      if (same.length === 4) for (let skip = 0; skip < 4; skip++) out.push({ kind: "set", cards: same.filter((_, i) => i !== skip) });
    }
  }
  for (const suit of ["spades", "hearts", "diamonds", "clubs"] as Suit[]) {
    const bySuit = new Map(cards.filter((c) => c.suit === suit).map((c) => [c.rank, c]));
    for (let start = 1; start <= 11; start++)
      for (let end = start + 2; end <= 13; end++) {
        const run: SuitCard[] = [];
        for (let r = start; r <= end; r++) {
          const c = bySuit.get(r as SuitCard["rank"]);
          if (!c) break;
          run.push(c);
        }
        if (run.length === end - start + 1) out.push({ kind: "run", cards: run });
        else break;
      }
  }
  return out;
}

export interface Arrangement {
  readonly melds: readonly Meld[];
  readonly deadwood: readonly SuitCard[];
  readonly count: number;
}

/** The arrangement into melds that leaves the least deadwood. */
export function bestArrangement(cards: readonly SuitCard[]): Arrangement {
  const melds = possibleMelds(cards);
  let best: Arrangement = { melds: [], deadwood: cards.slice(), count: cards.reduce((n, c) => n + deadwoodValue(c), 0) };
  const used = new Set<number>();
  const chosen: Meld[] = [];
  const search = (from: number) => {
    const dead = cards.filter((c) => !used.has(c.id));
    const count = dead.reduce((n, c) => n + deadwoodValue(c), 0);
    if (count < best.count) best = { melds: chosen.slice(), deadwood: dead, count };
    for (let i = from; i < melds.length; i++) {
      const m = melds[i]!;
      if (m.cards.some((c) => used.has(c.id))) continue;
      m.cards.forEach((c) => used.add(c.id));
      chosen.push(m);
      search(i + 1);
      chosen.pop();
      m.cards.forEach((c) => used.delete(c.id));
    }
  };
  search(0);
  return best;
}

export const deadwood = (cards: readonly SuitCard[]) => bestArrangement(cards).count;

/** The best deadwood after discarding one of eleven cards, and which card. */
export function bestDiscard(cards: readonly SuitCard[]): { card: SuitCard; count: number } {
  let best: { card: SuitCard; count: number } | null = null;
  for (const c of cards) {
    const count = deadwood(cards.filter((x) => x.id !== c.id));
    if (!best || count < best.count || (count === best.count && deadwoodValue(c) > deadwoodValue(best.card))) best = { card: c, count };
  }
  return best!;
}

/** Lays deadwood off on the knocker's melds, as many as will go (runs grow at either end). */
export function layOff(melds: readonly Meld[], dead: readonly SuitCard[]): { melds: Meld[]; laid: SuitCard[]; left: SuitCard[] } {
  const out = melds.map((m) => ({ kind: m.kind, cards: m.cards.slice() }));
  let left = dead.slice();
  const laid: SuitCard[] = [];
  let moved = true;
  while (moved) {
    moved = false;
    for (const c of left) {
      const target = out.find((m) =>
        m.kind === "set" ? m.cards.length < 4 && m.cards[0]!.rank === c.rank : m.cards[0]!.suit === c.suit && (c.rank === m.cards[0]!.rank - 1 || c.rank === m.cards[m.cards.length - 1]!.rank + 1),
      );
      if (!target) continue;
      if (target.kind === "run" && c.rank < target.cards[0]!.rank) target.cards.unshift(c);
      else target.cards.push(c);
      laid.push(c);
      left = left.filter((x) => x.id !== c.id);
      moved = true;
      break;
    }
  }
  return { melds: out, laid, left };
}

export interface GinHand {
  readonly dealer: number;
  readonly hands: readonly (readonly SuitCard[])[];
  readonly stock: readonly SuitCard[];
  readonly discard: readonly SuitCard[];
  readonly turn: number;
  /** "draw": take a card; "discard": throw one (or knock). */
  readonly phase: "draw" | "discard" | "done";
  /** The card just taken from the discard pile can't be thrown straight back. */
  readonly tookDiscard: number | null;
  readonly result: GinResult | null;
}

export interface GinResult {
  readonly knocker: number | null;
  readonly kind: "gin" | "knock" | "undercut" | "draw";
  /** Who scores, and how much. */
  readonly winner: number | null;
  readonly points: number;
  readonly arrangements: readonly Arrangement[];
  /** Cards the defender laid off on the knocker's melds. */
  readonly laid: readonly SuitCard[];
  readonly knockerMelds: readonly Meld[];
  readonly deadwood: readonly number[];
}

export function dealGin(dealer: number, rng: Rng): GinHand {
  const deck = shuffle(makeDeck(), rng) as SuitCard[];
  const hands = [deck.slice(0, 10), deck.slice(10, 20)].map(sortGin);
  return { dealer, hands, discard: [deck[20]!], stock: deck.slice(21), turn: 1 - dealer, phase: "draw", tookDiscard: null, result: null };
}

/** By suit, then rank (ace low), as gin players hold them. */
export function sortGin(cards: readonly SuitCard[]): SuitCard[] {
  const order = ["spades", "hearts", "clubs", "diamonds"];
  return cards.slice().sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || a.rank - b.rank);
}

/** Melds first (as arranged), then deadwood low to high: how the table shows a hand. */
export function sortByMelds(cards: readonly SuitCard[]): SuitCard[] {
  const a = bestArrangement(cards);
  return [...a.melds.flatMap((m) => m.cards), ...a.deadwood.slice().sort((x, y) => x.rank - y.rank)];
}

export function drawGin(h: GinHand, from: "stock" | "discard"): GinHand {
  if (h.phase !== "draw") throw new Error("Not drawing now");
  const pile = from === "stock" ? h.stock : h.discard;
  if (!pile.length) throw new Error("That pile is empty");
  const card = pile[pile.length - 1]!;
  const hands = h.hands.map((hd, i) => (i === h.turn ? [...hd, card] : hd));
  return {
    ...h,
    hands,
    stock: from === "stock" ? h.stock.slice(0, -1) : h.stock,
    discard: from === "discard" ? h.discard.slice(0, -1) : h.discard,
    phase: "discard",
    tookDiscard: from === "discard" ? card.id : null,
  };
}

export function canDiscard(h: GinHand, card: SuitCard): boolean {
  return h.phase === "discard" && h.hands[h.turn]!.some((c) => c.id === card.id) && card.id !== h.tookDiscard;
}

/** Can the player to move knock by throwing this card? */
export function canKnock(h: GinHand, card: SuitCard): boolean {
  return canDiscard(h, card) && deadwood(h.hands[h.turn]!.filter((c) => c.id !== card.id)) <= 10;
}

export function discardGin(h: GinHand, card: SuitCard, knock = false): GinHand {
  if (!canDiscard(h, card)) throw new Error("You can't throw that");
  if (knock && !canKnock(h, card)) throw new Error("Too much deadwood to knock");
  const hands = h.hands.map((hd, i) => (i === h.turn ? sortGin(hd.filter((c) => c.id !== card.id)) : hd));
  const next: GinHand = { ...h, hands, discard: [...h.discard, card], phase: "draw", tookDiscard: null, turn: 1 - h.turn };
  if (knock) return settleGin(next, h.turn);
  // Two cards left in the stock and nobody knocked: a draw.
  if (next.stock.length <= 2) return settleGin(next, null);
  return next;
}

function settleGin(h: GinHand, knocker: number | null): GinHand {
  const arrangements = h.hands.map(bestArrangement);
  if (knocker === null)
    return { ...h, phase: "done", result: { knocker: null, kind: "draw", winner: null, points: 0, arrangements, laid: [], knockerMelds: [], deadwood: arrangements.map((a) => a.count) } };
  const defender = 1 - knocker;
  const k = arrangements[knocker]!;
  const d = arrangements[defender]!;
  const gin = k.count === 0;
  const off = gin ? { melds: k.melds.slice() as Meld[], laid: [] as SuitCard[], left: d.deadwood.slice() } : layOff(k.melds, d.deadwood);
  const dCount = off.left.reduce((n, c) => n + deadwoodValue(c), 0);
  let kind: GinResult["kind"];
  let winner: number;
  let points: number;
  if (gin) {
    kind = "gin";
    winner = knocker;
    points = GIN_BONUS + dCount;
  } else if (dCount <= k.count) {
    kind = "undercut";
    winner = defender;
    points = k.count - dCount + UNDERCUT_BONUS;
  } else {
    kind = "knock";
    winner = knocker;
    points = dCount - k.count;
  }
  const deadwoods = [0, 0];
  deadwoods[knocker] = k.count;
  deadwoods[defender] = dCount;
  return { ...h, phase: "done", result: { knocker, kind, winner, points, arrangements, laid: off.laid, knockerMelds: off.melds, deadwood: deadwoods } };
}

export type GinLevel = 1 | 2 | 3;

/** Would this card help the hand? (It lowers the best deadwood after the best discard.) */
function improves(hand: readonly SuitCard[], card: SuitCard): boolean {
  return bestDiscard([...hand, card]).count < deadwood(hand);
}

/** The bot's draw. */
export function ginBotDraw(h: GinHand, level: GinLevel, rng: Rng): "stock" | "discard" {
  const top = h.discard[h.discard.length - 1];
  if (!top) return "stock";
  const hand = h.hands[h.turn]!;
  if (level === 1) return rng() < 0.3 && improves(hand, top) ? "discard" : "stock";
  // Take it when it goes into a meld (not just because it's low).
  const with_ = bestArrangement([...hand, top]);
  const inMeld = with_.melds.some((m) => m.cards.some((c) => c.id === top.id));
  return inMeld || (level === 3 && improves(hand, top) && deadwoodValue(top) <= 3) ? "discard" : "stock";
}

/** The bot's discard, and whether it knocks. Experts hold on for gin when the stock is long and the deadwood small. */
export function ginBotDiscard(h: GinHand, level: GinLevel, rng: Rng): { card: SuitCard; knock: boolean } {
  const hand = h.hands[h.turn]!.filter((c) => c.id !== h.tookDiscard);
  const all = h.hands[h.turn]!;
  let choice: { card: SuitCard; count: number };
  if (level === 1 && rng() < 0.3) {
    const c = hand[Math.floor(rng() * hand.length)]!;
    choice = { card: c, count: deadwood(all.filter((x) => x.id !== c.id)) };
  } else {
    choice = bestDiscard(hand.length === all.length ? all : hand);
    // The kept card may be the one just taken: recompute against the whole hand.
    choice = { card: choice.card, count: deadwood(all.filter((x) => x.id !== choice.card.id)) };
    if (level === 3) {
      // Don't feed the opponent: among equally good throws, prefer one that fits nothing they took.
      const taken = h.discard.slice(-6);
      const alt = hand.map((c) => ({ card: c, count: deadwood(all.filter((x) => x.id !== c.id)) })).filter((x) => x.count === choice.count && !taken.some((t) => t.rank === x.card.rank));
      if (alt.length) choice = alt.sort((a, b) => deadwoodValue(b.card) - deadwoodValue(a.card))[0]!;
    }
  }
  const knockable = choice.count <= 10;
  let knock = knockable;
  if (knockable && level === 3 && choice.count > 0 && choice.count >= 5 && h.stock.length > 20) knock = false;
  if (knockable && level === 1 && choice.count > 4 && rng() < 0.4) knock = false;
  return { card: choice.card, knock };
}
