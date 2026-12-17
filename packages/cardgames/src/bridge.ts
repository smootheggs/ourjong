import { makeDeck, shuffle } from "@ourjong/cards";
import type { Rng, Suit, SuitCard } from "@ourjong/cards";

/**
 * Contract bridge (rubber-free: Chicago, four deals, duplicate scoring). Seats run clockwise:
 * 0 South (you), 1 West, 2 North (your partner), 3 East. North–South against East–West.
 *
 * The auction: each call is a bid (a level 1–7 and a strain ♣ ♦ ♥ ♠ NT, each higher than the
 * last), Pass, Double (an opponent's bid) or Redouble. Three passes after a bid end it; four
 * passes at the start throw the deal in. The declarer is whoever of the winning side first named
 * the strain; their partner is dummy, whose cards go face up after the opening lead (by the
 * declarer's left-hand opponent). The declarer plays both hands.
 *
 * Making the contract (six plus the level in tricks) scores the trick points (♣♦ 20, ♥♠ 30, NT 40
 * then 30, doubled ×2, redoubled ×4), a game bonus (100+ trick points: 300, vulnerable 500) or a
 * part-score 50, slam bonuses (500/750, grand 1000/1500), overtricks, and 50/100 for making a
 * doubled/redoubled contract. Going down gives the defenders 50 a trick (vulnerable 100), or
 * doubled 100, 200, 200, 300… (vulnerable 200, 300, 300…), redoubled twice that.
 *
 * Chicago: deal 1 nobody is vulnerable, deal 2 North–South, deal 3 East–West, deal 4 both.
 */
export type Strain = "C" | "D" | "H" | "S" | "NT";
export const STRAINS: readonly Strain[] = ["C", "D", "H", "S", "NT"];
export const STRAIN_SUIT: Record<Exclude<Strain, "NT">, Suit> = { C: "clubs", D: "diamonds", H: "hearts", S: "spades" };
export const SUIT_STRAIN: Record<Suit, Exclude<Strain, "NT">> = { clubs: "C", diamonds: "D", hearts: "H", spades: "S" };
export const STRAIN_SYMBOL: Record<Strain, string> = { C: "♣", D: "♦", H: "♥", S: "♠", NT: "NT" };

export type Call = { readonly bid: { readonly level: number; readonly strain: Strain } } | { readonly pass: true } | { readonly double: true } | { readonly redouble: true };
export const PASS: Call = { pass: true };
export const DOUBLE: Call = { double: true };
export const REDOUBLE: Call = { redouble: true };
export const bid = (level: number, strain: Strain): Call => ({ bid: { level, strain } });
export const callText = (c: Call) => ("bid" in c ? `${c.bid.level}${STRAIN_SYMBOL[c.bid.strain]}` : "pass" in c ? "Pass" : "double" in c ? "Dbl" : "Rdbl");

export const side = (seat: number) => seat % 2; // 0: North–South, 1: East–West
export const partnerOf = (seat: number) => (seat + 2) % 4;
export const SEAT_NAMES = ["South", "West", "North", "East"] as const;

const bidRank = (b: { level: number; strain: Strain }) => b.level * 5 + STRAINS.indexOf(b.strain);

export interface Contract {
  readonly level: number;
  readonly strain: Strain;
  readonly doubled: 0 | 1 | 2;
  readonly declarer: number;
}

export interface BridgeDeal {
  readonly number: number;
  readonly dealer: number;
  /** [North–South, East–West]. */
  readonly vulnerable: readonly [boolean, boolean];
  readonly hands: readonly (readonly SuitCard[])[];
  readonly calls: readonly { readonly seat: number; readonly call: Call }[];
  readonly phase: "auction" | "play" | "done" | "passed";
  readonly contract: Contract | null;
  readonly turn: number;
  readonly trick: readonly { readonly seat: number; readonly card: SuitCard }[];
  /** Tricks won by [North–South, East–West]. */
  readonly tricks: readonly [number, number];
  readonly lastTrick: readonly { readonly seat: number; readonly card: SuitCard }[] | null;
  /** Every card played so far, in order. */
  readonly played: readonly SuitCard[];
  /** The same, with who played each. */
  readonly log: readonly { readonly seat: number; readonly card: SuitCard }[];
}

