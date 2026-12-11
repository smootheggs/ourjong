import { BISHOP, GOLD, GOTE, KING, KNIGHT, LANCE, PAWN, ROOK, SILVER, attacked, baseOf, colOf, inCheck, isPromoted, kingSquare, legalMoves, other, play, rowOf, typeOf } from "./rules.ts";
import type { Move, Position, Side } from "./rules.ts";
import type { Rng } from "./random.ts";

/**
 * SlothLynx's shogi bot: alpha-beta search with iterative deepening and a capture search at the
 * leaves, over a hand-written evaluation (material on the board and in hand, promoted pieces, the
 * king's guard of golds and silvers, and attackers near the enemy king).
 *
 *  - Novice (1) looks one move ahead and often settles for a good-enough move.
 *  - Intermediate (2) looks two half-moves ahead, with a little variety.
 *  - Expert (3) searches as deep as its time allows (under two seconds).
 */

export type ShogiLevel = 1 | 2 | 3;

/** Piece values by type (promoted types 9–15). */
// prettier-ignore
export const VALUE = [0, 100, 330, 380, 520, 560, 830, 1000, 0, 560, 560, 560, 560, 0, 1080, 1280];
/** A piece in hand is worth a little more than on the board: it can go anywhere. */
const HAND = [0, 115, 360, 400, 560, 600, 900, 1100];
const MATE = 100_000;
const INF = 1_000_000;

/** The position's score for the side to move. */
export function evaluate(pos: Position): number {
  let score = 0;
  const kings = { b: kingSquare(pos.board, "b"), w: kingSquare(pos.board, "w") };
  for (let sq = 0; sq < 81; sq++) {
    const p = pos.board[sq]!;
    if (!p) continue;
    const t = typeOf(p);
    const side: Side = p & GOTE ? "w" : "b";
    const sign = side === "b" ? 1 : -1;
    let v = VALUE[t]!;
    const own = kings[side];
    const enemy = kings[other(side)];
    const dist = (k: number) => (k < 0 ? 9 : Math.max(Math.abs(rowOf(k) - rowOf(sq)), Math.abs(colOf(k) - colOf(sq))));
    // Golds and silvers next to their own king are its castle.
    if ((t === GOLD || t === SILVER) && dist(own) <= 2) v += 40 - dist(own) * 10;
    // Anything bar the king near the enemy king is an attacker.
    if (t !== KING && dist(enemy) <= 2) v += 30 - dist(enemy) * 8;
    // Pawns: a little for advancing.
    if (t === PAWN) v += (side === "b" ? 6 - rowOf(sq) : rowOf(sq) - 2) * 3;
    score += sign * v;
  }
  for (let t = PAWN; t <= ROOK; t++) score += (pos.hands.b[t]! - pos.hands.w[t]!) * HAND[t]!;
  return pos.turn === "b" ? score : -score;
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

const sameMove = (a: Move | undefined, b: Move) => !!a && a.from === b.from && a.to === b.to && a.promote === b.promote && a.piece === b.piece;

function ordered(moves: Move[], killers: readonly Move[] = []): Move[] {
  const key = (m: Move) =>
    m.captured || m.promote ? 10_000 + VALUE[typeOf(m.captured)]! * 10 - VALUE[typeOf(m.piece)]! / 10 + (m.promote ? 300 : 0) : killers.some((k) => sameMove(k, m)) ? 5_000 : 0;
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
  // No move at all is mate; sooner is worse.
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

const LEVEL: Record<ShogiLevel, { maxDepth: number; timeMs: number; slack: number; maxNodes: number; fullWindow: number }> = {
  1: { maxDepth: 1, timeMs: 300, slack: 150, maxNodes: 30_000, fullWindow: 99 },
  2: { maxDepth: 2, timeMs: 900, slack: 40, maxNodes: 200_000, fullWindow: 6 },
  3: { maxDepth: 6, timeMs: 1800, slack: 0, maxNodes: 2_000_000, fullWindow: 1 },
};

/** The bot's move; weaker bots pick at random among moves within `slack` of the best. */
export function botMove(pos: Position, level: ShogiLevel, rng: Rng, timeMs?: number): Move | null {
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
  return forBot <= -150;
}

/* ---------- The coach ---------- */

export const PIECE_NAMES = ["", "pawn", "lance", "knight", "silver", "gold", "bishop", "rook", "king", "tokin", "promoted lance", "promoted knight", "promoted silver", "", "horse", "dragon"];

/** A suggestion for the side to move, with a plain reason. */
export function coach(pos: Position, timeMs = 900): { move: Move; reason: string } | null {
  const scored = rootScores(pos, { maxDepth: 6, timeMs, fullWindow: 1 });
  const best = scored[0];
  if (!best) return null;
  return { move: best.move, reason: explain(pos, best.move, best.score) };
}

export function explain(pos: Position, m: Move, score = 0): string {
  const t = typeOf(m.piece);
  const piece = PIECE_NAMES[t]!;
  const after = play(pos, m);
  if (score > MATE - 100) return `the ${piece} starts a forced mate`;
  if (legalMoves(after).length === 0) return `the ${piece} mates`;
  if (m.from < 0) {
    if (inCheck(after)) return `drop the ${piece} with check`;
    return `drop the ${piece} from your hand where it does the most work`;
  }
  if (m.captured) return `the ${piece} takes the ${PIECE_NAMES[baseOf(m.captured)]}${m.promote ? " and promotes" : ""} — it goes into your hand`;
  if (m.promote) return `the ${piece} promotes: ${t === BISHOP ? "a horse moves one step straight too" : t === ROOK ? "a dragon moves one step diagonally too" : "it now moves like a gold"}`;
  if (inCheck(after)) return `the ${piece} gives check`;
  const them = other(pos.turn);
  if (attacked(pos.board, m.from, them) && !attacked(after.board, m.to, them) && t !== KING) return `the ${piece} steps out of danger`;
  if (t === PAWN && baseOf(pos.board[m.from]!) === PAWN) {
    const col = colOf(m.from);
    if (col === 2 || col === 6) return "open a diagonal for the bishop";
  }
  if (t === GOLD || t === SILVER || t === KING) return `the ${piece} builds the castle around the king`;
  if (t === ROOK && !isPromoted(m.piece)) return "the rook swings to a better file";
  if (t === LANCE || t === KNIGHT) return `bring the ${piece} into the attack`;
  return `the ${piece} move is the steadiest here`;
}
