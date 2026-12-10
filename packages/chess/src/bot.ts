import { BISHOP, BLACK, KING, KNIGHT, PAWN, QUEEN, ROOK, attacked, inCheck, legalMoves, play, squareName, typeOf } from "./rules.ts";
import type { Move, Position } from "./rules.ts";
import type { Rng } from "./random.ts";

/**
 * Ourjong's own chess bot: alpha-beta search with iterative deepening and a capture search at
 * the leaves, over a hand-written evaluation (material, piece placement, the bishop pair, a
 * king that hides in the middlegame and walks out in the endgame).
 *
 *  - Novice (1) looks one move ahead and often picks a good-enough move rather than the best,
 *    so it plays like a person learning: sensible, but it misses things.
 *  - Intermediate (2) looks three half-moves ahead, with a little variety.
 *  - Expert (3) searches as deep as its time allows (about a second).
 */

export type ChessLevel = 1 | 2 | 3;

const VALUE = [0, 100, 320, 330, 500, 900, 0];

// Piece-square bonuses, from white's side, a1 first (rank 1 is the first row of 8).
// prettier-ignore
const PST: Record<number, readonly number[]> = {
  [PAWN]: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10,-20,-20, 10, 10,  5,
     5, -5,-10,  0,  0,-10, -5,  5,
     0,  0,  0, 20, 20,  0,  0,  0,
     5,  5, 10, 25, 25, 10,  5,  5,
    10, 10, 20, 30, 30, 20, 10, 10,
    50, 50, 50, 50, 50, 50, 50, 50,
     0,  0,  0,  0,  0,  0,  0,  0,
  ],
  [KNIGHT]: [
   -50,-40,-30,-30,-30,-30,-40,-50,
   -40,-20,  0,  5,  5,  0,-20,-40,
   -30,  5, 10, 15, 15, 10,  5,-30,
   -30,  0, 15, 20, 20, 15,  0,-30,
   -30,  5, 15, 20, 20, 15,  5,-30,
   -30,  0, 10, 15, 15, 10,  0,-30,
   -40,-20,  0,  0,  0,  0,-20,-40,
   -50,-40,-30,-30,-30,-30,-40,-50,
  ],
  [BISHOP]: [
   -20,-10,-10,-10,-10,-10,-10,-20,
   -10,  5,  0,  0,  0,  0,  5,-10,
   -10, 10, 10, 10, 10, 10, 10,-10,
   -10,  0, 10, 10, 10, 10,  0,-10,
   -10,  5,  5, 10, 10,  5,  5,-10,
   -10,  0,  5, 10, 10,  5,  0,-10,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -20,-10,-10,-10,-10,-10,-10,-20,
  ],
  [ROOK]: [
     0,  0,  0,  5,  5,  0,  0,  0,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     5, 10, 10, 10, 10, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0,
  ],
  [QUEEN]: [
   -20,-10,-10, -5, -5,-10,-10,-20,
   -10,  0,  5,  0,  0,  0,  0,-10,
   -10,  5,  5,  5,  5,  5,  0,-10,
     0,  0,  5,  5,  5,  5,  0, -5,
    -5,  0,  5,  5,  5,  5,  0, -5,
   -10,  0,  5,  5,  5,  5,  0,-10,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -20,-10,-10, -5, -5,-10,-10,-20,
  ],
  [KING]: [
    20, 30, 10,  0,  0, 10, 30, 20,
    20, 20,  0,  0,  0,  0, 20, 20,
   -10,-20,-20,-20,-20,-20,-20,-10,
   -20,-30,-30,-40,-40,-30,-30,-20,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
  ],
};
// prettier-ignore
const KING_END = [
   -50,-30,-30,-30,-30,-30,-30,-50,
   -30,-30,  0,  0,  0,  0,-30,-30,
   -30,-10, 20, 30, 30, 20,-10,-30,
   -30,-10, 30, 40, 40, 30,-10,-30,
   -30,-10, 30, 40, 40, 30,-10,-30,
   -30,-10, 20, 30, 30, 20,-10,-30,
   -30,-20,-10,  0,  0,-10,-20,-30,
   -50,-40,-30,-20,-20,-30,-40,-50,
];

