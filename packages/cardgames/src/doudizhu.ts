import { isJoker, makeDeck, shuffle } from "@ourjong/cards";
import type { Card, Rng } from "@ourjong/cards";

/**
 * Dou Dizhu (斗地主), "fight the landlord": three players, 54 cards (with both jokers), seventeen
 * each and three left for the landlord. Players bid 1, 2 or 3 in turn, once each (3 ends it); the
 * highest becomes the landlord, takes the three cards and plays alone against the other two. If
 * everyone passes, the cards are dealt again.
 *
 * Cards rank 3 4 5 6 7 8 9 10 J Q K A 2, small joker, big joker; suits don't matter. The landlord
 * leads any combination; each player must beat it with the same kind and size, higher, or pass.
 * When the other two pass, whoever played last leads afresh. Combinations: single, pair, triple,
 * triple with a single or a pair, a straight of five or more (3 to A), three or more pairs in a
 * row, two or more triples in a row (with as many singles or pairs), four with two singles or two
 * pairs, a bomb (four of a kind, beats anything but a bigger bomb) and the rocket (both jokers,
 * beats everything). First out wins for their side.
 *
 * The stake is the winning bid, doubled for every bomb or rocket played, and doubled for a spring
 * (the landlord wins before either peasant plays a card, or a peasant wins with the landlord having
 * played just one hand). The landlord wins or loses twice the stake; each peasant once.
 */
export type ComboKind = "single" | "pair" | "triple" | "triple1" | "triple2" | "straight" | "pairs" | "plane" | "plane1" | "plane2" | "four2" | "four22" | "bomb" | "rocket";

export interface Combo {
  readonly kind: ComboKind;
  /** The value that decides between combos of the same kind: the top of a chain, the triple, the four. */
  readonly rank: number;
  /** Units in a chain (cards in a straight, pairs, triples); 1 otherwise. */
  readonly length: number;
}

/** 3..13 as is, ace 14, two 15, small joker 16, big joker 17. */
export function value(c: Card): number {
  if (isJoker(c)) return c.joker === "black" ? 16 : 17;
  return c.rank === 1 ? 14 : c.rank === 2 ? 15 : c.rank;
}
export const VALUE_NAME: Record<number, string> = { 11: "J", 12: "Q", 13: "K", 14: "A", 15: "2", 16: "small joker", 17: "big joker" };
export const valueName = (v: number) => VALUE_NAME[v] ?? String(v);

export const sortDdz = (cards: readonly Card[]) => cards.slice().sort((a, b) => value(b) - value(a) || a.id - b.id);

function counts(cards: readonly Card[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const c of cards) m.set(value(c), (m.get(value(c)) ?? 0) + 1);
  return m;
}

/** Runs of consecutive values (no 2s or jokers) where each value has at least `need` cards. */
function chains(m: Map<number, number>, need: number): number[][] {
  const out: number[][] = [];
  let run: number[] = [];
  for (let v = 3; v <= 14; v++) {
    if ((m.get(v) ?? 0) >= need) run.push(v);
    else {
      if (run.length) out.push(run);
      run = [];
    }
  }
  if (run.length) out.push(run);
  return out;
}

/** What these cards make as one play, or null. */
export function classify(cards: readonly Card[]): Combo | null {
  const n = cards.length;
  if (!n) return null;
  const m = counts(cards);
  const vals = [...m.keys()].sort((a, b) => a - b);
  const cs = vals.map((v) => m.get(v)!);
  if (n === 2 && m.get(16) === 1 && m.get(17) === 1) return { kind: "rocket", rank: 17, length: 1 };
  if (vals.length === 1) {
    const v = vals[0]!;
    if (n === 1) return { kind: "single", rank: v, length: 1 };
    if (n === 2 && v < 16) return { kind: "pair", rank: v, length: 1 };
    if (n === 3) return { kind: "triple", rank: v, length: 1 };
    if (n === 4) return { kind: "bomb", rank: v, length: 1 };
    return null;
  }
  if (n === 4 && cs.includes(3)) return { kind: "triple1", rank: vals[cs.indexOf(3)]!, length: 1 };
  if (n === 5 && cs.includes(3) && cs.includes(2) && !(m.get(16) && m.get(17))) return { kind: "triple2", rank: vals[cs.indexOf(3)]!, length: 1 };
  const consecutive = vals.every((v, i) => i === 0 || v === vals[i - 1]! + 1) && vals[vals.length - 1]! <= 14;
  if (consecutive && cs.every((c) => c === 1) && n >= 5) return { kind: "straight", rank: vals[vals.length - 1]!, length: n };
  if (consecutive && cs.every((c) => c === 2) && vals.length >= 3) return { kind: "pairs", rank: vals[vals.length - 1]!, length: vals.length };
  // Planes: the longest (then highest) run of triples that accounts for the cards.
  for (const run of chains(m, 3).sort((a, b) => b.length - a.length || b[b.length - 1]! - a[a.length - 1]!)) {
    for (let len = run.length; len >= 2; len--)
      for (let start = run.length - len; start >= 0; start--) {
        const body = run.slice(start, start + len);
        const rank = body[body.length - 1]!;
        const rest = new Map(m);
        body.forEach((v) => rest.set(v, rest.get(v)! - 3));
        const left = [...rest.values()].reduce((a, b) => a + b, 0);
        if (left === 0) return { kind: "plane", rank, length: len };
        if (n === 4 * len) return { kind: "plane1", rank, length: len };
        if (n === 5 * len && [...rest.entries()].every(([v, c]) => c % 2 === 0 && v < 16)) return { kind: "plane2", rank, length: len };
      }
  }
  const four = vals.find((v) => m.get(v) === 4);
  if (four !== undefined) {
    if (n === 6) return { kind: "four2", rank: four, length: 1 };
    if (n === 8 && vals.filter((v) => v !== four).every((v) => m.get(v) === 2 || m.get(v) === 4)) return { kind: "four22", rank: four, length: 1 };
  }
  return null;
}

