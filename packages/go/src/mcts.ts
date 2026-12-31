import { BLACK, EMPTY, PASS, groupAt, neighboursOf, pointName, tryPlay } from "./board.ts";
import type { GoPosition, Stone } from "./board.ts";
import { DEFAULT_KOMI, estimateDead, scoreArea } from "./scoring.ts";
import { Sim } from "./sim.ts";
import type { Rng } from "./random.ts";

/**
 * Ourjong's own Go bot: Monte Carlo tree search (UCT with RAVE). From the position, it plays
 * thousands of quick random games to the end, keeps statistics on the moves that won, and grows a
 * tree toward the moves that keep winning. The random games never fill their own eyes and, at
 * Intermediate and Expert, take a capture when one is offered.
 *
 *   Novice        a few hundred games, and it sometimes picks a lesser move
 *   Intermediate  a couple of thousand games (about a second)
 *   Expert        as many games as fit in about 2.5 seconds; it also resigns lost games
 *
 * Bigger boards get the same time, so they play weaker: 9×9 is where the bot is at its best.
 */

export type GoLevel = 1 | 2 | 3;

export interface SearchOptions {
  readonly maxPlayouts: number;
  readonly timeMs: number;
  readonly captureFirst: boolean;
  readonly komi?: number;
  /** Points the side to move may not play here: positional superko (game.ts superkoBanned). */
  readonly banned?: readonly number[];
}

export const LEVEL_SEARCH: Record<GoLevel, Omit<SearchOptions, "komi">> = {
  1: { maxPlayouts: 350, timeMs: 400, captureFirst: false },
  2: { maxPlayouts: 2500, timeMs: 1100, captureFirst: true },
  3: { maxPlayouts: 40000, timeMs: 2500, captureFirst: true },
};

interface Node {
  readonly move: number;
  /** Virtual games from the priors, left out when the visits are reported. */
  prior?: number;
  /** The side that played `move` into this node. */
  readonly player: Stone;
  children: Node[] | null;
  n: number;
  /** Wins for `player`. */
  w: number;
  /** AMAF ("all moves as first") visits and wins. */
  rn: number;
  rw: number;
}

const RAVE_K = 600;
const EXPLORE = 0.25;

function value(child: Node, parentN: number): number {
  const explore = EXPLORE * Math.sqrt(Math.log(parentN + 1) / (child.n + 1));
  // A pass has no AMAF statistics: judge it on its own results, starting low.
  if (child.move === PASS) return (child.n > 0 ? child.w / child.n : 0.3) + explore;
  const q = child.n > 0 ? child.w / child.n : 0.5;
  const r = child.rn > 0 ? child.rw / child.rn : 0.5;
  const beta = Math.sqrt(RAVE_K / (3 * child.n + RAVE_K));
  const mix = (1 - beta) * q + beta * r;
  return mix + explore;
}

/**
 * Children for the side to move in `sim`: every legal move that does not fill its own eye, and a
 * pass. Each starts with a few "virtual" games from simple Go sense, so the search looks at
 * captures and rescues first and wastes little time on self-atari and the first line early on.
 */
function expand(sim: Sim, player: Stone): Node[] {
  const out: Node[] = [];
  const them = player === BLACK ? 2 : 1;
  let empties = 0;
  for (let p = 0; p < sim.n; p++) if (sim.board[p] === 0) empties++;
  const opening = empties > sim.n * 0.75;
  const size = sim.size;
  for (let p = 0; p < sim.n; p++) {
    if (!sim.isLegal(p) || sim.isEye(p, player)) continue;
    let n = 0;
    let w = 0;
    let open = 0;
    let captures = false;
    let saves = false;
    let ownWeak = false;
    for (const q of sim.nb[p]!) {
      const c = sim.board[q];
      if (c === 0) open++;
      else if (c === them) {
        if (!sim.hasLiberty(q, p)) captures = true;
      } else {
        const libs = sim.liberties(q, 3);
        if (libs === 1) saves = true;
        if (libs <= 2) ownWeak = true;
      }
    }
    if (captures) {
      n += 10;
      w += 9;
    } else if (saves && open >= 2) {
      n += 8;
      w += 6;
    } else if (open === 0 || (open === 1 && ownWeak)) {
      // Probably self-atari.
      n += 8;
      w += 1;
    }
    const x = p % size;
    const y = Math.floor(p / size);
    const line = Math.min(x, y, size - 1 - x, size - 1 - y);
    if (opening && line === 0) {
      n += 6;
      w += 1;
    }
    out.push({ move: p, player, children: null, n, w, rn: 0, rw: 0, prior: n });
  }
  out.push({ move: PASS, player, children: null, n: 0, w: 0, rn: 0, rw: 0 });
  return out;
}