/** The position from the side to move's point of view, in centipawns. */
export function evaluate(pos: Position): number {
  let score = 0;
  let material = 0;
  const bishops = [0, 0];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq]!;
    if (!p || typeOf(p) === KING || typeOf(p) === PAWN) continue;
    material += VALUE[typeOf(p)]!;
  }
  const endgame = material <= 1300;
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq]!;
    if (!p) continue;
    const t = typeOf(p);
    const black = (p & BLACK) !== 0;
    const idx = black ? (7 - (sq >> 3)) * 8 + (sq & 7) : sq;
    const table = t === KING && endgame ? KING_END : PST[t]!;
    const v = VALUE[t]! + table[idx]!;
    score += black ? -v : v;
    if (t === BISHOP) bishops[black ? 1 : 0]!++;
  }
  if (bishops[0]! >= 2) score += 30;
  if (bishops[1]! >= 2) score -= 30;
  return pos.turn === "w" ? score : -score;
}

const MATE = 100000;
const INF = 1 << 30;

class Timeout extends Error {}

interface SearchState {
  nodes: number;
  readonly deadline: number;
  readonly maxNodes: number;
  readonly killers: Move[][];
}

/** Captures first (biggest victim, smallest attacker), promotions, then killers. */
function ordered(moves: Move[], ply: number, s: SearchState, first?: Move): Move[] {
  const killers = s.killers[ply] ?? [];
  const score = (m: Move) => {
    if (first && m.from === first.from && m.to === first.to && m.promotion === first.promotion) return 1e7;
    if (m.captured) return 1e6 + VALUE[typeOf(m.captured)]! * 10 - VALUE[typeOf(m.piece)]!;
    if (m.promotion) return 9e5 + VALUE[m.promotion]!;
    if (killers.some((k) => k.from === m.from && k.to === m.to)) return 8e5;
    return 0;
  };
  return moves.map((m) => ({ m, k: score(m) })).sort((a, b) => b.k - a.k).map((x) => x.m);
}

function tick(s: SearchState) {
  s.nodes++;
  if ((s.nodes & 1023) === 0 && (Date.now() > s.deadline || s.nodes > s.maxNodes)) throw new Timeout();
}