export function beats(play: Combo, target: Combo | null): boolean {
  if (!target) return true;
  if (play.kind === "rocket") return true;
  if (target.kind === "rocket") return false;
  if (play.kind === "bomb") return target.kind !== "bomb" || play.rank > target.rank;
  return play.kind === target.kind && play.length === target.length && play.rank > target.rank;
}

export interface DdzPlay {
  readonly seat: number;
  readonly cards: readonly Card[];
  readonly combo: Combo;
}

export interface DdzDeal {
  readonly hands: readonly (readonly Card[])[];
  readonly kitty: readonly Card[];
  readonly phase: "bid" | "play" | "done" | "redeal";
  /** Who bids first (and leads the bidding round). */
  readonly first: number;
  readonly bids: readonly (number | null)[];
  readonly landlord: number | null;
  readonly stake: number;
  readonly turn: number;
  /** The play to beat, and who made it. Null: a fresh lead. */
  readonly current: DdzPlay | null;
  readonly passes: number;
  readonly history: readonly ({ readonly seat: number; readonly pass: true } | DdzPlay)[];
  readonly bombs: number;
  /** How many plays each seat has made. */
  readonly plays: readonly number[];
  readonly winner: number | null;
}

export function dealDdz(first: number, rng: Rng): DdzDeal {
  const deck = shuffle(makeDeck({ jokers: 2 }), rng);
  const hands = [0, 1, 2].map((p) => sortDdz(deck.slice(p * 17, p * 17 + 17)));
  return {
    hands,
    kitty: deck.slice(51),
    phase: "bid",
    first,
    bids: [null, null, null],
    landlord: null,
    stake: 0,
    turn: first,
    current: null,
    passes: 0,
    history: [],
    bombs: 0,
    plays: [0, 0, 0],
    winner: null,
  };
}

/** Bid 0 to pass, or 1–3 above the best so far. */
export function bidDdz(d: DdzDeal, amount: number): DdzDeal {
  if (d.phase !== "bid") throw new Error("Not bidding");
  const best = Math.max(0, ...d.bids.map((b) => b ?? 0));
  if (amount !== 0 && (amount <= best || amount > 3)) throw new Error("Bid higher");
  const bids = d.bids.map((b, i) => (i === d.turn ? amount : b));
  const done = amount === 3 || bids.every((b) => b !== null);
  if (!done) return { ...d, bids, turn: (d.turn + 1) % 3 };
  const top = Math.max(...bids.map((b) => b ?? 0));
  if (top === 0) return { ...d, bids, phase: "redeal" };
  const landlord = bids.indexOf(top);
  const hands = d.hands.map((h, i) => (i === landlord ? sortDdz([...h, ...d.kitty]) : h));
  return { ...d, bids, hands, landlord, stake: top, phase: "play", turn: landlord };
}

export function canPass(d: DdzDeal): boolean {
  return d.phase === "play" && d.current !== null;
}

/** Why a play isn't allowed, or null if it is. */
export function checkPlay(d: DdzDeal, cards: readonly Card[]): string | null {
  if (d.phase !== "play") return "Not playing now";
  const hand = d.hands[d.turn]!;
  if (new Set(cards.map((c) => c.id)).size !== cards.length) return "The same card twice";
  if (!cards.every((c) => hand.some((h) => h.id === c.id))) return "Those cards aren't yours";
  const combo = classify(cards);
  if (!combo) return "That isn't a combination";
  if (!beats(combo, d.current?.combo ?? null)) return "That doesn't beat it";
  return null;
}