export interface SearchResult {
  /** The move with the most visits (PASS included). */
  readonly move: number;
  /** The chance the side to move wins, from the root's visits (0 to 1). */
  readonly winRate: number;
  readonly playouts: number;
  /** Every candidate with its visits and win rate, best first. */
  readonly ranked: readonly { move: number; visits: number; winRate: number }[];
}

export function search(pos: GoPosition, opts: SearchOptions, rng: Rng, now: () => number = () => Date.now()): SearchResult {
  const komi = opts.komi ?? DEFAULT_KOMI;
  const sim = new Sim(pos.size);
  const me = pos.turn;
  const root: Node = { move: PASS, player: me === BLACK ? 2 : 1, children: null, n: 0, w: 0, rn: 0, rw: 0 };
  sim.load(pos);
  root.children = expand(sim, me);
  if (opts.banned?.length) root.children = root.children.filter((c) => !opts.banned!.includes(c.move));
  const firstBy = new Uint8Array(sim.n);
  const deadline = now() + opts.timeMs;
  let playouts = 0;

  while (playouts < opts.maxPlayouts && (playouts % 64 !== 0 || now() < deadline)) {
    sim.load(pos);
    firstBy.fill(0);
    const path: Node[] = [root];
    let node = root;
    // Selection and expansion.
    while (node.children !== null && node.children.length > 0 && sim.passes < 2) {
      let best = node.children[0]!;
      let bestV = -1;
      for (const c of node.children) {
        const v = value(c, node.n);
        if (v > bestV) {
          bestV = v;
          best = c;
        }
      }
      if (best.move !== PASS && !sim.isLegal(best.move)) {
        // Illegal here (ko changes with the path): drop it.
        node.children = node.children.filter((c) => c !== best);
        continue;
      }
      if (best.move !== PASS && firstBy[best.move] === 0) firstBy[best.move] = sim.turn;
      sim.play(best.move);
      node = best;
      path.push(node);
      if (node.n >= 1 && node.children === null && sim.passes < 2) node.children = expand(sim, sim.turn);
    }
    // Simulation.
    const score = sim.passes >= 2 ? sim.areaScore() : sim.playout(rng, opts.captureFirst, firstBy);
    const blackWins = score - komi > 0;
    playouts++;
    // Backpropagation, with AMAF for the siblings along the path.
    for (const visited of path) {
      visited.n++;
      if ((visited.player === BLACK) === blackWins) visited.w++;
      if (visited.children) {
        for (const c of visited.children) {
          if (c.move !== PASS && firstBy[c.move] === c.player) {
            c.rn++;
            if ((c.player === BLACK) === blackWins) c.rw++;
          }
        }
      }
    }
  }

  const ranked = (root.children ?? [])
    .filter((c) => c.n - (c.prior ?? 0) > 0)
    .map((c) => ({ move: c.move, visits: c.n - (c.prior ?? 0), winRate: c.w / c.n }))
    .sort((a, b) => b.visits - a.visits || b.winRate - a.winRate);
  const best = ranked[0] ?? { move: PASS, visits: 0, winRate: 0.5 };
  return { move: best.move, winRate: best.winRate, playouts, ranked };
}

/* ---------- The bot's move ---------- */

export type BotDecision =
  { readonly kind: "move"; readonly point: number; readonly winRate: number } | { readonly kind: "pass"; readonly winRate: number } | { readonly kind: "resign"; readonly winRate: number };

