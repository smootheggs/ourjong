import type { Rng } from "./random.ts";

/**
 * Othello (Reversi): an 8 × 8 board, black moves first from the four centre discs. A move must
 * outflank — trap a straight line of the other colour between the new disc and one already there —
 * and every outflanked disc turns over. With no move a side passes; when neither can move the game
 * ends and the most discs wins.
 *
 * Square = row × 8 + col, a1 = 0 at the top left (row 1 is the top, as Othello boards are read).
 * Black is 1, white −1. Positions and games are plain data and never change.
 */
export type OthelloSide = "b" | "w";
export interface OthelloPosition {
  readonly board: Int8Array;
  readonly turn: OthelloSide;
}
/** A move is a square, or −1 for a pass. */
export type OthelloMove = number;

const DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];
const colour = (s: OthelloSide) => (s === "b" ? 1 : -1);
export const otherSide = (s: OthelloSide): OthelloSide => (s === "b" ? "w" : "b");
export const squareName = (sq: number) => (sq < 0 ? "pass" : `${"abcdefgh"[sq % 8]}${Math.floor(sq / 8) + 1}`);
export const squareOf = (name: string) => {
  const c = "abcdefgh".indexOf(name[0] ?? "");
  const r = Number(name.slice(1)) - 1;
  return c < 0 || !(r >= 0 && r < 8) ? -1 : r * 8 + c;
};

export function startPosition(): OthelloPosition {
  const board = new Int8Array(64);
  board[27] = -1; // d4 white
  board[36] = -1; // e5 white
  board[28] = 1; // e4 black
  board[35] = 1; // d5 black
  return { board, turn: "b" };
}

/** The discs a move at `sq` would turn over (empty if it isn't a legal move). */
export function flips(pos: OthelloPosition, sq: number, side: OthelloSide = pos.turn): number[] {
  if (pos.board[sq] !== 0) return [];
  const me = colour(side);
  const out: number[] = [];
  for (const d of DIRS) {
    const line: number[] = [];
    let s = sq;
    for (;;) {
      const col = s % 8;
      s += d;
      // Stop at the board's edge (the column must change by at most one each step).
      if (s < 0 || s >= 64 || Math.abs((s % 8) - col) > 1) {
        line.length = 0;
        break;
      }
      const v = pos.board[s]!;
      if (v === -me) line.push(s);
      else {
        if (v !== me) line.length = 0;
        break;
      }
    }
    out.push(...line);
  }
  return out;
}

export function legalMoves(pos: OthelloPosition, side: OthelloSide = pos.turn): number[] {
  const out: number[] = [];
  for (let sq = 0; sq < 64; sq++) if (pos.board[sq] === 0 && flips(pos, sq, side).length > 0) out.push(sq);
  return out;
}

export function play(pos: OthelloPosition, sq: OthelloMove): OthelloPosition {
  if (sq < 0) return { board: pos.board, turn: otherSide(pos.turn) };
  const turned = flips(pos, sq);
  if (turned.length === 0) throw new Error("Illegal move");
  const board = pos.board.slice();
  const me = colour(pos.turn);
  board[sq] = me;
  for (const t of turned) board[t] = me;
  return { board, turn: otherSide(pos.turn) };
}

export function count(pos: OthelloPosition): { b: number; w: number } {
  let b = 0;
  let w = 0;
  for (const v of pos.board) {
    if (v === 1) b++;
    else if (v === -1) w++;
  }
  return { b, w };
}

export const isOver = (pos: OthelloPosition) => legalMoves(pos, "b").length === 0 && legalMoves(pos, "w").length === 0;

/* ---------- Games ---------- */

export interface OthelloGame {
  readonly positions: readonly OthelloPosition[];
  /** Every move, passes included (a pass is −1). */
  readonly moves: readonly OthelloMove[];
  readonly ending: { readonly winner: OthelloSide | null; readonly reason: string } | null;
}

export const newGame = (): OthelloGame => ({ positions: [startPosition()], moves: [], ending: null });
export const current = (g: OthelloGame) => g.positions[g.positions.length - 1]!;

/** Plays a move, then passes for whoever has to, and ends the game when nobody can move. */
export function move(g: OthelloGame, sq: OthelloMove): OthelloGame {
  if (g.ending) throw new Error("The game is over");
  let pos = current(g);
  const legal = legalMoves(pos);
  if (sq >= 0 ? !legal.includes(sq) : legal.length > 0) throw new Error(sq >= 0 ? "Illegal move" : "A move is possible: no passing");
  let positions = [...g.positions, play(pos, sq)];
  let moves = [...g.moves, sq];
  pos = positions[positions.length - 1]!;
  if (isOver(pos)) {
    const c = count(pos);
    return { positions, moves, ending: { winner: c.b === c.w ? null : c.b > c.w ? "b" : "w", reason: `${Math.max(c.b, c.w)}–${Math.min(c.b, c.w)}` } };
  }
  if (legalMoves(pos).length === 0) {
    positions = [...positions, play(pos, -1)];
    moves = [...moves, -1];
  }
  return { positions, moves, ending: null };
}