export function vulnerability(dealNo: number): [boolean, boolean] {
  return (
    [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ] as [boolean, boolean][]
  )[(dealNo - 1) % 4]!;
}

export function sortBridge(cards: readonly SuitCard[]): SuitCard[] {
  const order: Suit[] = ["spades", "hearts", "clubs", "diamonds"];
  const v = (c: SuitCard) => (c.rank === 1 ? 14 : c.rank);
  return cards.slice().sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || v(b) - v(a));
}

export function dealBridge(number: number, rng: Rng): BridgeDeal {
  const deck = shuffle(makeDeck(), rng) as SuitCard[];
  const hands = [0, 1, 2, 3].map((p) => sortBridge(deck.slice(p * 13, p * 13 + 13)));
  // Chicago: the deal passes clockwise, South deals first.
  const dealer = (number - 1) % 4;
  return { number, dealer, vulnerable: vulnerability(number), hands, calls: [], phase: "auction", contract: null, turn: dealer, trick: [], tricks: [0, 0], lastTrick: null, played: [], log: [] };
}

/** The last bid made, who made it, and whether it stands doubled or redoubled. */
export function auctionState(calls: BridgeDeal["calls"]) {
  let last: { seat: number; level: number; strain: Strain } | null = null;
  let doubled: 0 | 1 | 2 = 0;
  for (const { seat, call } of calls) {
    if ("bid" in call) {
      last = { seat, ...call.bid };
      doubled = 0;
    } else if ("double" in call) doubled = 1;
    else if ("redouble" in call) doubled = 2;
  }
  return { last, doubled };
}

export function legalCalls(d: BridgeDeal): Call[] {
  if (d.phase !== "auction") return [];
  const { last, doubled } = auctionState(d.calls);
  const out: Call[] = [PASS];
  const floor = last ? bidRank(last) : 0;
  for (let level = 1; level <= 7; level++) for (const strain of STRAINS) if (level * 5 + STRAINS.indexOf(strain) > floor) out.push(bid(level, strain));
  if (last && side(last.seat) !== side(d.turn) && doubled === 0) out.push(DOUBLE);
  if (last && side(last.seat) === side(d.turn) && doubled === 1) out.push(REDOUBLE);
  return out;
}

const sameCall = (a: Call, b: Call) => callText(a) === callText(b);

export function makeCall(d: BridgeDeal, call: Call): BridgeDeal {
  if (!legalCalls(d).some((c) => sameCall(c, call))) throw new Error("That call isn't allowed now");
  const calls = [...d.calls, { seat: d.turn, call }];
  const passesAtEnd = (() => {
    let n = 0;
    for (let i = calls.length - 1; i >= 0 && "pass" in calls[i]!.call; i--) n++;
    return n;
  })();
  const { last, doubled } = auctionState(calls);
  if (!last && passesAtEnd === 4) return { ...d, calls, phase: "passed" };
  if (last && passesAtEnd === 3) {
    const declarer = calls.find(({ seat, call: c }) => side(seat) === side(last.seat) && "bid" in c && c.bid.strain === last.strain)!.seat;
    const contract: Contract = { level: last.level, strain: last.strain, doubled, declarer };
    return { ...d, calls, contract, phase: "play", turn: (declarer + 1) % 4 };
  }
  return { ...d, calls, turn: (d.turn + 1) % 4 };
}

export const dummyOf = (d: BridgeDeal) => (d.contract ? partnerOf(d.contract.declarer) : null);
/** Dummy is face up once the opening lead is on the table. */
export const dummyShown = (d: BridgeDeal) => d.phase !== "auction" && d.played.length > 0;
/** Who chooses the card for a seat: the declarer plays dummy. */
export const controller = (d: BridgeDeal, seat: number) => (seat === dummyOf(d) ? d.contract!.declarer : seat);
export const trumpSuit = (d: BridgeDeal): Suit | null => (d.contract && d.contract.strain !== "NT" ? STRAIN_SUIT[d.contract.strain] : null);