function quiesce(pos: Position, alpha: number, beta: number, s: SearchState, depth = 0): number {
  tick(s);
  const stand = evaluate(pos);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  if (depth > 6) return alpha;
  const moves = ordered(legalMoves(pos).filter((m) => m.captured || m.promotion), 0, s);
  for (const m of moves) {
    const score = -quiesce(play(pos, m), -beta, -alpha, s, depth + 1);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function search(pos: Position, depth: number, alpha: number, beta: number, ply: number, s: SearchState): number {
  tick(s);
  const moves = legalMoves(pos);
  if (moves.length === 0) return inCheck(pos) ? -MATE + ply : 0;
  if (ply > 40) return evaluate(pos); // a long run of checks: stop extending
  if (pos.halfmove >= 100) return 0;
  const checked = inCheck(pos);
  if (depth <= 0 && !checked) return quiesce(pos, alpha, beta, s);
  const next = depth <= 0 ? 0 : depth - 1; // a check extends the search by one
  for (const m of ordered(moves, ply, s)) {
    const score = -search(play(pos, m), next, -beta, -alpha, ply + 1, s);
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
  let moves = legalMoves(pos);
  let best: Scored[] = moves.map((move) => ({ move, score: 0 }));
  for (let depth = 1; depth <= opts.maxDepth; depth++) {
    const scored: Scored[] = [];
    try {
      let alpha = -INF;
      for (const m of moves) {
        // A full window for the first few, so their scores can be compared; after that, only
        // "is it better than the best so far" matters.
        const score = -search(play(pos, m), depth - 1, -INF, scored.length < full ? INF : -alpha + 1, 1, s);
        scored.push({ move: m, score });
        if (score > alpha) alpha = score;
      }
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      // Out of time mid-depth: keep the finished depth, but a better move found already counts.
      const partialBest = scored.sort((a, b) => b.score - a.score)[0];
      if (partialBest && best[0] && partialBest.score > (best.find((b) => b.move === best[0]!.move)?.score ?? -INF)) {
        best = [partialBest, ...best.filter((b) => b.move !== partialBest.move)];
      }
      break;
    }
    best = scored.sort((a, b) => b.score - a.score);
    moves = best.map((x) => x.move);
    if (Math.abs(best[0]!.score) > MATE - 100) break; // a forced mate found
  }
  return best;
}

const LEVEL: Record<ChessLevel, { maxDepth: number; timeMs: number; slack: number; maxNodes: number; fullWindow: number }> = {
  1: { maxDepth: 1, timeMs: 300, slack: 120, maxNodes: 20_000, fullWindow: 99 },
  2: { maxDepth: 3, timeMs: 700, slack: 25, maxNodes: 120_000, fullWindow: 6 },
  3: { maxDepth: 8, timeMs: 1500, slack: 0, maxNodes: 3_000_000, fullWindow: 1 },
};

/**
 * The bot's move. `slack` lets weaker bots pick any move within that many centipawns of the
 * best one, at random, so they don't play the same game every time.
 */
export function botMove(pos: Position, level: ChessLevel, rng: Rng, timeMs?: number): Move | null {
  const cfg = LEVEL[level];
  const scored = rootScores(pos, { maxDepth: cfg.maxDepth, timeMs: timeMs ?? cfg.timeMs, maxNodes: cfg.maxNodes, fullWindow: cfg.fullWindow });
  if (scored.length === 0) return null;
  const top = scored[0]!.score;
  // A mate is always taken, at every level: missing it feels like a bug, not a person.
  if (top > MATE - 100 || cfg.slack === 0) return scored[0]!.move;
  const near = scored.filter((x) => x.score >= top - cfg.slack);
  return near[Math.floor(rng() * near.length)]!.move;
}

/** Whether the bot playing `side` takes a draw offer: only when it stands clearly worse. */
export function acceptsDraw(pos: Position, side: "w" | "b" = pos.turn): boolean {
  const scored = rootScores(pos, { maxDepth: 2, timeMs: 300, fullWindow: 1 });
  const forMover = scored[0]?.score ?? 0;
  const forBot = pos.turn === side ? forMover : -forMover;
  return forBot <= -80;
}

/* ---------- The coach ---------- */

const NAMES = ["", "pawn", "knight", "bishop", "rook", "queen", "king"];

/** A suggestion for the side to move, with a plain reason. */
export function coach(pos: Position, timeMs = 700): { move: Move; reason: string } | null {
  const scored = rootScores(pos, { maxDepth: 8, timeMs, fullWindow: 1 });
  const best = scored[0];
  if (!best) return null;
  return { move: best.move, reason: explain(pos, best.move, best.score) };
}

export function explain(pos: Position, m: Move, score = 0): string {
  const t = typeOf(m.piece);
  const after = play(pos, m);
  const piece = NAMES[t]!;
  const to = squareName(m.to);
  if (score > MATE - 100) return `the ${piece} to ${to} starts a forced mate`;
  if (legalMoves(after).length === 0 && inCheck(after)) return `the ${piece} to ${to} is checkmate`;
  if (m.castle) return "castle: the king goes to safety and a rook joins the game";
  if (m.promotion) return `the pawn promotes to a ${NAMES[m.promotion]} on ${to}`;
  if (m.captured) return `the ${piece} takes the ${NAMES[typeOf(m.captured)]} on ${to}`;
  if (inCheck(after)) return `the ${piece} gives check from ${to}`;
  // Does the moved piece now attack something bigger than itself?
  const them = after.turn;
  let threat = 0;
  for (const reply of legalMoves({ ...after, turn: pos.turn, ep: -1 }).filter((r) => r.from === m.to && r.captured)) {
    threat = Math.max(threat, typeOf(reply.captured));
  }
  if (threat >= QUEEN) return `the ${piece} to ${to} attacks the queen`;
  if (threat && VALUE[threat]! > VALUE[t]!) return `the ${piece} to ${to} attacks the ${NAMES[threat]}`;
  if (attacked(pos.board, m.from, them) && !attacked(after.board, m.to, them)) return `the ${piece} steps out of danger to ${to}`;
  const homeRank = pos.turn === "w" ? 0 : 7;
  if ((t === KNIGHT || t === BISHOP) && m.from >> 3 === homeRank) return `develop the ${piece} to ${to}`;
  if (t === PAWN && [27, 28, 35, 36].includes(m.to)) return `the pawn takes the centre on ${to}`;
  if (t === PAWN && (m.to >> 3 === 6 || m.to >> 3 === 1)) return `push the pawn toward promotion`;
  return `the ${piece} to ${to} is the steadiest move here`;
}
