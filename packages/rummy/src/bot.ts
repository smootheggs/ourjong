import { INITIAL_MELD, checkTurn, commitTurn, drawTile, moveTile, startDraft } from "./game.ts";
import type { BotLevel, Draft, RummyState } from "./game.ts";
import { readSet } from "./sets.ts";
import { COLOURS, MAX_VALUE, MIN_VALUE, isJoker } from "./tiles.ts";
import type { Colour, NumberTile, Tile } from "./tiles.ts";

/**
 * The bots. Each turn a bot looks for sets it can make from its own rack and lays them down; once
 * it has made its first meld it also adds tiles to the sets already on the table.
 *
 *  - Novice (1): sets without jokers, found greedily, and nothing added to the table.
 *  - Intermediate (2): uses jokers, searches for the combination that plays the most tiles, and
 *    adds single tiles to the table's sets.
 *  - Expert (3): searches harder, and borrows a spare tile from a long run or a group of four to
 *    turn a pair in its rack into a set.
 *
 * A bot never cheats: it sees its own rack and the table, nothing else. Its plan is played through
 * the same moves a person makes and checked by `checkTurn`, so a bot can't make an illegal turn.
 */

type Face = string; // "red 7"
const faceOf = (colour: Colour, value: number): Face => `${colour} ${value}`;

interface Candidate {
  readonly faces: readonly Face[];
  readonly jokers: number;
  readonly points: number;
}

/** Every run and group the rack could make on its own, given how many jokers it may use. */
function candidates(counts: ReadonlyMap<Face, number>, jokers: number): Candidate[] {
  const out: Candidate[] = [];
  for (const colour of COLOURS) {
    for (let start = MIN_VALUE; start <= MAX_VALUE - 2; start++) {
      const faces: Face[] = [];
      let missing = 0;
      for (let end = start; end <= MAX_VALUE; end++) {
        const face = faceOf(colour, end);
        if ((counts.get(face) ?? 0) > 0) faces.push(face);
        else missing++;
        if (missing > jokers) break;
        const length = end - start + 1;
        if (length >= 3 && faces.length > 0) {
          out.push({ faces: faces.slice(), jokers: missing, points: (length * (start + end)) / 2 });
        }
      }
    }
  }
  for (let value = MIN_VALUE; value <= MAX_VALUE; value++) {
    const present = COLOURS.filter((c) => (counts.get(faceOf(c, value)) ?? 0) > 0);
    // Every subset of the colours present, filled to three or four with jokers.
    for (let mask = 1; mask < 1 << present.length; mask++) {
      const faces = present.filter((_, i) => mask & (1 << i)).map((c) => faceOf(c, value));
      for (let size = Math.max(3, faces.length); size <= 4; size++) {
        const need = size - faces.length;
        if (need <= jokers) out.push({ faces, jokers: need, points: value * size });
      }
    }
  }
  return out;
}

interface Plan {
  readonly sets: readonly Candidate[];
  readonly tiles: number;
  readonly points: number;
  readonly jokers: number;
}

const EMPTY: Plan = { sets: [], tiles: 0, points: 0, jokers: 0 };

/** Better plans play more tiles, then spend fewer jokers, then are worth more. */
const better = (a: Plan, b: Plan) =>
  a.tiles - a.jokers * 0.5 > b.tiles - b.jokers * 0.5 || (a.tiles - a.jokers * 0.5 === b.tiles - b.jokers * 0.5 && a.points > b.points);

/**
 * The best disjoint choice of sets. `needPoints` > 0 means only plans worth that much count (the
 * first meld). `budget` caps the search; 0 means a single greedy pass.
 */