export function takeBack(g: OthelloGame, plies: number): OthelloGame {
  // Passes are undone together with the move before them.
  let n = g.moves.length;
  let left = plies;
  while (left > 0 && n > 0) {
    n--;
    if (g.moves[n] !== -1) left--;
  }
  while (n > 0 && g.moves[n - 1] === -1) n--;
  return { positions: g.positions.slice(0, n + 1), moves: g.moves.slice(0, n), ending: null };
}

export const toText = (pos: OthelloPosition) => `${[...pos.board].map((v) => (v === 1 ? "x" : v === -1 ? "o" : "-")).join("")} ${pos.turn}`;
export function fromText(text: string): OthelloPosition {
  const [cells = "", turn = "b"] = text.trim().split(/\s+/);
  const board = new Int8Array(64);
  [...cells].forEach((c, i) => {
    board[i] = c === "x" ? 1 : c === "o" ? -1 : 0;
  });
  return { board, turn: turn === "w" ? "w" : "b" };
}

/* ---------- The bot ---------- */

export type OthelloLevel = 1 | 2 | 3;

/** Classic square weights: corners precious, the squares next to them dangerous. */
const WEIGHTS = [
  100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, 1, 1, 1, 1, -2, 10, 5, -2, 1, 0, 0, 1, -2, 5, 5, -2, 1, 0, 0, 1, -2, 5, 10, -2, 1, 1, 1, 1, -2, 10, -20, -50, -2, -2,
  -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100,
];
const CORNER_OF: Record<number, number> = { 1: 0, 8: 0, 9: 0, 6: 7, 14: 7, 15: 7, 48: 56, 49: 56, 57: 56, 55: 63, 54: 63, 62: 63 };

/** The position for `side`: squares, mobility and (late) discs. */
export function evaluate(pos: OthelloPosition, side: OthelloSide): number {
  const me = colour(side);
  let score = 0;
  let empties = 0;
  for (let sq = 0; sq < 64; sq++) {
    const v = pos.board[sq]!;
    if (v === 0) {
      empties++;
      continue;
    }
    let w = WEIGHTS[sq]!;
    // Next to a corner already taken, the square is no longer a danger.
    const corner = CORNER_OF[sq];
    if (corner !== undefined && pos.board[corner] !== 0) w = 5;
    score += v === me ? w : -w;
  }
  const mine = legalMoves(pos, side).length;
  const theirs = legalMoves(pos, otherSide(side)).length;
  score += (mine - theirs) * 8;
  if (empties < 14) {
    const c = count(pos);
    score += ((side === "b" ? c.b - c.w : c.w - c.b) * (14 - empties)) / 2;
  }
  return score;
}

function search(pos: OthelloPosition, depth: number, alpha: number, beta: number, side: OthelloSide, deadline: number): number {
  if (Date.now() > deadline) throw new Error("timeout");
  if (isOver(pos)) {
    const c = count(pos);
    const diff = side === "b" ? c.b - c.w : c.w - c.b;
    return diff * 1000;
  }
  if (depth === 0) return evaluate(pos, side);
  const moves = legalMoves(pos);
  if (moves.length === 0) return -search(play(pos, -1), depth, -beta, -alpha, otherSide(side), deadline);
  moves.sort((a, b) => WEIGHTS[b]! - WEIGHTS[a]!);
  for (const m of moves) {
    const v = -search(play(pos, m), depth - 1, -beta, -alpha, otherSide(side), deadline);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

/** Scores every move for the side to move, deepening while time allows. */
export function rankMoves(pos: OthelloPosition, maxDepth: number, timeMs: number): { move: number; score: number }[] {
  const moves = legalMoves(pos);
  if (moves.length === 0) return [{ move: -1, score: 0 }];
  const deadline = Date.now() + timeMs;
  let best = moves.map((move) => ({ move, score: 0 }));
  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      best = moves.map((m) => ({ move: m, score: -search(play(pos, m), depth - 1, -1e9, 1e9, otherSide(pos.turn), deadline) })).sort((a, b) => b.score - a.score);
    } catch {
      break;
    }
  }
  return best;
}

export function botMove(pos: OthelloPosition, level: OthelloLevel, rng: Rng): number {
  const empties = [...pos.board].filter((v) => v === 0).length;
  const depth = level === 1 ? 1 : level === 2 ? 3 : empties <= 12 ? 14 : 6;
  const ranked = rankMoves(pos, depth, level === 3 ? 1500 : 500);
  if (level === 1 && rng() < 0.35) return ranked[Math.floor(rng() * ranked.length)]!.move;
  return ranked[0]!.move;
}

export function explainOthello(pos: OthelloPosition, sq: number): string {
  if (sq < 0) return "no move: pass";
  if ([0, 7, 56, 63].includes(sq)) return "take the corner: it can never be turned back";
  const n = flips(pos, sq).length;
  const after = play(pos, sq);
  const theirMoves = legalMoves(after).length;
  if (theirMoves <= 2) return "it leaves your opponent almost no moves";
  if (n === 1) return "a quiet move that turns just one disc and keeps your options open";
  return `it turns ${n} discs without opening a corner`;
}