export function bridgePlayable(d: BridgeDeal): SuitCard[] {
  if (d.phase !== "play") return [];
  const hand = d.hands[d.turn]!;
  if (!d.trick.length) return hand.slice();
  const led = d.trick[0]!.card.suit;
  const follow = hand.filter((c) => c.suit === led);
  return follow.length ? follow : hand.slice();
}

const high = (c: SuitCard) => (c.rank === 1 ? 14 : c.rank);

export function bridgeTrickWinner(trick: readonly { seat: number; card: SuitCard }[], trump: Suit | null): number {
  const led = trick[0]!.card.suit;
  const score = (c: SuitCard) => (c.suit === trump ? 100 + high(c) : c.suit === led ? high(c) : 0);
  return trick.reduce((best, p) => (score(p.card) > score(best.card) ? p : best)).seat;
}

export function playBridge(d: BridgeDeal, card: SuitCard): BridgeDeal {
  if (!bridgePlayable(d).some((c) => c.id === card.id)) throw new Error("Follow suit");
  const hands = d.hands.map((h, i) => (i === d.turn ? h.filter((c) => c.id !== card.id) : h));
  const trick = [...d.trick, { seat: d.turn, card }];
  const played = [...d.played, card];
  const log = [...d.log, { seat: d.turn, card }];
  if (trick.length < 4) return { ...d, hands, trick, played, log, turn: (d.turn + 1) % 4 };
  const w = bridgeTrickWinner(trick, trumpSuit(d));
  const tricks: [number, number] = side(w) === 0 ? [d.tricks[0] + 1, d.tricks[1]] : [d.tricks[0], d.tricks[1] + 1];
  const done = tricks[0] + tricks[1] === 13;
  return { ...d, hands, trick: [], played, log, lastTrick: trick, tricks, turn: w, phase: done ? "done" : "play" };
}

/** The declaring side's score for the deal (negative when the defenders score). */
export function bridgeScore(c: Contract, tricksTaken: number, vulnerable: boolean): number {
  const need = c.level + 6;
  const mult = c.doubled === 2 ? 4 : c.doubled === 1 ? 2 : 1;
  if (tricksTaken < need) {
    const down = need - tricksTaken;
    if (c.doubled === 0) return -down * (vulnerable ? 100 : 50);
    let pen = 0;
    for (let i = 1; i <= down; i++) pen += vulnerable ? (i === 1 ? 200 : 300) : i === 1 ? 100 : i <= 3 ? 200 : 300;
    return -pen * (c.doubled === 2 ? 2 : 1);
  }
  const per = c.strain === "C" || c.strain === "D" ? 20 : 30;
  const trickPoints = (c.strain === "NT" ? 40 + (c.level - 1) * 30 : c.level * per) * mult;
  let score = trickPoints + (trickPoints >= 100 ? (vulnerable ? 500 : 300) : 50);
  if (c.level === 6) score += vulnerable ? 750 : 500;
  if (c.level === 7) score += vulnerable ? 1500 : 1000;
  if (c.doubled) score += c.doubled === 2 ? 100 : 50;
  const over = tricksTaken - need;
  score += over * (c.doubled === 0 ? per : (vulnerable ? 200 : 100) * (c.doubled === 2 ? 2 : 1));
  return score;
}

/** North–South's score for a finished deal. */
export function dealResult(d: BridgeDeal): { ns: number; made: boolean; tricks: number } {
  if (d.phase === "passed" || !d.contract) return { ns: 0, made: false, tricks: 0 };
  const s = side(d.contract.declarer);
  const tricks = d.tricks[s];
  const score = bridgeScore(d.contract, tricks, d.vulnerable[s]);
  return { ns: s === 0 ? score : -score, made: score > 0, tricks };
}

/* ---------- Bots: natural bidding ---------- */

export type BridgeLevel = 1 | 2 | 3;

export function hcp(hand: readonly SuitCard[]): number {
  return hand.reduce((n, c) => n + (c.rank === 1 ? 4 : c.rank === 13 ? 3 : c.rank === 12 ? 2 : c.rank === 11 ? 1 : 0), 0);
}
const SUITS4: Suit[] = ["clubs", "diamonds", "hearts", "spades"];
export const lengths = (hand: readonly SuitCard[]) => Object.fromEntries(SUITS4.map((s) => [s, hand.filter((c) => c.suit === s).length])) as Record<Suit, number>;
export function balanced(hand: readonly SuitCard[]): boolean {
  const ls = Object.values(lengths(hand)).sort((a, b) => a - b);
  return ls[0]! >= 2 && ls[3]! <= 5 && !(ls[0] === 2 && ls[1] === 2);
}

