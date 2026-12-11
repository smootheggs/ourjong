import { ADVISOR, BLACK, CANNON, CHARIOT, ELEPHANT, GENERAL, HORSE, SOLDIER, attacked, fileOf, inCheck, legalMoves, other, play, rankOf, typeOf } from "./rules.ts";
import type { Move, Position, Side } from "./rules.ts";
import type { Rng } from "./random.ts";

/**
 * SlothLynx's xiangqi bot: alpha-beta search with iterative deepening and a capture search at the
 * leaves, over a hand-written evaluation (material, soldiers that have crossed the river and close
 * in on the palace, horses and cannons in good places, a guarded general).
 *
 *  - Novice (1) looks one move ahead and often settles for a good-enough move.
 *  - Intermediate (2) looks three half-moves ahead, with a little variety.
 *  - Expert (3) searches as deep as its time allows (about a second and a half).
 */

export type XiangqiLevel = 1 | 2 | 3;

export const VALUE = [0, 0, 200, 200, 400, 900, 450, 100];
const MATE = 100_000;
const INF = 1_000_000;

/** A piece's worth where it stands, from its own side's point of view. */
function placed(p: number, sq: number): number {
  const t = typeOf(p);
  const f = fileOf(sq);
  // Ranks counted from the piece's own back rank: 0 at home, 9 at the enemy's back rank.
  const r = p & BLACK ? 9 - rankOf(sq) : rankOf(sq);
  const centre = 4 - Math.abs(f - 4);
  switch (t) {
    case SOLDIER:
      if (r < 5) return 100 + (r === 4 && f % 2 === 0 ? 5 : 0);
      if (r === 9) return 140; // on the last rank it can only go sideways
      return 190 + (r >= 7 && f >= 3 && f <= 5 ? 50 : 0) + (r - 5) * 10 + centre * 4;
    case HORSE:
      return 400 + centre * 8 + (r >= 3 && r <= 7 ? 20 : 0) - (f === 0 || f === 8 ? 25 : 0) - (r === 0 ? 15 : 0);
    case CANNON:
      return 450 + (f === 4 ? 25 : 0) + (r === 2 || r === 0 ? 5 : 0);
    case CHARIOT:
      return 900 + (r >= 5 ? 15 : 0) + (f === 0 || f === 8 ? -10 : 0) + (r === 0 && (f === 0 || f === 8) ? -10 : 0);
    case ADVISOR:
    case ELEPHANT:
      return VALUE[t]!;
    default:
      return 0;
  }
}

/** The position's score for the side to move, in hundredths of a soldier. */
export function evaluate(pos: Position): number {
  let red = 0;
  let black = 0;
  let redDefenders = 0;
  let blackDefenders = 0;
  for (let sq = 0; sq < 90; sq++) {
    const p = pos.board[sq]!;
    if (!p) continue;
    const v = placed(p, sq);
    const t = typeOf(p);
    if (p & BLACK) {
      black += v;
      if (t === ADVISOR || t === ELEPHANT) blackDefenders++;
    } else {
      red += v;
      if (t === ADVISOR || t === ELEPHANT) redDefenders++;
    }
  }
  // A general with no guards left is easy to attack: each missing guard costs a little more.
  red -= (4 - redDefenders) * 15;
  black -= (4 - blackDefenders) * 15;
  const score = red - black;
  return pos.turn === "w" ? score : -score;
}

class Timeout extends Error {}

interface SearchState {
  nodes: number;
  readonly deadline: number;
  readonly maxNodes: number;
  readonly killers: Move[][];
}

function tick(s: SearchState): void {
  s.nodes++;
  if ((s.nodes & 1023) === 0 && (Date.now() > s.deadline || s.nodes > s.maxNodes)) throw new Timeout();
}

const sameMove = (a: Move | undefined, b: Move) => !!a && a.from === b.from && a.to === b.to;

