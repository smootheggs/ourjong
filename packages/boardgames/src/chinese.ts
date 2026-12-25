import type { Rng } from "./random.ts";

/**
 * Chinese Checkers (跳棋): a six-pointed star of 121 holes. Two, three, four or six players each
 * start with ten marbles in one point of the star and race them to the point opposite. A turn
 * moves one marble: one step to an empty neighbouring hole, or a chain of hops, each over one
 * neighbouring marble (anyone's) into the empty hole just past it, as many hops as you like.
 *
 * With "long hops" (the Super variant) a hop may also jump a marble further away, when the holes
 * before and after it are empty and equally many: you land as far past it as you started before.
 *
 * Winning: the first player to fill the point opposite. A marble of the point's own player that
 * never left (a spoiler, sitting at home) counts as filled, so nobody can block a win by staying.
 *
 * Holes are numbered 0–120, row by row from the top point. Each has `x2` (the column in half
 * steps, 0 at the centre line) and `row` (0–16). Games are plain data and never change.
 */

/** The star's six points, clockwise from the top. */
export type Camp = 0 | 1 | 2 | 3 | 4 | 5;
export const CAMP_NAMES = ["top", "upper right", "lower right", "bottom", "lower left", "upper left"] as const;

export interface Hole {
  readonly x2: number;
  readonly row: number;
  /** Axial coordinates, for distances and directions. */
  readonly q: number;
  readonly r: number;
  /** The point it belongs to, or null for the centre. */
  readonly camp: Camp | null;
}

const ROW_LENGTHS = [1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1];

function campOf(x2: number, row: number): Camp | null {
  const n = ROW_LENGTHS[row]!;
  const i = (x2 + n - 1) / 2;
  if (row <= 3) return 0;
  if (row >= 13) return 3;
  if (row <= 7) {
    const k = 4 - (row - 4);
    if (i < k) return 5;
    if (i >= n - k) return 1;
  }
  if (row >= 9) {
    const k = row - 8;
    if (i < k) return 4;
    if (i >= n - k) return 2;
  }
  return null;
}

export const HOLES: readonly Hole[] = (() => {
  const out: Hole[] = [];
  ROW_LENGTHS.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      const x2 = 2 * i - (n - 1);
      out.push({ x2, row, q: (x2 - row) / 2, r: row, camp: campOf(x2, row) });
    }
  });
  return out;
})();

const INDEX = new Map<string, number>(HOLES.map((h, i) => [`${h.q},${h.r}`, i]));
const at = (q: number, r: number): number => INDEX.get(`${q},${r}`) ?? -1;
/** The six directions, in axial steps. */
const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [-1, 1],
  [0, -1],
  [1, -1],
];

/** The holes next to each hole. */
export const NEIGHBOURS: readonly number[][] = HOLES.map((h) => DIRS.map(([dq, dr]) => at(h.q + dq, h.r + dr)).filter((i) => i >= 0));

/** The holes of each point, and its tip (the hole furthest out). */
export const CAMP_HOLES: readonly number[][] = [0, 1, 2, 3, 4, 5].map((c) => HOLES.flatMap((h, i) => (h.camp === c ? [i] : [])));
const CENTRE = at(-4, 8);
/** Each point's tip: its hole furthest from the centre. */
const TIPS: readonly number[] = CAMP_HOLES.map((holes) => holes.reduce((best, h) => (hexDistance(h, CENTRE) > hexDistance(best, CENTRE) ? h : best), holes[0]!));

export const opposite = (c: Camp): Camp => ((c + 3) % 6) as Camp;

export function hexDistance(a: number, b: number): number {
  const A = HOLES[a]!;
  const B = HOLES[b]!;
  const dq = A.q - B.q;
  const dr = A.r - B.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** Which points the players start in, for each number of players (the first is the one at the bottom). */
export const SEATING: Readonly<Record<2 | 3 | 4 | 6, readonly Camp[]>> = { 2: [3, 0], 3: [3, 5, 1], 4: [3, 4, 0, 1], 6: [3, 4, 5, 0, 1, 2] };
export const PLAYER_COUNTS = [2, 3, 4, 6] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];

export interface CCPlayer {
  readonly name: string;
  /** 0 for a person; 1–3 for a bot's strength. */
  readonly bot: 0 | 1 | 2 | 3;
  readonly camp: Camp;
}