/** What a player's bids have shown: points (a central estimate) and minimum suit lengths. */
interface Shown {
  points: number;
  len: Record<Suit, number>;
  balanced: boolean;
  bids: number;
}

function readBids(d: BridgeDeal, seat: number): Shown {
  const shown: Shown = { points: 0, len: { clubs: 0, diamonds: 0, hearts: 0, spades: 0 }, balanced: false, bids: 0 };
  const before = (i: number) => d.calls.slice(0, i);
  d.calls.forEach(({ seat: s, call }, i) => {
    if (s !== seat || !("bid" in call)) return;
    const { level, strain } = call.bid;
    const prior = before(i);
    const ourFirst = !prior.some((p) => side(p.seat) === side(seat) && "bid" in p.call);
    const theyBid = prior.some((p) => side(p.seat) !== side(seat) && "bid" in p.call);
    const partnerBid = prior.filter((p) => p.seat === partnerOf(seat) && "bid" in p.call).map((p) => ("bid" in p.call ? p.call.bid : null)!);
    const suit = strain === "NT" ? null : STRAIN_SUIT[strain];
    shown.bids++;
    if (ourFirst) {
      if (theyBid) {
        shown.points = strain === "NT" ? 16 : 11;
        if (suit) shown.len[suit] = Math.max(shown.len[suit], 5);
        shown.balanced = strain === "NT";
      } else if (strain === "NT") {
        shown.points = level === 1 ? 16 : level === 2 ? 20.5 : 25;
        shown.balanced = true;
      } else if (level === 1) {
        shown.points = 14;
        shown.len[suit!] = Math.max(shown.len[suit!], suit === "hearts" || suit === "spades" ? 5 : 3);
      } else {
        shown.points = 8;
        shown.len[suit!] = Math.max(shown.len[suit!], 6);
      }
      return;
    }
    if (shown.bids === 1 && partnerBid.length) {
      // A response.
      const raise = suit && partnerBid.some((b) => b.strain === strain);
      const jump = level - Math.min(...partnerBid.map((b) => b.level));
      // What the opening showed: a response is read against it (an invitation makes 23, game 26).
      const opened = readOpening(d, partnerOf(seat));
      const gameLevel = suit === "hearts" || suit === "spades" ? 4 : suit ? 5 : 3;
      if (raise) {
        shown.points = level >= gameLevel ? Math.max(8, 26 - opened) : jump >= 2 || level === gameLevel - 1 ? Math.max(6, 23 - opened) : 7.5;
        shown.len[suit!] = Math.max(shown.len[suit!], level >= 4 ? 4 : 3);
      } else if (strain === "NT") {
        shown.points = level === 1 ? 8 : level === 2 ? Math.max(6, 23 - opened) : Math.max(8, 26 - opened);
        shown.balanced = true;
      } else {
        shown.points = level === 1 ? 9 : 12;
        shown.len[suit!] = Math.max(shown.len[suit!], level === 1 ? 4 : 5);
      }
      return;
    }
    // Later bids: a suit bid again shows length; a jump shows extra.
    if (suit) shown.len[suit] = Math.max(shown.len[suit], shown.len[suit] >= 4 ? 6 : 4);
  });
  return shown;
}

/** The points a player's first bid showed (0 if they haven't bid). */
function readOpening(d: BridgeDeal, seat: number): number {
  const first = d.calls.findIndex((c) => c.seat === seat && "bid" in c.call);
  if (first < 0) return 0;
  const call = d.calls[first]!.call;
  if (!("bid" in call)) return 0;
  const theyBid = d.calls.slice(0, first).some((p) => side(p.seat) !== side(seat) && "bid" in p.call);
  if (theyBid) return call.bid.strain === "NT" ? 16 : 11;
  if (call.bid.strain === "NT") return call.bid.level === 1 ? 16 : 20.5;
  return call.bid.level === 1 ? 14 : 8;
}