function bestPlan(rack: readonly Tile[], jokersAllowed: boolean, needPoints: number, budget: number): Plan {
  const counts = new Map<Face, number>();
  for (const t of rack) if (!isJoker(t)) counts.set(faceOf(t.colour, t.value), (counts.get(faceOf(t.colour, t.value)) ?? 0) + 1);
  const jokerCount = jokersAllowed ? rack.filter(isJoker).length : 0;
  const all = candidates(counts, jokerCount).sort((a, b) => b.faces.length + b.jokers - (a.faces.length + a.jokers) || b.points - a.points);

  let best = EMPTY;
  let nodes = 0;
  const fits = (c: Candidate, jokersLeft: number) => c.jokers <= jokersLeft && c.faces.every((f) => (counts.get(f) ?? 0) > 0);
  const take = (c: Candidate, sign: 1 | -1) => c.faces.forEach((f) => counts.set(f, counts.get(f)! - sign));

  const search = (from: number, plan: Plan, jokersLeft: number) => {
    nodes++;
    if (plan.points >= needPoints && better(plan, best)) best = plan;
    if (budget > 0 && nodes > budget) return;
    for (let i = from; i < all.length; i++) {
      const c = all[i]!;
      if (!fits(c, jokersLeft)) continue;
      take(c, 1);
      search(i, { sets: [...plan.sets, c], tiles: plan.tiles + c.faces.length + c.jokers, points: plan.points + c.points, jokers: plan.jokers + c.jokers }, jokersLeft - c.jokers);
      take(c, -1);
      if (budget === 0) return; // greedy: the first fit at each step
      if (budget > 0 && nodes > budget) return;
    }
  };
  search(0, EMPTY, jokerCount);
  return best;
}

/** Puts a plan's sets on the draft, choosing actual tiles for each face. */
function layPlan(state: RummyState, draft: Draft, plan: Plan): Draft {
  let d = draft;
  for (const set of plan.sets) {
    const tiles: Tile[] = [];
    for (const face of set.faces) {
      const tile = d.rack.find((t) => !isJoker(t) && faceOf(t.colour, t.value) === face && !tiles.includes(t));
      if (tile) tiles.push(tile);
    }
    for (let j = 0; j < set.jokers; j++) {
      const joker = d.rack.find((t) => isJoker(t) && !tiles.includes(t));
      if (joker) tiles.push(joker);
    }
    d = putTogether(state, d, tiles);
  }
  return d;
}

/** Moves the tiles into one new set. */
function putTogether(state: RummyState, draft: Draft, tiles: readonly Tile[]): Draft {
  if (tiles.length === 0) return draft;
  const id = `s${draft.nextSetId}`;
  let d = moveTile(state, draft, tiles[0]!.id, { kind: "new" });
  for (const t of tiles.slice(1)) d = moveTile(state, d, t.id, { kind: "set", setId: id });
  return d;
}

/** Adds single rack tiles to the table's sets while any fits. Jokers only go when they'd be the last tiles. */
function layOff(state: RummyState, draft: Draft): Draft {
  let d = draft;
  let moved = true;
  while (moved) {
    moved = false;
    const numbersLeft = d.rack.some((t) => !isJoker(t));
    for (const tile of d.rack) {
      if (isJoker(tile) && numbersLeft) continue;
      const target = d.table.find((s) => readSet(s.tiles).ok && readSet([...s.tiles, tile]).ok);
      if (target) {
        d = moveTile(state, d, tile.id, { kind: "set", setId: target.id });
        moved = true;
        break;
      }
    }
  }
  return d;
}

/** Expert: take a spare tile off the table to finish a pair in the rack. */
function borrow(state: RummyState, draft: Draft): Draft {
  let d = draft;
  for (let guard = 0; guard < 20; guard++) {
    let done = false;
    const rack = d.rack.filter((t): t is NumberTile => !isJoker(t));
    outer: for (const set of d.table) {
      if (set.tiles.length < 4 || !readSet(set.tiles).ok) continue;
      for (const spare of set.tiles) {
        if (isJoker(spare)) continue;
        const rest = set.tiles.filter((t) => t.id !== spare.id);
        if (!readSet(rest).ok) continue;
        for (let i = 0; i < rack.length; i++) {
          for (let j = i + 1; j < rack.length; j++) {
            const trio = [rack[i]!, rack[j]!, spare];
            if (!readSet(trio).ok) continue;
            const id = `s${d.nextSetId}`;
            d = moveTile(state, d, spare.id, { kind: "new" });
            d = moveTile(state, d, rack[i]!.id, { kind: "set", setId: id });
            d = moveTile(state, d, rack[j]!.id, { kind: "set", setId: id });
            done = true;
            break outer;
          }
        }
      }
    }
    if (!done) break;
  }
  return d;
}