/**
 * What the bot plays. It passes when the opponent has just passed and it is ahead on the count
 * (or nothing useful is left), and Intermediate and Expert resign a hopeless game.
 */
export function botMove(pos: GoPosition, level: GoLevel, rng: Rng, opts: { komi?: number; moveNumber?: number; timeMs?: number; maxPlayouts?: number; banned?: readonly number[] } = {}): BotDecision {
  const komi = opts.komi ?? DEFAULT_KOMI;
  const base = LEVEL_SEARCH[level];
  const result = search(pos, { ...base, timeMs: opts.timeMs ?? base.timeMs, maxPlayouts: opts.maxPlayouts ?? base.maxPlayouts, komi, ...(opts.banned ? { banned: opts.banned } : {}) }, rng);
  const me = pos.turn;

  if (pos.passes >= 1) {
    const count = scoreArea(pos, estimateDead(pos, rng, 120), komi);
    if (count.winner === me) return { kind: "pass", winRate: result.winRate };
  }
  const moveNumber = opts.moveNumber ?? 0;
  if (level >= 2 && result.winRate < 0.04 && result.playouts >= 800 && moveNumber > (pos.size * pos.size) / 3) {
    return { kind: "resign", winRate: result.winRate };
  }

  let pick = result.ranked[0];
  if (level === 1 && result.ranked.length > 1) {
    // The Novice sometimes takes one of the next-best moves.
    const top = result.ranked.filter((r) => r.visits >= result.ranked[0]!.visits * 0.35);
    pick = top[Math.floor(rng() * top.length)];
  }
  // With few playouts (a slow phone, a busy moment) a pass can come out on top by chance. Early
  // in the game, with most of the board open, the bot never passes first: it plays its best move.
  if (pick && pick.move === PASS && pos.passes === 0) {
    let stones = 0;
    for (const v of pos.board) if (v !== EMPTY) stones++;
    const alternative = result.ranked.find((r) => r.move !== PASS);
    if (alternative && stones < pos.board.length / 2) pick = alternative;
  }
  if (!pick || pick.move === PASS) return { kind: "pass", winRate: result.winRate };
  return { kind: "move", point: pick.move, winRate: pick.winRate };
}

/* ---------- The coach ---------- */

export interface CoachAdvice {
  readonly point: number;
  readonly reason: string;
}

/** The coach's move for the side to move, with a one-line reason. Null: nothing better than passing. */
export function coach(pos: GoPosition, rng: Rng, timeMs = 1200, komi = DEFAULT_KOMI, banned: readonly number[] = []): CoachAdvice | null {
  const result = search(pos, { maxPlayouts: 30000, timeMs, captureFirst: true, komi, banned }, rng);
  const best = result.ranked.find((r) => r.move !== PASS);
  if (!best) return null;
  return { point: best.move, reason: explainMove(pos, best.move, best.winRate) };
}

/** Why a move is good, in a few words: a capture, a rescue, an atari, or the search's verdict. */
export function explainMove(pos: GoPosition, point: number, winRate: number): string {
  const r = tryPlay(pos, point);
  if (!r) return "";
  const me = pos.turn;
  const name = pointName(pos.size, point);
  const stones = (n: number) => `${n} stone${n === 1 ? "" : "s"}`;
  if (r.captured.length > 0) return `${name} captures ${stones(r.captured.length)}`;
  const nb = neighboursOf(pos.size);
  for (const q of nb[point]!) {
    if (pos.board[q] !== me) continue;
    const before = groupAt(pos.board, pos.size, q)!;
    if (before.liberties.length === 1) {
      const after = groupAt(r.position.board, pos.size, point)!;
      if (after.liberties.length > 1) return `${name} saves your ${stones(before.stones.length)} in atari`;
    }
  }
  for (const q of nb[point]!) {
    if (r.position.board[q] === 0 || r.position.board[q] === me) continue;
    const g = groupAt(r.position.board, pos.size, q)!;
    if (g.liberties.length === 1) return `${name} puts ${stones(g.stones.length)} in atari`;
  }
  return `${name} looks best: about ${Math.round(winRate * 100)}% for you`;
}