/** The call a bot makes. Natural and simple: open 12+, 1NT 15–17, raise with support, bid game with 25 between you. */
export function bridgeBotCall(d: BridgeDeal, level: BridgeLevel): Call {
  const seat = d.turn;
  const hand = d.hands[seat]!;
  const pts = hcp(hand);
  const len = lengths(hand);
  const legal = legalCalls(d);
  const can = (c: Call) => legal.some((x) => sameCall(x, c));
  const { last } = auctionState(d.calls);
  const mine = d.calls.filter((c) => c.seat === seat && "bid" in c.call).length;
  const partnerSeat = partnerOf(seat);
  const partnerBids = d.calls.filter((c) => c.seat === partnerSeat && "bid" in c.call);
  const oppBid = d.calls.some((c) => side(c.seat) !== side(seat) && "bid" in c.call);
  const longest = (suits: Suit[]) => suits.slice().sort((a, b) => len[b] - len[a] || SUITS4.indexOf(b) - SUITS4.indexOf(a))[0]!;
  const cheapest = (strain: Strain): Call | null => {
    for (let lv = 1; lv <= 7; lv++) if (can(bid(lv, strain))) return bid(lv, strain);
    return null;
  };
  const tryBid = (lv: number, strain: Strain): Call | null => (lv <= 7 && can(bid(lv, strain)) ? bid(lv, strain) : null);

  // Our side hasn't bid.
  if (!partnerBids.length && !mine) {
    if (!oppBid) {
      const longSuit = longest(SUITS4);
      if (balanced(hand) && pts >= 15 && pts <= 17) return tryBid(1, "NT") ?? PASS;
      if (balanced(hand) && pts >= 20 && pts <= 21) return tryBid(2, "NT") ?? PASS;
      if (pts >= 12 || (pts >= 11 && len[longSuit] >= 6)) {
        const major = len.spades >= 5 || len.hearts >= 5 ? (len.spades >= len.hearts ? "spades" : "hearts") : null;
        const minor: Suit = len.diamonds > len.clubs || (len.diamonds === 4 && len.clubs === 4) ? "diamonds" : "clubs";
        return tryBid(1, SUIT_STRAIN[major ?? minor]) ?? PASS;
      }
      // Weak two: a good six-card suit, not clubs.
      if (level > 1 && pts >= 6 && pts <= 10 && len[longSuit] === 6 && longSuit !== "clubs") return tryBid(2, SUIT_STRAIN[longSuit]) ?? PASS;
      return PASS;
    }
    // They've opened: overcall with a five-card suit, or 1NT with 15–18 balanced.
    if (balanced(hand) && pts >= 15 && pts <= 18 && can(bid(1, "NT"))) return bid(1, "NT");
    const five = SUITS4.filter((s) => len[s] >= 5);
    if (pts >= 8 && pts <= 16 && five.length) {
      const s = longest(five);
      const c = cheapest(SUIT_STRAIN[s]);
      if (c && "bid" in c && c.bid.level <= (pts >= 11 ? 2 : 1)) return c;
    }
    return PASS;
  }

  // Bidding with a partner who has spoken: aim for the best contract the two hands can make.
  const p = partnerBids.length ? readBids(d, partnerSeat) : { points: 0, len: { clubs: 0, diamonds: 0, hearts: 0, spades: 0 }, balanced: false, bids: 0 };
  const myShown = readBids(d, seat);
  if (mine >= 3 || (!partnerBids.length && mine >= 1 && oppBid)) return PASS;
  // Partner opened and I have nothing: pass (but keep a forcing new suit alive as opener).
  if (!mine && pts < 6 && !(p.points >= 20)) return PASS;
  const fit = (s: Suit) => len[s] + p.len[s];
  const fits = SUITS4.filter((s) => fit(s) >= 8);
  const majorFit = fits.filter((s) => s === "hearts" || s === "spades").sort((a, b) => fit(b) - fit(a))[0];
  const minorFit = fits.filter((s) => s === "clubs" || s === "diamonds").sort((a, b) => fit(b) - fit(a))[0];
  const support = (s: Suit) => (fit(s) >= 8 ? Math.max(0, ...SUITS4.filter((x) => x !== s).map((x) => (len[x] === 0 ? 3 : len[x] === 1 ? 2 : len[x] === 2 ? 1 : 0))) : 0);
  const trumpFit = majorFit ?? minorFit;
  const combined = pts + (trumpFit ? support(trumpFit) : 0) + (p.points || 0);
  // A response not yet clear about strength: when we're the responder, our points are only shown later.
  const goalLevel =
    combined >= 37 ? 7 : combined >= 33 ? 6 : combined >= 29 && !majorFit && minorFit && !(balanced(hand) && p.balanced) ? 5 : combined >= 25 ? (majorFit ? 4 : 3) : combined >= 22 && !mine ? 0 : -1;
  const goalStrain: Strain = (() => {
    if (majorFit) return SUIT_STRAIN[majorFit];
    // A minor fit plays in 3NT short of 29 points (eleven tricks are hard to find).
    if (goalLevel >= 3 && goalLevel !== 5) return "NT";
    if (minorFit) return SUIT_STRAIN[minorFit];
    return "NT";
  })();
  const current = last && side(last.seat) === side(seat) ? last : null;
  const reached = (lv: number, strain: Strain) => current && bidRank(current) >= bidRank({ level: lv, strain });

  if (goalLevel >= 3) {
    const lv = goalStrain === "NT" ? (goalLevel === 4 ? 3 : goalLevel === 5 ? 3 : goalLevel) : goalLevel === 3 ? 4 : goalLevel;
    // Ask with a descriptive bid first when the fit isn't known yet.
    if (!mine && !trumpFit && !p.balanced) {
      const four = (["spades", "hearts"] as Suit[]).filter((s) => len[s] >= 4).sort((a, b) => len[b] - len[a])[0];
      if (four) {
        const c = cheapest(SUIT_STRAIN[four]);
        if (c && "bid" in c && c.bid.level <= 2) return c;
      }
    }
    if (reached(lv, goalStrain)) return PASS;
    return tryBid(lv, goalStrain) ?? PASS;
  }
  // Invitational (22–24): raise once or bid 2NT, and stop there.
  if (goalLevel === 0) {
    if (current && current.level >= 2) return PASS;
    if (trumpFit) return tryBid(3, SUIT_STRAIN[trumpFit]) ?? PASS;
    return tryBid(2, "NT") ?? PASS;
  }
  // A part-score. As the responder: a simple raise, a new suit at the one level, or 1NT.
  if (!mine) {
    if (trumpFit && current) return tryBid(Math.max(2, current.level), SUIT_STRAIN[trumpFit]) ?? PASS;
    const four = SUITS4.filter((s) => len[s] >= 4)
      .map((s) => cheapest(SUIT_STRAIN[s]))
      .filter((c): c is Call => !!c && "bid" in c && c.bid.level === 1);
    if (four.length) return four[0]!;
    return tryBid(1, "NT") ?? PASS;
  }
  // Opener's rebid with a minimum: raise a found fit, rebid a six-card suit, or 1NT; otherwise pass.
  if (myShown.bids === 1 && partnerBids.length === 1) {
    const pb = partnerBids[0]!.call;
    const forcing = "bid" in pb && pb.bid.strain !== "NT" && !SUITS4.some((s) => SUIT_STRAIN[s] === pb.bid.strain && myShown.len[s] > 0);
    if (!forcing) return PASS;
    if (trumpFit && !reached(2, SUIT_STRAIN[trumpFit])) return cheapest(SUIT_STRAIN[trumpFit]) ?? PASS;
    const six = SUITS4.find((s) => len[s] >= 6);
    if (six) return cheapest(SUIT_STRAIN[six]) ?? PASS;
    return tryBid(1, "NT") ?? tryBid(2, "NT") ?? PASS;
  }
  return PASS;
}

