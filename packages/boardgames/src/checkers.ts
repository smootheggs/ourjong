import type { Rng } from "./random.ts";

/**
 * Checkers (American rules, English draughts): 8 × 8, the 32 dark squares numbered 1–32 as on a
 * scoresheet (1 is black's side, at the top). Black moves first, down the board; red moves up.
 * Men move one step diagonally forward; kings either way. Capturing is compulsory, and a jumping
 * piece must keep jumping while it can (any sequence may be chosen, not necessarily the longest).
 * A man reaching the far row is crowned and its move ends. No move left loses.
 *
 * Draws: by agreement, a position repeated three times, or 50 moves each with no capture and no
 * man moved.
 */
export type CheckersSide = "b" | "w"; // black, and red (written "w")
export const MAN = 1;
export const KING = 2;

export interface CheckersPosition {
  /** Squares 1–32 at indices 0–31: 0 empty, ±1 man, ±2 king (+ black, − red). */
  readonly board: Int8Array;
  readonly turn: CheckersSide;
  /** Plies since a capture or a man moved. */
  readonly quiet: number;
}

export interface CheckersMove {
  readonly from: number;
  /** The squares landed on, in order (one for a step, several for a multiple jump). */
  readonly path: readonly number[];
  readonly captures: readonly number[];
  readonly crowned: boolean;
}

const sign = (s: CheckersSide) => (s === "b" ? 1 : -1);
export const otherSide = (s: CheckersSide): CheckersSide => (s === "b" ? "w" : "b");
/** Row (0 top) and column of a square index 0–31. */
export const rowOf = (i: number) => Math.floor(i / 4);
export const colOf = (i: number) => {
  const r = rowOf(i);
  // Dark squares: on even rows (0, 2…) they are columns 1, 3, 5, 7; on odd rows 0, 2, 4, 6.
  return (i % 4) * 2 + (r % 2 === 0 ? 1 : 0);
};
export const indexAt = (r: number, c: number) => (r < 0 || r > 7 || c < 0 || c > 7 || (r + c) % 2 === 0 ? -1 : r * 4 + Math.floor(c / 2));

export function startPosition(): CheckersPosition {
  const board = new Int8Array(32);
  for (let i = 0; i < 12; i++) board[i] = MAN;
  for (let i = 20; i < 32; i++) board[i] = -MAN;
  return { board, turn: "b", quiet: 0 };
}

function directions(piece: number): [number, number][] {
  const king = Math.abs(piece) === KING;
  const fwd = piece > 0 ? 1 : -1;
  return king
    ? [
        [1, -1],
        [1, 1],
        [-1, -1],
        [-1, 1],
      ]
    : [
        [fwd, -1],
        [fwd, 1],
      ];
}

const lastRow = (side: CheckersSide) => (side === "b" ? 7 : 0);

/** Every legal move: all the jump sequences if there is any jump, otherwise the plain steps. */
export function legalMoves(pos: CheckersPosition): CheckersMove[] {
  const me = sign(pos.turn);
  const jumps: CheckersMove[] = [];
  const steps: CheckersMove[] = [];
  for (let i = 0; i < 32; i++) {
    const p = pos.board[i]!;
    if (p * me <= 0) continue;
    // Jumps, depth first: a crowned man stops.
    const walk = (at: number, board: Int8Array, path: number[], caps: number[], piece: number) => {
      let extended = false;
      for (const [dr, dc] of directions(piece)) {
        const r = rowOf(at);
        const c = colOf(at);
        const over = indexAt(r + dr, c + dc);
        const land = indexAt(r + 2 * dr, c + 2 * dc);
        if (over < 0 || land < 0) continue;
        if (board[over]! * me >= 0 || board[over] === 0 || board[land] !== 0) continue;
        extended = true;
        const b = board.slice();
        b[land] = piece;
        b[at] = 0;
        b[over] = 0;
        const crowned = Math.abs(piece) === MAN && rowOf(land) === lastRow(pos.turn);
        if (crowned) jumps.push({ from: i, path: [...path, land], captures: [...caps, over], crowned: true });
        else walk(land, b, [...path, land], [...caps, over], piece);
      }
      if (!extended && path.length > 0) jumps.push({ from: i, path, captures: caps, crowned: false });
    };
    walk(i, pos.board, [], [], p);
    for (const [dr, dc] of directions(p)) {
      const to = indexAt(rowOf(i) + dr, colOf(i) + dc);
      if (to >= 0 && pos.board[to] === 0) steps.push({ from: i, path: [to], captures: [], crowned: Math.abs(p) === MAN && rowOf(to) === lastRow(pos.turn) });
    }
  }
  return jumps.length ? jumps : steps;
}

export function play(pos: CheckersPosition, m: CheckersMove): CheckersPosition {
  const board = pos.board.slice();
  const piece = board[m.from]!;
  board[m.from] = 0;
  for (const c of m.captures) board[c] = 0;
  const to = m.path[m.path.length - 1]!;
  board[to] = m.crowned ? sign(pos.turn) * KING : piece;
  const manMoved = Math.abs(piece) === MAN;
  return { board, turn: otherSide(pos.turn), quiet: m.captures.length || manMoved ? 0 : pos.quiet + 1 };
}

/** Scoresheet notation: "11-15", "22x15x8" (squares 1–32). */
export const moveText = (m: CheckersMove) => [m.from, ...m.path].map((i) => i + 1).join(m.captures.length ? "x" : "-");
export const sameMove = (a: CheckersMove, b: CheckersMove) => a.from === b.from && a.path.join() === b.path.join();