export function playDdz(d: DdzDeal, cards: readonly Card[]): DdzDeal {
  const why = checkPlay(d, cards);
  if (why) throw new Error(why);
  const combo = classify(cards)!;
  const ids = new Set(cards.map((c) => c.id));
  const hands = d.hands.map((h, i) => (i === d.turn ? h.filter((c) => !ids.has(c.id)) : h));
  const play: DdzPlay = { seat: d.turn, cards: sortDdz(cards), combo };
  const bombs = d.bombs + (combo.kind === "bomb" || combo.kind === "rocket" ? 1 : 0);
  const plays = d.plays.map((n, i) => (i === d.turn ? n + 1 : n));
  const base = { ...d, hands, current: play, passes: 0, history: [...d.history, play], bombs, plays };
  if (!hands[d.turn]!.length) return { ...base, phase: "done", winner: d.turn };
  return { ...base, turn: (d.turn + 1) % 3 };
}

export function passDdz(d: DdzDeal): DdzDeal {
  if (!canPass(d)) throw new Error("You lead: play something");
  const passes = d.passes + 1;
  const history = [...d.history, { seat: d.turn, pass: true as const }];
  // Both others passed: the last player leads afresh.
  if (passes === 2) return { ...d, passes: 0, current: null, history, turn: d.current!.seat };
  return { ...d, passes, history, turn: (d.turn + 1) % 3 };
}

export interface DdzResult {
  readonly landlordWon: boolean;
  readonly spring: boolean;
  readonly unit: number;
  /** Each seat's score for the deal. */
  readonly delta: readonly number[];
}

export function ddzResult(d: DdzDeal): DdzResult {
  const lord = d.landlord!;
  const landlordWon = d.winner === lord;
  const peasantsPlayed = d.plays.some((n, i) => i !== lord && n > 0);
  const spring = landlordWon ? !peasantsPlayed : d.plays[lord] === 1;
  const unit = d.stake * 2 ** d.bombs * (spring ? 2 : 1);
  const delta = [0, 1, 2].map((i) => (i === lord ? (landlordWon ? 2 : -2) : landlordWon ? -1 : 1) * unit);
  return { landlordWon, spring, unit, delta };
}

/* ---------- Bots ---------- */

export type DdzLevel = 1 | 2 | 3;

/** Every play a hand can make (kickers chosen from the lowest spare cards). */
export function allPlays(hand: readonly Card[]): Card[][] {
  const byValue = new Map<number, Card[]>();
  for (const c of sortDdz(hand).reverse()) byValue.set(value(c), [...(byValue.get(value(c)) ?? []), c]);
  const m = new Map([...byValue].map(([v, cs]) => [v, cs.length]));
  const take = (v: number, k: number) => byValue.get(v)!.slice(0, k);
  const out: Card[][] = [];
  const vals = [...byValue.keys()].sort((a, b) => a - b);
  for (const v of vals) {
    const c = m.get(v)!;
    out.push(take(v, 1));
    if (c >= 2 && v < 16) out.push(take(v, 2));
    if (c >= 3) out.push(take(v, 3));
    if (c === 4) out.push(take(v, 4));
  }
  if (m.get(16) && m.get(17)) out.push([...take(16, 1), ...take(17, 1)]);
  const kickers = (exclude: number[], k: number, size: 1 | 2): Card[] | null => {
    const spare = vals.filter((v) => !exclude.includes(v) && m.get(v)! >= size && m.get(v)! < 4 && !(size === 2 && v >= 16));
    if (spare.length < k) return null;
    return spare.slice(0, k).flatMap((v) => take(v, size));
  };
  for (const v of vals) {
    if (m.get(v)! >= 3) {
      const k1 = kickers([v], 1, 1);
      if (k1) out.push([...take(v, 3), ...k1]);
      const k2 = kickers([v], 1, 2);
      if (k2) out.push([...take(v, 3), ...k2]);
    }
    if (m.get(v) === 4) {
      const k1 = kickers([v], 2, 1);
      if (k1) out.push([...take(v, 4), ...k1]);
    }
  }
  for (const [need, min] of [
    [1, 5],
    [2, 3],
    [3, 2],
  ] as const)
    for (const run of chains(m, need))
      for (let len = min; len <= run.length; len++)
        for (let s = 0; s + len <= run.length; s++) {
          const body = run.slice(s, s + len);
          const cards = body.flatMap((v) => take(v, need));
          out.push(cards);
          if (need === 3) {
            const k1 = kickers(body, len, 1);
            if (k1) out.push([...cards, ...k1]);
            const k2 = kickers(body, len, 2);
            if (k2) out.push([...cards, ...k2]);
          }
        }
  return out.filter((p) => classify(p) !== null);
}