/* ---------- Bots: card play ---------- */

/** Is this the highest card of its suit still out (by what's been played and what this player can see)? */
function master(d: BridgeDeal, c: SuitCard, seen: readonly SuitCard[]): boolean {
  const known = [...d.played, ...seen];
  for (let r = high(c) + 1; r <= 14; r++) {
    const rank = r === 14 ? 1 : r;
    if (!known.some((x) => x.suit === c.suit && x.rank === rank)) return false;
  }
  return true;
}

function heuristicPlay(d: BridgeDeal, level: BridgeLevel, rng: Rng): SuitCard {
  const options = bridgePlayable(d);
  if (level === 1 && rng() < 0.2) return options[Math.floor(rng() * options.length)]!;
  const seat = d.turn;
  const trump = trumpSuit(d);
  const c = d.contract!;
  const declaring = side(seat) === side(c.declarer);
  const dummy = dummyOf(d)!;
  // What this player can see: its own hand, and dummy once it's down (declarer sees both).
  const seen = [...d.hands[seat]!, ...(dummyShown(d) || seat === c.declarer || seat === dummy ? d.hands[dummy]! : []), ...(seat === dummy ? d.hands[c.declarer]! : [])];
  const lowOf = (cs: SuitCard[]) => cs.slice().sort((a, b) => (a.suit === trump ? 1 : 0) - (b.suit === trump ? 1 : 0) || high(a) - high(b))[0]!;
  const byHigh = (cs: SuitCard[]) => cs.slice().sort((a, b) => high(b) - high(a));
  if (!d.trick.length) {
    // On lead.
    if (declaring) {
      const ourTrumps = trump ? [...d.hands[c.declarer]!, ...d.hands[dummy]!].filter((x) => x.suit === trump).length : 0;
      const outTrumps = trump ? 13 - ourTrumps - d.played.filter((x) => x.suit === trump).length : 0;
      const myTrumps = options.filter((x) => x.suit === trump);
      if (trump && outTrumps > 0 && myTrumps.length) {
        const top = byHigh(myTrumps)[0]!;
        if (master(d, top, seen) || level < 3) return top;
      }
      const masters = options.filter((x) => x.suit !== trump && master(d, x, seen));
      if (masters.length) return byHigh(masters)[0]!;
      // Lead low from the longest side suit.
      const suits = [...new Set(options.map((x) => x.suit))].filter((s) => s !== trump || options.every((x) => x.suit === trump));
      const longSuit = suits.sort((a, b) => options.filter((x) => x.suit === b).length - options.filter((x) => x.suit === a).length)[0]!;
      return lowOf(options.filter((x) => x.suit === longSuit));
    }
    // Defenders: partner's suit, then top of a sequence, then fourth best of the longest (NT) or a short suit (trumps).
    const partnerSuits = d.calls
      .filter((x) => x.seat === partnerOf(seat) && "bid" in x.call && x.call.bid.strain !== "NT")
      .map((x) => ("bid" in x.call ? STRAIN_SUIT[x.call.bid.strain as "C"] : null)!);
    for (const s of partnerSuits) {
      const inSuit = options.filter((x) => x.suit === s);
      if (inSuit.length) return byHigh(inSuit)[inSuit.length >= 3 ? inSuit.length - 1 : 0]!;
    }
    for (const x of byHigh(options)) {
      if (x.suit === trump || high(x) < 11) continue;
      const next = options.find((y) => y.suit === x.suit && high(y) === high(x) - 1);
      if (next) return x;
    }
    const masters = options.filter((x) => x.suit !== trump && master(d, x, seen));
    if (masters.length && level === 3) return masters[0]!;
    const suits = [...new Set(options.map((x) => x.suit))].filter((s) => s !== trump);
    if (!suits.length) return lowOf(options);
    if (!trump) {
      const longSuit = suits.sort((a, b) => options.filter((x) => x.suit === b).length - options.filter((x) => x.suit === a).length)[0]!;
      const inSuit = byHigh(options.filter((x) => x.suit === longSuit));
      return inSuit[Math.min(3, inSuit.length - 1)]!;
    }
    const shortSuit = suits.sort((a, b) => options.filter((x) => x.suit === a).length - options.filter((x) => x.suit === b).length)[0]!;
    return byHigh(options.filter((x) => x.suit === shortSuit))[0]!;
  }
  const winnerNow = bridgeTrickWinner(d.trick, trump);
  const friendWinning = side(winnerNow) === side(seat);
  const wins = (x: SuitCard) => bridgeTrickWinner([...d.trick, { seat, card: x }], trump) === seat;
  const lastToPlay = d.trick.length === 3;
  if (friendWinning) {
    // Partner has it: play low (unless second hand and partner's card is weak — rare; keep it simple).
    if (lastToPlay || d.trick.length === 2) return lowOf(options);
    const winningCard = d.trick.find((x) => x.seat === winnerNow)!.card;
    if (master(d, winningCard, seen)) return lowOf(options);
  }
  // Second hand low, unless we can win with a master.
  if (d.trick.length === 1 && !friendWinning) {
    const masters = options.filter((x) => wins(x) && master(d, x, seen));
    if (masters.length && level === 3 && masters[0]!.suit !== trump) return masters.sort((a, b) => high(a) - high(b))[0]!;
    if (options.some((x) => x.suit === d.trick[0]!.card.suit)) return lowOf(options);
  }
  const winners = options.filter(wins);
  if (winners.length) return winners.sort((a, b) => (a.suit === trump ? 1 : 0) - (b.suit === trump ? 1 : 0) || high(a) - high(b))[0]!;
  return lowOf(options);
}