export interface CCGame {
  readonly players: readonly CCPlayer[];
  /** Each hole: the index of the player whose marble is there, or −1. */
  readonly board: readonly number[];
  readonly turn: number;
  /** Moves played so far (all players). */
  readonly moves: number;
  /** The last move: the holes it passed through, start to finish. */
  readonly last: readonly number[] | null;
  readonly longHops: boolean;
  /** The winner, once there is one; null for a game ended by the move limit with a tie. */
  readonly winner: number | null;
  readonly over: boolean;
}

/** After this many moves per player the game stops, and the most marbles home wins. */
export const MOVE_LIMIT_PER_PLAYER = 150;

export function newGame(players: readonly { name: string; bot: 0 | 1 | 2 | 3 }[], longHops = false): CCGame {
  const n = players.length as PlayerCount;
  const seating = SEATING[n];
  if (!seating) throw new Error("Chinese Checkers needs 2, 3, 4 or 6 players");
  const board = HOLES.map(() => -1);
  const ps = players.map((p, i) => ({ ...p, camp: seating[i]! }));
  ps.forEach((p, i) => CAMP_HOLES[p.camp]!.forEach((h) => (board[h] = i)));
  return { players: ps, board, turn: 0, moves: 0, last: null, longHops, winner: null, over: false };
}

/* ---------- Moves ---------- */

/** One move: the holes from start to finish (two for a step; more for a chain of hops). */
export type CCMove = readonly number[];

const stepFrom = (cell: number, d: readonly [number, number], k: number) => at(HOLES[cell]!.q + d[0] * k, HOLES[cell]!.r + d[1] * k);

/** Where one hop from `cell` can land (over one marble), on `board` (where `cell` counts as empty). */
function hopsFrom(board: readonly number[], cell: number, from: number, longHops: boolean): number[] {
  const out: number[] = [];
  const empty = (i: number) => i >= 0 && (board[i] === -1 || i === from);
  for (const d of DIRS) {
    const maxK = longHops ? 8 : 1;
    for (let k = 1; k <= maxK; k++) {
      const pivot = stepFrom(cell, d, k);
      if (pivot < 0) break;
      if (empty(pivot)) continue; // keep looking further along for the marble to hop
      // `pivot` holds a marble k holes away: the k − 1 holes after it must be empty, and the landing too.
      let clear = true;
      for (let j = k + 1; j < 2 * k; j++) {
        const c = stepFrom(cell, d, j);
        if (!empty(c)) {
          clear = false;
          break;
        }
      }
      const land = stepFrom(cell, d, 2 * k);
      if (clear && empty(land) && land !== cell) out.push(land);
      break; // only the first marble along a line can be hopped
    }
  }
  return out;
}

/** Every move for the marble in `cell`: steps, and the shortest chain of hops to each hole it can reach. */
export function movesFrom(g: CCGame, cell: number): CCMove[] {
  const out: CCMove[] = [];
  for (const n of NEIGHBOURS[cell]!) if (g.board[n] === -1) out.push([cell, n]);
  // Hops: breadth first, so each hole is reached by its shortest chain.
  const prev = new Map<number, number>([[cell, -1]]);
  const queue = [cell];
  while (queue.length) {
    const c = queue.shift()!;
    for (const land of hopsFrom(g.board, c, cell, g.longHops)) {
      if (prev.has(land)) continue;
      prev.set(land, c);
      queue.push(land);
      const path = [land];
      for (let p = c; p !== -1; p = prev.get(p)!) path.unshift(p);
      out.push(path);
    }
  }
  return out;
}

export function legalMoves(g: CCGame, player = g.turn): CCMove[] {
  if (g.over) return [];
  const out: CCMove[] = [];
  g.board.forEach((p, cell) => {
    if (p === player) out.push(...movesFrom(g, cell));
  });
  return out;
}

/** Whether `path` is a legal move for the player to move (a step, or a chain of hops). */
export function isLegal(g: CCGame, path: readonly number[]): boolean {
  if (g.over || path.length < 2 || path.some((c) => !Number.isInteger(c) || c < 0 || c >= HOLES.length)) return false;
  const from = path[0]!;
  if (g.board[from] !== g.turn) return false;
  const to = path[path.length - 1]!;
  if (g.board[to] !== -1) return false;
  if (path.length === 2 && NEIGHBOURS[from]!.includes(to)) return true;
  // A chain of hops, each legal from where it starts, never landing twice in the same hole.
  const seen = new Set<number>([from]);
  for (let i = 1; i < path.length; i++) {
    const land = path[i]!;
    if (seen.has(land) || !hopsFrom(g.board, path[i - 1]!, from, g.longHops).includes(land)) return false;
    seen.add(land);
  }
  return true;
}

