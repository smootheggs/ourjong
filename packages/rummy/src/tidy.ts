import type { Draft, RummyState, TableSet } from "./game.ts";
import { arrangeSet, isValidSet } from "./sets.ts";
import { COLOURS, MAX_VALUE, isJoker } from "./tiles.ts";
import type { Colour, NumberTile, Tile } from "./tiles.ts";

/**
 * Tidying the table: the tiles that don't make sets yet are sorted into sets that do, using as
 * little of the rest of the table as it can.
 *
 *  - Loose tiles that belong together come together (a 7 here and two 7s there make a group).
 *  - A tile dropped into the middle of a run splits it: a 6 into 4 5 6 7 8 gives 4 5 6 and 6 7 8.
 *  - A loose tile joins a valid set it fits (a 9 next to 6 7 8 makes 6 7 8 9), and sets on the
 *    table are taken apart and rebuilt when that's what it takes.
 *
 * Before a player's first meld the sets that were already on the table are left alone (the rules
 * don't let them be touched yet). Only the table changes: nothing goes back to a rack.
 */

/** A search budget: the number of choices tried before giving up. */
const BUDGET = 60_000;

interface Pool {
  /** Numbered tiles by "colour value". */
  readonly byFace: Map<string, NumberTile[]>;
  jokers: Tile[];
  left: number;
}

const face = (colour: Colour, value: number) => `${colour} ${value}`;

function poolOf(tiles: readonly Tile[]): Pool {
  const byFace = new Map<string, NumberTile[]>();
  const jokers: Tile[] = [];
  for (const t of tiles) {
    if (isJoker(t)) jokers.push(t);
    else byFace.set(face(t.colour, t.value), [...(byFace.get(face(t.colour, t.value)) ?? []), t]);
  }
  return { byFace, jokers, left: tiles.filter((t) => !isJoker(t)).length };
}

/** The lowest numbered tile still in the pool (by value, then colour). */
function lowest(pool: Pool): NumberTile | null {
  for (let v = 1; v <= MAX_VALUE; v++)
    for (const c of COLOURS) {
      const list = pool.byFace.get(face(c, v));
      if (list && list.length) return list[list.length - 1]!;
    }
  return null;
}

const take = (pool: Pool, colour: Colour, value: number): NumberTile => {
  const list = pool.byFace.get(face(colour, value))!;
  pool.left--;
  return list.pop()!;
};
const give = (pool: Pool, t: NumberTile) => {
  pool.byFace.get(face(t.colour, t.value))!.push(t);
  pool.left++;
};
const has = (pool: Pool, colour: Colour, value: number) => (pool.byFace.get(face(colour, value))?.length ?? 0) > 0;

/** Every set the lowest tile could be part of, built from what's in the pool. Calls `use` with each (tiles taken out), then puts them back. */
function eachSetWith(pool: Pool, t: NumberTile, use: (set: Tile[]) => boolean): boolean {
  // Runs that start at t (with jokers in front of it, or in the gaps) — no joker first.
  for (let before = 0; before <= pool.jokers.length; before++) {
    if (t.value - before < 1) break;
    const jokersUsed: Tile[] = pool.jokers.splice(pool.jokers.length - before, before);
    const run: Tile[] = [...jokersUsed];
    const taken: NumberTile[] = [take(pool, t.colour, t.value)];
    run.push(taken[0]!);
    const gapJokers: Tile[] = [];
    let stop = false;
    // Each length from three up is tried before the run grows by one.
    for (let v = t.value + 1; v <= MAX_VALUE + 1 && !stop; v++) {
      if (run.length >= 3 && use(run.slice())) {
        taken.forEach((x) => give(pool, x));
        pool.jokers.push(...gapJokers, ...jokersUsed);
        return true;
      }
      if (v > MAX_VALUE) break;
      if (has(pool, t.colour, v)) {
        const x = take(pool, t.colour, v);
        taken.push(x);
        run.push(x);
      } else if (pool.jokers.length) {
        const j = pool.jokers.pop()!;
        gapJokers.push(j);
        run.push(j);
      } else stop = true;
    }
    taken.forEach((x) => give(pool, x));
    pool.jokers.push(...gapJokers, ...jokersUsed);
  }
  // Groups with t: other colours of the same value, filled to three or four with jokers.
  const others = COLOURS.filter((c) => c !== t.colour && has(pool, c, t.value));
  const first = take(pool, t.colour, t.value);
  for (let mask = 0; mask < 1 << others.length; mask++) {
    const colours = others.filter((_, i) => mask & (1 << i));
    for (let jokers = 0; jokers <= Math.min(2, pool.jokers.length); jokers++) {
      const size = 1 + colours.length + jokers;
      if (size < 3 || size > 4) continue;
      const tiles: NumberTile[] = colours.map((c) => take(pool, c, t.value));
      const js = pool.jokers.splice(pool.jokers.length - jokers, jokers);
      const ok = use([first, ...tiles, ...js]);
      tiles.forEach((x) => give(pool, x));
      pool.jokers.push(...js);
      if (ok) {
        give(pool, first);
        return true;
      }
    }
  }
  give(pool, first);
  return false;
}