/** Suits each seat has shown out of (failed to follow). */
function voids(d: BridgeDeal): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < d.log.length; i += 4) {
    const trick = d.log.slice(i, i + 4);
    const led = trick[0]!.card.suit;
    for (const p of trick.slice(1)) if (p.card.suit !== led) out.add(`${p.seat}${led}`);
  }
  if (d.trick.length) {
    const led = d.trick[0]!.card.suit;
    for (const p of d.trick.slice(1)) if (p.card.suit !== led) out.add(`${p.seat}${led}`);
  }
  return out;
}

/** A deal consistent with what `viewer` knows: unseen cards dealt at random to the unseen hands, respecting voids. */
function sampleDeal(d: BridgeDeal, viewer: number, rng: Rng): BridgeDeal {
  const dummy = dummyOf(d)!;
  const declarer = d.contract!.declarer;
  const known = new Set<number>([viewer]);
  if (dummyShown(d)) known.add(dummy);
  if (viewer === declarer) known.add(dummy);
  const hidden = [0, 1, 2, 3].filter((s) => !known.has(s));
  const pool = hidden.flatMap((s) => d.hands[s]!);
  const v = voids(d);
  for (let attempt = 0; attempt < 30; attempt++) {
    const cards = pool.slice();
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j]!, cards[i]!];
    }
    const hands = d.hands.map((h) => h.slice());
    let at = 0;
    let ok = true;
    for (const s of hidden) {
      hands[s] = cards.slice(at, at + d.hands[s]!.length);
      at += d.hands[s]!.length;
      if (attempt < 29 && hands[s]!.some((c) => v.has(`${s}${c.suit}`))) ok = false;
    }
    if (ok) return { ...d, hands };
  }
  return d;
}