/**
 * Intermediate and expert, once melded: the whole-table rethink. Every tile on the table plus the
 * rack is pooled, and the search looks for a way to lay out ALL the table's tiles again as valid
 * sets while using as many rack tiles as it can. Bounded by `budget` search steps; null when it
 * finds nothing better than `toBeat` rack tiles.
 */
function rethink(state: RummyState, budget: number, toBeat: number): Draft | null {
  const seat = state.seats[state.turn]!;
  const tableTiles = state.table.flatMap((s) => s.tiles);
  const fromTable = new Map<Face, number>(); // table copies still to be placed again
  const fromRack = new Map<Face, number>(); // rack copies still free
  const bump = (m: Map<Face, number>, f: Face) => m.set(f, (m.get(f) ?? 0) + 1);
  for (const t of tableTiles) if (!isJoker(t)) bump(fromTable, faceOf(t.colour, t.value));
  for (const t of seat.rack) if (!isJoker(t)) bump(fromRack, faceOf(t.colour, t.value));
  let tableJokers = tableTiles.filter(isJoker).length;
  let rackJokers = seat.rack.filter(isJoker).length;

  const have = new Map<Face, number>();
  for (const m of [fromTable, fromRack]) for (const [f, k] of m) have.set(f, (have.get(f) ?? 0) + k);
  const all = candidates(have, tableJokers + rackJokers);
  const byFace = new Map<Face, Candidate[]>();
  for (const c of all) for (const f of c.faces) (byFace.get(f) ?? byFace.set(f, []).get(f)!).push(c);
  const withJoker = all.filter((c) => c.jokers > 0);
  const tableFaces = [...fromTable.keys()];

  const free = (f: Face) => (fromTable.get(f) ?? 0) + (fromRack.get(f) ?? 0);
  const fits = (c: Candidate) => c.jokers <= tableJokers + rackJokers && c.faces.every((f) => free(f) > 0);

  /** Places a candidate, table copies first; returns how to undo it. */
  const place = (c: Candidate): (() => void) => {
    const undo: (() => void)[] = [];
    for (const f of c.faces) {
      const m = (fromTable.get(f) ?? 0) > 0 ? fromTable : fromRack;
      m.set(f, m.get(f)! - 1);
      undo.push(() => m.set(f, m.get(f)! + 1));
    }
    const tj = Math.min(c.jokers, tableJokers);
    tableJokers -= tj;
    rackJokers -= c.jokers - tj;
    undo.push(() => {
      tableJokers += tj;
      rackJokers += c.jokers - tj;
    });
    return () => undo.forEach((u) => u());
  };

  let best: { sets: Candidate[]; rackUsed: number } | null = null;
  let nodes = 0;
  const search = (sets: Candidate[], rackUsed: number) => {
    if (++nodes > budget) return;
    const required = tableFaces.find((f) => (fromTable.get(f) ?? 0) > 0);
    if (required === undefined && tableJokers === 0) {
      // Every table tile is placed again. Top up with whole sets from what's left of the rack.
      const extra: Candidate[] = [];
      const undos: (() => void)[] = [];
      let more = 0;
      for (const c of all) {
        if (fits(c) && c.faces.every((f) => (fromRack.get(f) ?? 0) > 0) && c.jokers <= rackJokers) {
          undos.push(place(c));
          extra.push(c);
          more += c.faces.length + c.jokers;
        }
      }
      undos.reverse().forEach((u) => u());
      if (rackUsed + more > toBeat && (best === null || rackUsed + more > best.rackUsed)) best = { sets: [...sets, ...extra], rackUsed: rackUsed + more };
      return;
    }
    const options = required !== undefined ? (byFace.get(required) ?? []) : withJoker;
    for (const c of options) {
      if (!fits(c)) continue;
      const rackBefore = [...c.faces].filter((f) => (fromTable.get(f) ?? 0) === 0).length;
      const rackJokersBefore = rackJokers;
      const undo = place(c);
      const used = rackBefore + (rackJokersBefore - rackJokers);
      search([...sets, c], rackUsed + used);
      undo();
      if (nodes > budget) return;
    }
  };
  search([], 0);
  const found = best as { sets: Candidate[]; rackUsed: number } | null;
  return found ? draftFromSets(state, found.sets) : null;
}