/** Marbles of `player` in the point opposite their own (home). */
export function homeCount(g: CCGame, player: number): number {
  return CAMP_HOLES[opposite(g.players[player]!.camp)]!.filter((h) => g.board[h] === player).length;
}

/** The point opposite is full: with `player`'s marbles, or a spoiler that never left home. */
export function hasWon(g: CCGame, player: number): boolean {
  const target = opposite(g.players[player]!.camp);
  let mine = 0;
  for (const h of CAMP_HOLES[target]!) {
    const who = g.board[h]!;
    if (who === player) mine++;
    else if (who === -1) return false;
    else if (g.players[who]!.camp !== target) return false;
  }
  return mine > 0;
}

/** Plays `path` (unchecked: callers check with isLegal). The turn passes on, skipping anyone stuck. */
export function play(g: CCGame, path: readonly number[]): CCGame {
  const board = [...g.board];
  const from = path[0]!;
  const to = path[path.length - 1]!;
  board[to] = board[from]!;
  board[from] = -1;
  const after: CCGame = { ...g, board, last: [...path], moves: g.moves + 1 };
  if (hasWon(after, g.turn)) return { ...after, winner: g.turn, over: true };
  return advance(after);
}

/** The next player who can move; the game ends at the move limit, or when nobody can move. */
function advance(g: CCGame): CCGame {
  const n = g.players.length;
  if (g.moves >= MOVE_LIMIT_PER_PLAYER * n) return endByCount(g);
  for (let k = 1; k <= n; k++) {
    const next = (g.turn + k) % n;
    if (legalMoves({ ...g, turn: next }).length > 0) return { ...g, turn: next };
  }
  return endByCount(g);
}

function endByCount(g: CCGame): CCGame {
  const scores = g.players.map((_, i) => homeCount(g, i) * 1000 - distanceLeft(g, i));
  const best = Math.max(...scores);
  const top = scores.flatMap((s, i) => (s === best ? [i] : []));
  return { ...g, over: true, winner: top.length === 1 ? top[0]! : null };
}

/** How far `player`'s marbles still have to go: each one's distance to the far tip. */
export function distanceLeft(g: CCGame, player: number): number {
  const tip = TIPS[opposite(g.players[player]!.camp)]!;
  let sum = 0;
  g.board.forEach((p, cell) => {
    if (p === player) sum += hexDistance(cell, tip);
  });
  return sum;
}

/* ---------- The bot ---------- */

/**
 * How good a move is for its player: the distance gained towards the far tip, a bonus for a
 * marble arriving in the far point (and a cost for one leaving it), and (strength 3) the best
 * follow-up move from there, so it builds ladders for itself. Rear marbles move first on ties.
 */
function moveValue(g: CCGame, path: CCMove, player: number, depth: number): number {
  const target = opposite(g.players[player]!.camp);
  const tip = TIPS[target]!;
  const from = path[0]!;
  const to = path[path.length - 1]!;
  const gain = hexDistance(from, tip) - hexDistance(to, tip);
  const inTarget = (c: number) => HOLES[c]!.camp === target;
  let v = gain + (inTarget(to) && !inTarget(from) ? 2 : 0) - (inTarget(from) && !inTarget(to) ? 3 : 0);
  // Leaving home matters: a marble still in its own point is a straggler to bring out.
  if (HOLES[from]!.camp === g.players[player]!.camp) v += 0.6;
  v += hexDistance(from, tip) * 0.03;
  if (depth > 0) {
    const board = [...g.board];
    board[to] = board[from]!;
    board[from] = -1;
    const next: CCGame = { ...g, board };
    let best = 0;
    for (const m of legalMoves(next, player)) best = Math.max(best, moveValue(next, m, player, depth - 1));
    v += best * 0.7;
  }
  return v;
}

/** A bot's move: strength 1 plays loosely, 2 greedily, 3 looks one move of its own further. */
export function botMove(g: CCGame, rng: Rng, strength: 1 | 2 | 3 = 2): CCMove | null {
  const moves = legalMoves(g);
  if (moves.length === 0) return null;
  const player = g.turn;
  const scored = moves.map((m) => ({ m, v: moveValue(g, m, player, strength === 3 ? 1 : 0) + rng() * (strength === 1 ? 2.5 : 0.01) }));
  scored.sort((a, b) => b.v - a.v);
  return scored[0]!.m;
}

/** A coach's pick for the player to move (the strongest bot's move). */
export const hintMove = (g: CCGame, rng: Rng): CCMove | null => botMove(g, rng, 3);