/**
 * The bot's card. Novice and Intermediate play by rule of thumb. The Expert also plays each
 * candidate out on a handful of deals consistent with what it can see, and keeps the card that
 * takes the most tricks on average.
 */
export function bridgeBotPlay(d: BridgeDeal, level: BridgeLevel, rng: Rng): SuitCard {
  const guess = heuristicPlay(d, level, rng);
  const options = bridgePlayable(d);
  if (level < 3 || options.length < 2) return guess;
  // Cards next to each other in a suit are the same card: try one of each.
  const distinct = options.filter((c) => !options.some((o) => o.suit === c.suit && high(o) === high(c) + 1));
  const viewer = controller(d, d.turn);
  const mySide = side(d.turn);
  const samples = Math.max(4, Math.min(10, Math.floor(160 / Math.max(1, d.hands[d.turn]!.length * distinct.length))));
  let best = guess;
  let bestScore = -Infinity;
  const worlds = Array.from({ length: samples }, () => sampleDeal(d, viewer, rng));
  for (const card of distinct) {
    let total = 0;
    for (const w of worlds) {
      let sim = playBridge({ ...w, hands: w.hands.map((h, i) => (i === d.turn ? d.hands[d.turn]! : h)) }, card);
      for (let guard = 0; sim.phase === "play" && guard < 60; guard++) sim = playBridge(sim, heuristicPlay(sim, 2, rng));
      total += sim.tricks[mySide];
    }
    const score = total / worlds.length + (card.id === guess.id ? 0.05 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}