/** Roughly how many turns a hand needs to go out (fewer is better): a greedy split into combinations. */
export function handTurns(hand: readonly Card[]): number {
  let rest = hand.slice();
  let turns = 0;
  const removeBest = () => {
    // Prefer long chains, then triples with kickers, then pairs and singles.
    const plays = allPlays(rest).filter((p) => {
      const k = classify(p)!.kind;
      return k !== "bomb" && k !== "rocket" && k !== "four2";
    });
    if (!plays.length) return false;
    const best = plays.sort((a, b) => b.length - a.length || value(a[0]!) - value(b[0]!))[0]!;
    const ids = new Set(best.map((c) => c.id));
    rest = rest.filter((c) => !ids.has(c.id));
    turns++;
    return true;
  };
  const m = counts(rest);
  // Bombs and the rocket stand alone (and are worth keeping).
  for (const [v, c] of m)
    if (c === 4) {
      rest = rest.filter((x) => value(x) !== v);
      turns += 0.5;
    }
  if (m.get(16) && m.get(17)) {
    rest = rest.filter((x) => value(x) < 16);
    turns += 0.5;
  }
  while (rest.length && removeBest());
  // High cards cost less: they win their turn back.
  const highs = hand.filter((c) => value(c) >= 15).length;
  return turns - highs * 0.3;
}

export function ddzBotBid(d: DdzDeal, level: DdzLevel): number {
  const hand = d.hands[d.turn]!;
  const best = Math.max(0, ...d.bids.map((b) => b ?? 0));
  const m = counts(hand);
  let strength = 0;
  strength += (m.get(17) ?? 0) * 4 + (m.get(16) ?? 0) * 3 + (m.get(15) ?? 0) * 2 + (m.get(14) ?? 0) * 0.5;
  for (const c of m.values()) if (c === 4) strength += 5;
  strength += Math.max(0, 10 - handTurns(hand)) * 0.8;
  const want = level === 1 ? strength / 4 : strength / 4.5;
  const bid = want >= 3 ? 3 : want >= 2 ? 2 : want >= 1.4 ? 1 : 0;
  return bid > best ? bid : 0;
}

/** The bot's play: null to pass. */
export function ddzBotPlay(d: DdzDeal, level: DdzLevel, rng: Rng): Card[] | null {
  const me = d.turn;
  const hand = d.hands[me]!;
  const lord = d.landlord!;
  const target = d.current?.combo ?? null;
  const options = allPlays(hand).filter((p) => beats(classify(p)!, target));
  // Going out wins: do it.
  const out = options.find((p) => p.length === hand.length);
  if (out) return out;
  if (!options.length) return null;
  if (level === 1) {
    if (target && rng() < 0.25) return null;
    return options.sort((a, b) => classify(a)!.rank - classify(b)!.rank)[Math.floor(rng() * Math.min(3, options.length))]!;
  }
  const isBomb = (p: Card[]) => ["bomb", "rocket"].includes(classify(p)!.kind);
  const enemyNearOut = [0, 1, 2].some((s) => (me === lord ? s !== lord : s === lord) && d.hands[s]!.length <= 2);
  if (target) {
    // A partner (the other peasant) is winning: let it run unless the landlord is about to go out.
    const partnerWinning = me !== lord && d.current!.seat !== lord;
    if (partnerWinning && !(d.hands[lord]!.length <= 2 && level === 3)) return null;
    const candidates = options.filter((p) => !isBomb(p) || enemyNearOut || (level === 3 && handTurns(hand.filter((c) => !p.some((x) => x.id === c.id))) <= 1));
    if (!candidates.length) return null;
    // The play that leaves the easiest hand; ties go to the lowest.
    const score = (p: Card[]) => handTurns(hand.filter((c) => !p.some((x) => x.id === c.id))) * 10 + classify(p)!.rank * 0.3 + (isBomb(p) ? 20 : 0);
    const best = candidates.sort((a, b) => score(a) - score(b))[0]!;
    // Don't throw a two or a joker at a small single early unless it helps.
    if (level === 3 && classify(best)!.kind === "single" && value(best[0]!) >= 15 && hand.length > 6 && !enemyNearOut && target.rank < 12) return null;
    return best;
  }
  // Leading: the play that leaves the easiest hand, shedding low cards first.
  const leads = options.filter((p) => !isBomb(p));
  const pool = leads.length ? leads : options;
  const score = (p: Card[]) => {
    const after = handTurns(hand.filter((c) => !p.some((x) => x.id === c.id)));
    // When an enemy is down to one card, don't lead a single.
    const risky = enemyNearOut && classify(p)!.kind === "single" && value(p[0]!) < 15 ? 30 : 0;
    return after * 10 + classify(p)!.rank * 0.5 - p.length * 0.6 + risky;
  };
  return pool.sort((a, b) => score(a) - score(b))[0]!;
}
