import { BLACK, EMPTY, WHITE, groupAt, neighboursOf } from "./board.ts";
import type { GoPosition, Stone } from "./board.ts";
import { Sim } from "./sim.ts";
import type { Rng } from "./random.ts";

/**
 * Counting the board (終局) with area scoring (Chinese rules): each side scores its stones on the
 * board plus the empty points only it surrounds, and White adds komi. Dead stones are taken off
 * first, so the points under them count for the side that surrounds them.
 */

export const DEFAULT_KOMI = 7.5;

export interface GoScore {
  readonly blackStones: number;
  readonly whiteStones: number;
  readonly blackTerritory: number;
  readonly whiteTerritory: number;
  readonly komi: number;
  readonly black: number;
  readonly white: number;
  /** null only for a jigo (a tie, possible with a whole-number komi). */
  readonly winner: Stone | null;
  readonly margin: number;
  /** Who each point counts for after the dead stones come off: EMPTY (dame), BLACK or WHITE. */
  readonly owner: Uint8Array;
}

export function scoreArea(pos: GoPosition, dead: ReadonlySet<number>, komi = DEFAULT_KOMI): GoScore {
  const size = pos.size;
  const board = pos.board.slice();
  for (const p of dead) board[p] = EMPTY;
  const nb = neighboursOf(size);
  const owner = new Uint8Array(board.length);
  const seen = new Uint8Array(board.length);
  let blackStones = 0;
  let whiteStones = 0;
  let blackTerritory = 0;
  let whiteTerritory = 0;
  for (let p = 0; p < board.length; p++) {
    if (board[p] === BLACK) {
      blackStones++;
      owner[p] = BLACK;
    } else if (board[p] === WHITE) {
      whiteStones++;
      owner[p] = WHITE;
    } else if (!seen[p]) {
      // An empty region: whose stones border it?
      const region = [p];
      seen[p] = 1;
      let b = false;
      let w = false;
      for (let i = 0; i < region.length; i++) {
        for (const q of nb[region[i]!]!) {
          const c = board[q];
          if (c === EMPTY) {
            if (!seen[q]) {
              seen[q] = 1;
              region.push(q);
            }
          } else if (c === BLACK) b = true;
          else w = true;
        }
      }
      const who = b && !w ? BLACK : w && !b ? WHITE : EMPTY;
      for (const q of region) owner[q] = who;
      if (who === BLACK) blackTerritory += region.length;
      else if (who === WHITE) whiteTerritory += region.length;
    }
  }
  const black = blackStones + blackTerritory;
  const white = whiteStones + whiteTerritory + komi;
  const margin = Math.abs(black - white);
  return {
    blackStones,
    whiteStones,
    blackTerritory,
    whiteTerritory,
    komi,
    black,
    white,
    winner: black > white ? BLACK : white > black ? WHITE : null,
    margin,
    owner,
  };
}

/**
 * Who each point probably belongs to, from random playouts of the rest of the game: for each
 * point, the share of playouts Black ended up owning it (0 to 1).
 */
export function ownership(pos: GoPosition, playouts: number, rng: Rng): Float32Array {
  const sim = new Sim(pos.size);
  const black = new Float32Array(pos.board.length);
  for (let i = 0; i < playouts; i++) {
    sim.load({ ...pos, passes: 0 });
    sim.playout(rng, true);
    for (let p = 0; p < sim.n; p++) {
      const c = sim.board[p];
      if (c === BLACK) black[p]!++;
      else if (c === EMPTY) {
        let b = false;
        let w = false;
        for (const q of sim.nb[p]!) {
          if (sim.board[q] === BLACK) b = true;
          else if (sim.board[q] === WHITE) w = true;
        }
        if (b && !w) black[p]!++;
        else if (b && w) black[p]! += 0.5;
      }
    }
  }
  for (let p = 0; p < black.length; p++) black[p]! /= playouts;
  return black;
}

/**
 * The stones that are probably dead at the end of the game: whole groups whose points end up
 * owned by the other side in most playouts. The players can change this before they agree.
 */
export function estimateDead(pos: GoPosition, rng: Rng, playouts = 240): Set<number> {
  const own = ownership(pos, playouts, rng);
  const dead = new Set<number>();
  const done = new Uint8Array(pos.board.length);
  for (let p = 0; p < pos.board.length; p++) {
    if (pos.board[p] === EMPTY || done[p]) continue;
    const g = groupAt(pos.board, pos.size, p)!;
    let share = 0;
    for (const s of g.stones) {
      done[s] = 1;
      share += g.colour === BLACK ? own[s]! : 1 - own[s]!;
    }
    if (share / g.stones.length < 0.3) for (const s of g.stones) dead.add(s);
  }
  return dead;
}

/** Marks or unmarks the whole group at `p` as dead (tapping a group while counting). */
export function toggleDead(pos: GoPosition, dead: ReadonlySet<number>, p: number): Set<number> {
  const next = new Set(dead);
  const g = groupAt(pos.board, pos.size, p);
  if (!g) return next;
  const isDead = dead.has(p);
  for (const s of g.stones) {
    if (isDead) next.delete(s);
    else next.add(s);
  }
  return next;
}