/** Builds a draft that lays out exactly these sets, table tiles first, keeping ids of untouched sets. */
function draftFromSets(state: RummyState, sets: readonly Candidate[]): Draft {
  const seat = state.seats[state.turn]!;
  const tablePool = state.table.flatMap((s) => s.tiles).slice();
  const rackPool = seat.rack.slice();
  const takeFace = (face: Face): Tile | undefined => {
    const from = (pool: Tile[]) => {
      const i = pool.findIndex((t) => !isJoker(t) && faceOf(t.colour, t.value) === face);
      return i >= 0 ? pool.splice(i, 1)[0] : undefined;
    };
    return from(tablePool) ?? from(rackPool);
  };
  const takeJoker = (): Tile | undefined => {
    const from = (pool: Tile[]) => {
      const i = pool.findIndex(isJoker);
      return i >= 0 ? pool.splice(i, 1)[0] : undefined;
    };
    return from(tablePool) ?? from(rackPool);
  };
  let nextSetId = state.nextSetId;
  const table = sets.map((c) => {
    const tiles = [...c.faces.map(takeFace), ...Array.from({ length: c.jokers }, takeJoker)].filter((t): t is Tile => t !== undefined);
    const old = state.table.find((s) => s.tiles.length === tiles.length && s.tiles.every((t) => tiles.some((u) => u.id === t.id)));
    return { id: old ? old.id : `s${nextSetId++}`, tiles };
  });
  return { table, rack: rackPool, nextSetId };
}

const BUDGET: Record<BotLevel, number> = { 1: 0, 2: 3_000, 3: 25_000 };
const RETHINK: Record<BotLevel, number> = { 1: 0, 2: 1_500, 3: 12_000 };

/**
 * The bot's move for the seat on turn: a finished draft to commit, or null to draw a tile.
 */
export function botTurn(state: RummyState, level: BotLevel): Draft | null {
  const seat = state.seats[state.turn]!;
  let draft = startDraft(state);
  const plan = bestPlan(seat.rack, level >= 2, seat.melded ? 0 : INITIAL_MELD, BUDGET[level]);
  if (!seat.melded && plan.points < INITIAL_MELD) return null;
  draft = layPlan(state, draft, plan);
  if (seat.melded && level >= 2) {
    draft = layOff(state, draft);
    if (level >= 3) draft = layOff(state, borrow(state, draft));
  }
  const check = checkTurn(state, draft);
  const simple = check.ok ? draft : null;
  if (seat.melded && level >= 2) {
    const played = simple ? seat.rack.length - simple.rack.length : 0;
    const bigger = rethink(state, RETHINK[level], played);
    if (bigger && checkTurn(state, bigger).ok) return bigger;
  }
  return simple;
}

/** Plays whole turns for every bot seat until a person is on turn or the round ends. For tests and simulations. */
export function runBots(state: RummyState, maxTurns = 2_000): RummyState {
  let s = state;
  for (let i = 0; i < maxTurns && !s.end; i++) {
    const seat = s.seats[s.turn]!;
    if (!seat.bot) break;
    const draft = botTurn(s, seat.bot);
    s = draft ? commitTurn(s, draft) : drawTile(s);
  }
  return s;
}