/**
 * Splits the tiles into valid sets, every tile used. Spare jokers join a set they fit. Null when
 * there's no way (or the search runs out of budget).
 */
export function partitionTiles(tiles: readonly Tile[], budget = BUDGET): Tile[][] | null {
  const pool = poolOf(tiles);
  if (pool.left === 0) return tiles.length ? null : [];
  const chosen: Tile[][] = [];
  let nodes = 0;
  let found: Tile[][] | null = null;
  const solve = (): boolean => {
    if (++nodes > budget) return false;
    const t = lowest(pool);
    if (!t) {
      const sets = chosen.map((s) => s.slice());
      // Spare jokers: into any set that stays valid with them.
      for (const j of pool.jokers) {
        const home = sets.find((s) => isValidSet([...s, j]));
        if (!home) return false;
        home.push(j);
      }
      found = sets;
      return true;
    }
    return eachSetWith(pool, t, (set) => {
      chosen.push(set);
      const ok = solve();
      chosen.pop();
      return ok;
    });
  };
  solve();
  return found;
}

/**
 * As many tiles as possible in valid sets; the rest are left over. Used when the tiles can't all
 * be placed: it still brings together what can be.
 */
export function bestCover(tiles: readonly Tile[], budget = BUDGET): { sets: Tile[][]; rest: Tile[] } {
  const pool = poolOf(tiles);
  const chosen: Tile[][] = [];
  const skipped: Tile[] = [];
  let best: { sets: Tile[][]; rest: Tile[] } = { sets: [], rest: tiles.slice() };
  let nodes = 0;
  const solve = () => {
    if (++nodes > budget) return;
    const t = lowest(pool);
    if (!t) {
      const rest = [...skipped, ...pool.jokers];
      if (rest.length < best.rest.length) best = { sets: chosen.map((s) => s.slice()), rest };
      return;
    }
    // Can't beat the best even if everything else fits.
    if (skipped.length >= best.rest.length) return;
    eachSetWith(pool, t, (set) => {
      chosen.push(set);
      solve();
      chosen.pop();
      return best.rest.length === 0;
    });
    if (best.rest.length === 0) return;
    // Or leave this tile out.
    const x = take(pool, t.colour, t.value);
    skipped.push(x);
    solve();
    skipped.pop();
    give(pool, x);
  };
  solve();
  return best;
}

export type TidyOutcome = "tidied" | "partial" | "nothing" | "stuck";

export interface TidyResult {
  readonly draft: Draft;
  readonly outcome: TidyOutcome;
  /** Tiles still not in a set afterwards. */
  readonly loose: number;
}

const sameIds = (a: readonly Tile[], b: readonly Tile[]) => a.length === b.length && a.every((t) => b.some((u) => u.id === t.id));

