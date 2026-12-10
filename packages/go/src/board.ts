/**
 * Go (圍棋): the board and its rules. Points are numbered row by row from the top-left, `y * size + x`.
 * Captures, no suicide, and simple ko (an immediate recapture of a single stone is refused).
 * Positions are immutable: `play` returns a new one.
 */

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;
export type Stone = typeof BLACK | typeof WHITE;
export const PASS = -1;

export const other = (c: Stone): Stone => (c === BLACK ? WHITE : BLACK);

export type BoardSize = 9 | 13 | 19;
export const BOARD_SIZES: readonly BoardSize[] = [9, 13, 19];

export interface GoPosition {
  readonly size: number;
  /** EMPTY, BLACK or WHITE per point. */
  readonly board: Uint8Array;
  readonly turn: Stone;
  /** The point the side to move may not play on (simple ko), or -1. */
  readonly ko: number;
  /** Stones each side has captured: [unused, by Black, by White]. */
  readonly captures: readonly [number, number, number];
  /** Passes in a row (two end the game). */
  readonly passes: number;
}

/* ---------- Neighbours ---------- */

const NEIGHBOURS = new Map<number, readonly Int16Array[]>();

/** The orthogonal neighbours of every point on a board of `size`. */
export function neighboursOf(size: number): readonly Int16Array[] {
  let n = NEIGHBOURS.get(size);
  if (!n) {
    n = Array.from({ length: size * size }, (_, p) => {
      const x = p % size;
      const y = Math.floor(p / size);
      const out: number[] = [];
      if (y > 0) out.push(p - size);
      if (x > 0) out.push(p - 1);
      if (x < size - 1) out.push(p + 1);
      if (y < size - 1) out.push(p + size);
      return Int16Array.from(out);
    });
    NEIGHBOURS.set(size, n);
  }
  return n;
}

export function newPosition(size: number): GoPosition {
  return { size, board: new Uint8Array(size * size), turn: BLACK, ko: -1, captures: [0, 0, 0], passes: 0 };
}

/* ---------- Groups ---------- */

export interface Group {
  readonly colour: Stone;
  readonly stones: number[];
  readonly liberties: number[];
}

/** The group of stones at `p` (connected stones of one colour) and its liberties. */
export function groupAt(board: Uint8Array, size: number, p: number): Group | null {
  const colour = board[p] as number;
  if (colour === EMPTY) return null;
  const nb = neighboursOf(size);
  const seen = new Uint8Array(board.length);
  const libSeen = new Uint8Array(board.length);
  const stones: number[] = [p];
  const liberties: number[] = [];
  seen[p] = 1;
  for (let i = 0; i < stones.length; i++) {
    for (const q of nb[stones[i]!]!) {
      const c = board[q];
      if (c === colour && !seen[q]) {
        seen[q] = 1;
        stones.push(q);
      } else if (c === EMPTY && !libSeen[q]) {
        libSeen[q] = 1;
        liberties.push(q);
      }
    }
  }
  return { colour: colour as Stone, stones, liberties };
}

/* ---------- Moves ---------- */

export interface MoveResult {
  readonly position: GoPosition;
  readonly captured: number[];
}

/**
 * Plays `point` (or PASS) for the side to move. Null when the move is illegal: an occupied point,
 * the ko point, or suicide.
 */
export function tryPlay(pos: GoPosition, point: number): MoveResult | null {
  if (point === PASS) {
    return { position: { ...pos, turn: other(pos.turn), ko: -1, passes: pos.passes + 1 }, captured: [] };
  }
  if (point < 0 || point >= pos.board.length || pos.board[point] !== EMPTY || point === pos.ko) return null;
  const board = pos.board.slice();
  const me = pos.turn;
  const them = other(me);
  board[point] = me;
  const nb = neighboursOf(pos.size);
  const captured: number[] = [];
  for (const q of nb[point]!) {
    if (board[q] !== them) continue;
    const g = groupAt(board, pos.size, q)!;
    if (g.liberties.length === 0) {
      for (const s of g.stones) {
        board[s] = EMPTY;
        captured.push(s);
      }
    }
  }
  const mine = groupAt(board, pos.size, point)!;
  if (mine.liberties.length === 0) return null; // suicide
  const ko = captured.length === 1 && mine.stones.length === 1 && mine.liberties.length === 1 ? captured[0]! : -1;
  const captures: [number, number, number] = [0, pos.captures[1], pos.captures[2]];
  captures[me] += captured.length;
  return { position: { size: pos.size, board, turn: them, ko, captures, passes: 0 }, captured };
}

export const isLegal = (pos: GoPosition, point: number): boolean => tryPlay(pos, point) !== null;

export function play(pos: GoPosition, point: number): GoPosition {
  const r = tryPlay(pos, point);
  if (r === null) throw new Error(`Illegal move ${pointName(pos.size, point)}`);
  return r.position;
}

export function legalMoves(pos: GoPosition): number[] {
  const out: number[] = [];
  for (let p = 0; p < pos.board.length; p++) if (pos.board[p] === EMPTY && isLegal(pos, p)) out.push(p);
  return out;
}

/* ---------- Names ---------- */

/** Column letters skip I, as on a real board. */
const COLUMNS = "ABCDEFGHJKLMNOPQRST";

/** "D4": the column letter and the row counted from the bottom. */
export function pointName(size: number, p: number): string {
  if (p === PASS) return "pass";
  return `${COLUMNS[p % size]}${size - Math.floor(p / size)}`;
}

export function pointOf(size: number, name: string): number {
  if (name.toLowerCase() === "pass") return PASS;
  const x = COLUMNS.indexOf(name[0]!.toUpperCase());
  const row = Number(name.slice(1));
  if (x < 0 || x >= size || !Number.isInteger(row) || row < 1 || row > size) throw new Error(`Bad point ${name}`);
  return (size - row) * size + x;
}

/** Star points (hoshi) for the standard sizes. */
export function starPoints(size: number): number[] {
  const at = (x: number, y: number) => y * size + x;
  if (size === 9) return [at(2, 2), at(6, 2), at(4, 4), at(2, 6), at(6, 6)];
  const e = size === 13 ? 3 : 3;
  const m = (size - 1) / 2;
  const f = size - 1 - e;
  const pts = [at(e, e), at(f, e), at(e, f), at(f, f), at(m, m)];
  if (size === 19) pts.push(at(m, e), at(m, f), at(e, m), at(f, m));
  return pts;
}

/** Builds a position from rows of ".", "X" (black) and "O" (white), top row first. */
export function fromDiagram(rows: readonly string[], turn: Stone = BLACK): GoPosition {
  const size = rows.length;
  const board = new Uint8Array(size * size);
  rows.forEach((row, y) => {
    [...row.replace(/\s/g, "")].forEach((c, x) => {
      board[y * size + x] = c === "X" ? BLACK : c === "O" ? WHITE : EMPTY;
    });
  });
  return { size, board, turn, ko: -1, captures: [0, 0, 0], passes: 0 };
}