function ordered(moves: Move[], killers: readonly Move[] = []): Move[] {
  const key = (m: Move) => (m.captured ? 10_000 + VALUE[typeOf(m.captured)]! * 10 - VALUE[typeOf(m.piece)]! / 10 : killers.some((k) => sameMove(k, m)) ? 5_000 : 0);
  return moves
    .map((m) => ({ m, k: key(m) }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.m);
}

/** Captures only, until the position is quiet, so the search never stops mid-exchange. */
function quiesce(pos: Position, alpha: number, beta: number, s: SearchState, depth = 0): number {
  tick(s);
  const stand = evaluate(pos);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  if (depth > 8) return alpha;
  for (const m of ordered(legalMoves(pos, true))) {
    const score = -quiesce(play(pos, m), -beta, -alpha, s, depth + 1);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function search(pos: Position, depth: number, alpha: number, beta: number, ply: number, s: SearchState): number {
  tick(s);
  const moves = legalMoves(pos);
  // No move at all loses in xiangqi, check or not; sooner is worse.
  if (moves.length === 0) return -MATE + ply;
  const checked = inCheck(pos);
  if (depth <= 0 && !checked) return quiesce(pos, alpha, beta, s);
  for (const m of ordered(moves, s.killers[ply])) {
    const score = -search(play(pos, m), depth - 1 + (checked && ply < 12 ? 0.5 : 0), -beta, -alpha, ply + 1, s);
    if (score >= beta) {
      if (!m.captured) s.killers[ply] = [m, ...(s.killers[ply] ?? [])].slice(0, 2);
      return beta;
    }
    if (score > alpha) alpha = score;
  }
  return alpha;
}

export interface Scored {
  readonly move: Move;
  readonly score: number;
}

/** Scores every root move to a depth (or as deep as time allows). */
export function rootScores(pos: Position, opts: { maxDepth: number; timeMs: number; maxNodes?: number; fullWindow?: number }): Scored[] {
  const full = opts.fullWindow ?? 6;
  const s: SearchState = { nodes: 0, deadline: Date.now() + opts.timeMs, maxNodes: opts.maxNodes ?? Infinity, killers: [] };
  let moves = ordered(legalMoves(pos));
  let best: Scored[] = moves.map((move) => ({ move, score: 0 }));
  for (let depth = 1; depth <= opts.maxDepth; depth++) {
    const scored: Scored[] = [];
    try {
      let alpha = -INF;
      for (const m of moves) {
        const score = -search(play(pos, m), depth - 1, -INF, scored.length < full ? INF : -alpha + 1, 1, s);
        scored.push({ move: m, score });
        if (score > alpha) alpha = score;
      }
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      const partialBest = scored.sort((a, b) => b.score - a.score)[0];
      if (partialBest && best[0] && depth > 1 && partialBest.score > (best.find((b) => b.move === best[0]!.move)?.score ?? -INF)) {
        best = [partialBest, ...best.filter((b) => b.move !== partialBest.move)];
      }
      break;
    }
    best = scored.sort((a, b) => b.score - a.score);
    moves = best.map((x) => x.move);
    if (Math.abs(best[0]!.score) > MATE - 100) break;
  }
  return best;
}

const LEVEL: Record<XiangqiLevel, { maxDepth: number; timeMs: number; slack: number; maxNodes: number; fullWindow: number }> = {
  1: { maxDepth: 1, timeMs: 300, slack: 140, maxNodes: 30_000, fullWindow: 99 },
  2: { maxDepth: 3, timeMs: 800, slack: 30, maxNodes: 200_000, fullWindow: 6 },
  3: { maxDepth: 8, timeMs: 1500, slack: 0, maxNodes: 3_000_000, fullWindow: 1 },
};

/** The bot's move; weaker bots pick at random among moves within `slack` of the best. */
export function botMove(pos: Position, level: XiangqiLevel, rng: Rng, timeMs?: number): Move | null {
  const cfg = LEVEL[level];
  const scored = rootScores(pos, { maxDepth: cfg.maxDepth, timeMs: timeMs ?? cfg.timeMs, maxNodes: cfg.maxNodes, fullWindow: cfg.fullWindow });
  if (scored.length === 0) return null;
  const top = scored[0]!.score;
  if (top > MATE - 100 || cfg.slack === 0) return scored[0]!.move;
  const near = scored.filter((x) => x.score >= top - cfg.slack);
  return near[Math.floor(rng() * near.length)]!.move;
}

/** Whether the bot playing `side` takes a draw offer: only when it stands clearly worse. */
export function acceptsDraw(pos: Position, side: Side = pos.turn): boolean {
  const scored = rootScores(pos, { maxDepth: 2, timeMs: 300, fullWindow: 1 });
  const forMover = scored[0]?.score ?? 0;
  const forBot = pos.turn === side ? forMover : -forMover;
  return forBot <= -120;
}

/* ---------- The coach ---------- */

export const PIECE_NAMES = ["", "general", "advisor", "elephant", "horse", "chariot", "cannon", "soldier"];

/** A suggestion for the side to move, with a plain reason. */
export function coach(pos: Position, timeMs = 800): { move: Move; reason: string } | null {
  const scored = rootScores(pos, { maxDepth: 8, timeMs, fullWindow: 1 });
  const best = scored[0];
  if (!best) return null;
  return { move: best.move, reason: explain(pos, best.move, best.score) };
}

export function explain(pos: Position, m: Move, score = 0): string {
  const t = typeOf(m.piece);
  const piece = PIECE_NAMES[t]!;
  const after = play(pos, m);
  if (score > MATE - 100) return `the ${piece} starts a forced win`;
  if (legalMoves(after).length === 0) return inCheck(after) ? `the ${piece} delivers checkmate` : `the ${piece} leaves the general no move at all — that wins`;
  if (m.captured) return `the ${piece} takes the ${PIECE_NAMES[typeOf(m.captured)]}`;
  if (inCheck(after)) return `the ${piece} gives check`;
  const me = pos.turn;
  const them = other(me);
  if (attacked(pos.board, m.from, them) && !attacked(after.board, m.to, them) && t !== GENERAL) return `the ${piece} steps out of danger`;
  // Threats made by the moved piece.
  let threat = 0;
  for (const reply of legalMoves({ ...after, turn: me }, true)) if (reply.from === m.to) threat = Math.max(threat, VALUE[typeOf(reply.captured)]!);
  if (threat > VALUE[t]!) return `the ${piece} now attacks a bigger piece`;
  const home = me === "w" ? rankOf(m.from) : 9 - rankOf(m.from);
  const to = me === "w" ? rankOf(m.to) : 9 - rankOf(m.to);
  if (t === CANNON && fileOf(m.to) === 4 && fileOf(m.from) !== 4) return "the central cannon: it aims straight down the middle at the general";
  if (t === HORSE && home === 0) return "bring the horse out: horses need room before they are any use";
  if (t === CHARIOT && home === 0) return "get the chariot into play: it is the strongest piece on the board";
  if (t === SOLDIER && to === 5) return "the soldier crosses the river, and can now move sideways too";
  if (t === ADVISOR || t === ELEPHANT) return `the ${piece} tightens the general's guard`;
  return `the ${piece} move is the steadiest here`;
}