/** Puts new sets in place of old ones, keeping each old set's id where most of its tiles went. */
function replaceSets(draft: Draft, removed: readonly TableSet[], made: readonly (readonly Tile[])[]): Draft {
  let nextSetId = draft.nextSetId;
  const freeIds = removed.map((s) => s.id);
  const ids = made.map((tiles) => {
    let bestId: string | null = null;
    let bestOverlap = 0;
    for (const id of freeIds) {
      const old = removed.find((s) => s.id === id)!;
      const overlap = tiles.filter((t) => old.tiles.some((u) => u.id === t.id)).length;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestId = id;
      }
    }
    if (bestId) freeIds.splice(freeIds.indexOf(bestId), 1);
    return bestId ?? `s${nextSetId++}`;
  });
  const gone = new Set(removed.map((s) => s.id));
  // New sets go where the first removed set was, so the table doesn't jump about.
  const at = draft.table.findIndex((s) => gone.has(s.id));
  const kept = draft.table.filter((s) => !gone.has(s.id));
  const fresh = made.map((tiles, i) => ({ id: ids[i]!, tiles: arrangeSet(tiles) }));
  const insertAt = Math.max(0, Math.min(kept.length, draft.table.slice(0, at).filter((s) => !gone.has(s.id)).length));
  return { ...draft, table: [...kept.slice(0, insertAt), ...fresh, ...kept.slice(insertAt)], nextSetId };
}

/** Could a loose tile join or touch this set? Used to try the nearest sets first. */
function touches(set: readonly Tile[], loose: readonly Tile[]): number {
  const nums = set.filter((t): t is NumberTile => !isJoker(t));
  if (!nums.length) return 0;
  const sameColour = nums.every((t) => t.colour === nums[0]!.colour);
  let score = 0;
  for (const t of loose) {
    if (isJoker(t)) continue;
    if (nums.every((n) => n.value === t.value)) score += 2;
    if (sameColour && t.colour === nums[0]!.colour) {
      const lo = Math.min(...nums.map((n) => n.value));
      const hi = Math.max(...nums.map((n) => n.value));
      if (t.value >= lo - 2 && t.value <= hi + 2) score += 3;
    }
  }
  return score;
}

/** The table tidied: see the notes at the top of this file. */
export function tidyTable(state: RummyState, draft: Draft): TidyResult {
  const melded = state.seats[state.turn]!.melded;
  const frozen = (s: TableSet) => !melded && state.table.some((old) => sameIds(old.tiles, s.tiles));
  const open = draft.table.filter((s) => !frozen(s));
  const broken = open.filter((s) => !isValidSet(s.tiles));
  if (!broken.length) return { draft, outcome: "nothing", loose: 0 };
  const loose = broken.flatMap((s) => s.tiles);

  // First the loose tiles alone, then with the sets nearest them, then with every open set.
  const valid = open.filter((s) => isValidSet(s.tiles));
  const near = valid
    .map((s) => ({ s, score: touches(s.tiles, loose) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.s);
  const tries: TableSet[][] = [[]];
  near.slice(0, 6).forEach((s) => tries.push([s]));
  for (let i = 0; i < Math.min(near.length, 5); i++) for (let j = i + 1; j < Math.min(near.length, 5); j++) tries.push([near[i]!, near[j]!]);
  if (near.length > 2) tries.push(near);
  if (valid.length > near.length) tries.push(valid);
  for (const extra of tries) {
    const parts = partitionTiles([...loose, ...extra.flatMap((s) => s.tiles)], extra.length > 2 ? BUDGET * 2 : BUDGET);
    if (parts) return { draft: replaceSets(draft, [...broken, ...extra], parts), outcome: "tidied", loose: 0 };
  }
  // Not everything fits: bring together what does, and leave the rest in one set to finish by hand.
  const { sets, rest } = bestCover(loose);
  if (!sets.length) return { draft, outcome: "stuck", loose: loose.length };
  return { draft: replaceSets(draft, broken, rest.length ? [...sets, rest] : sets), outcome: "partial", loose: rest.length };
}

/**
 * After a tile lands in a set: if the set is no longer valid but its own tiles make two or more
 * valid sets, split it that way (a 6 dropped into 4 5 6 7 8 gives 4 5 6 and 6 7 8). Otherwise the
 * draft comes back unchanged.
 */
export function splitIfPossible(draft: Draft, setId: string): Draft {
  const set = draft.table.find((s) => s.id === setId);
  if (!set || set.tiles.length < 6 || isValidSet(set.tiles)) return draft;
  const parts = partitionTiles(set.tiles, 5000);
  if (!parts || parts.length < 2) return draft;
  return replaceSets(draft, [set], parts);
}