export const toText = (pos: CheckersPosition) => `${[...pos.board].map((v) => (v === 1 ? "b" : v === 2 ? "B" : v === -1 ? "w" : v === -2 ? "W" : "-")).join("")} ${pos.turn} ${pos.quiet}`;
export function fromText(text: string): CheckersPosition {
  const [cells = "", turn = "b", quiet = "0"] = text.trim().split(/\s+/);
  const board = new Int8Array(32);
  [...cells].forEach((c, i) => {
    board[i] = c === "b" ? 1 : c === "B" ? 2 : c === "w" ? -1 : c === "W" ? -2 : 0;
  });
  return { board, turn: turn === "w" ? "w" : "b", quiet: Number(quiet) || 0 };
}

/* ---------- Games ---------- */

export interface CheckersGame {
  readonly positions: readonly CheckersPosition[];
  readonly moves: readonly CheckersMove[];
  readonly ending: { readonly winner: CheckersSide | null; readonly reason: string } | null;
}

export const newGame = (): CheckersGame => ({ positions: [startPosition()], moves: [], ending: null });
export const current = (g: CheckersGame) => g.positions[g.positions.length - 1]!;

export function move(g: CheckersGame, m: CheckersMove): CheckersGame {
  if (g.ending) throw new Error("The game is over");
  const pos = current(g);
  const found = legalMoves(pos).find((x) => sameMove(x, m));
  if (!found) throw new Error("Illegal move");
  const next = play(pos, found);
  const positions = [...g.positions, next];
  const moves = [...g.moves, found];
  let ending: CheckersGame["ending"] = null;
  if (legalMoves(next).length === 0) ending = { winner: pos.turn, reason: "no moves" };
  else if (next.quiet >= 100) ending = { winner: null, reason: "fifty moves" };
  else {
    const key = toText(next).split(" ").slice(0, 2).join(" ");
    if (positions.filter((p) => toText(p).split(" ").slice(0, 2).join(" ") === key).length >= 3) ending = { winner: null, reason: "repetition" };
  }
  return { positions, moves, ending };
}

export const takeBack = (g: CheckersGame, plies: number): CheckersGame => {
  const n = Math.max(0, g.moves.length - plies);
  return { positions: g.positions.slice(0, n + 1), moves: g.moves.slice(0, n), ending: null };
};

/* ---------- The bot ---------- */

export type CheckersLevel = 1 | 2 | 3;

export function evaluate(pos: CheckersPosition, side: CheckersSide): number {
  const me = sign(side);
  let score = 0;
  for (let i = 0; i < 32; i++) {
    const p = pos.board[i]!;
    if (!p) continue;
    const owner = p > 0 ? 1 : -1;
    const r = rowOf(i);
    const c = colOf(i);
    let v = Math.abs(p) === KING ? 160 : 100;
    if (Math.abs(p) === MAN) {
      v += (owner > 0 ? r : 7 - r) * 3; // advancement
      if ((owner > 0 && r === 0) || (owner < 0 && r === 7)) v += 8; // back row guard
    }
    if (c >= 2 && c <= 5 && r >= 2 && r <= 5) v += 4; // the centre
    score += owner * me * v;
  }
  return score;
}

function search(pos: CheckersPosition, depth: number, alpha: number, beta: number, deadline: number): number {
  if (Date.now() > deadline) throw new Error("timeout");
  const moves = legalMoves(pos);
  if (moves.length === 0) return -100000 - depth;
  // Jumps are forced: search them a little further so exchanges finish.
  if (depth <= 0 && !moves[0]!.captures.length) return evaluate(pos, pos.turn);
  if (depth <= -6) return evaluate(pos, pos.turn);
  for (const m of moves) {
    const v = -search(play(pos, m), depth - 1, -beta, -alpha, deadline);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

export function rankMoves(pos: CheckersPosition, maxDepth: number, timeMs: number): { move: CheckersMove; score: number }[] {
  const moves = legalMoves(pos);
  const deadline = Date.now() + timeMs;
  let best = moves.map((move) => ({ move, score: 0 }));
  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      best = moves.map((m) => ({ move: m, score: -search(play(pos, m), depth - 1, -1e9, 1e9, deadline) })).sort((a, b) => b.score - a.score);
    } catch {
      break;
    }
  }
  return best;
}

export function botMove(pos: CheckersPosition, level: CheckersLevel, rng: Rng): CheckersMove | null {
  const ranked = rankMoves(pos, level === 1 ? 2 : level === 2 ? 5 : 12, level === 3 ? 1500 : 500);
  if (!ranked.length) return null;
  if (level === 1 && rng() < 0.3) return ranked[Math.floor(rng() * ranked.length)]!.move;
  return ranked[0]!.move;
}

export function explainCheckers(pos: CheckersPosition, m: CheckersMove): string {
  if (m.captures.length > 1) return `a ${m.captures.length}-piece jump`;
  if (m.captures.length) return "take the piece: jumps are compulsory anyway, and this is the best one";
  if (m.crowned) return "crown a king: it moves both ways";
  const after = play(pos, m);
  const replies = legalMoves(after);
  if (!replies.some((r) => r.captures.length)) return "a safe step that gives nothing away";
  return "the best of the moves here";
}
