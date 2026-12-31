/**
 * Chess rules: positions, legal moves, check, and the notation people read (SAN and FEN).
 *
 * Squares are 0–63, a1 = 0, b1 = 1 … h8 = 63 (square = rank × 8 + file). Pieces are small
 * numbers: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king, plus 8 for black. A position is
 * a plain object and never changes: `play` returns a new one.
 */

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;
export const BLACK = 8;

export type Side = "w" | "b";
export type PromotionPiece = "n" | "b" | "r" | "q";

export interface Position {
  /** 64 squares, 0 for empty. */
  readonly board: Int8Array;
  readonly turn: Side;
  /** Castling still allowed: K (white short), Q (white long), k, q. */
  readonly castling: string;
  /** The square a pawn may be taken on en passant, or -1. */
  readonly ep: number;
  /** Half-moves since the last capture or pawn move (the fifty-move rule). */
  readonly halfmove: number;
  readonly fullmove: number;
}

export interface Move {
  readonly from: number;
  readonly to: number;
  /** The moving piece's code. */
  readonly piece: number;
  /** The captured piece's code, or 0. */
  readonly captured: number;
  /** Promotion piece type (2–5), or 0. */
  readonly promotion: number;
  readonly castle?: "short" | "long";
  readonly enPassant?: boolean;
}

export const typeOf = (p: number) => p & 7;
export const sideOf = (p: number): Side => (p & BLACK ? "b" : "w");
const fileOf = (sq: number) => sq & 7;
const rankOf = (sq: number) => sq >> 3;
const other = (s: Side): Side => (s === "w" ? "b" : "w");

export const FILES = "abcdefgh";
export const squareName = (sq: number) => `${FILES[fileOf(sq)]}${rankOf(sq) + 1}`;
export function squareOf(name: string): number {
  const f = FILES.indexOf(name[0] ?? "");
  const r = Number(name[1]) - 1;
  return f < 0 || !(r >= 0 && r < 8) ? -1 : r * 8 + f;
}

/* ---------- FEN ---------- */

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const LETTERS = " pnbrqk";

export function fromFen(fen: string): Position {
  const [placement, turn = "w", castling = "-", ep = "-", half = "0", full = "1"] = fen.trim().split(/\s+/);
  const board = new Int8Array(64);
  const rows = (placement ?? "").split("/");
  if (rows.length !== 8) throw new Error(`Bad FEN: ${fen}`);
  rows.forEach((row, i) => {
    const rank = 7 - i;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        const t = LETTERS.indexOf(ch.toLowerCase());
        if (t < 1 || file > 7) throw new Error(`Bad FEN: ${fen}`);
        board[rank * 8 + file] = t | (ch === ch.toLowerCase() ? BLACK : 0);
        file++;
      }
    }
    if (file !== 8) throw new Error(`Bad FEN: ${fen}`);
  });
  return {
    board,
    turn: turn === "b" ? "b" : "w",
    castling: castling === "-" ? "" : [..."KQkq"].filter((c) => castling.includes(c)).join(""),
    ep: ep === "-" ? -1 : squareOf(ep),
    halfmove: Number(half) || 0,
    fullmove: Number(full) || 1,
  };
}

export function toFen(pos: Position): string {
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = "";
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const p = pos.board[rank * 8 + file]!;
      if (!p) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      const ch = LETTERS[typeOf(p)]!;
      row += p & BLACK ? ch : ch.toUpperCase();
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join("/")} ${pos.turn} ${pos.castling || "-"} ${pos.ep >= 0 ? squareName(pos.ep) : "-"} ${pos.halfmove} ${pos.fullmove}`;
}

/**
 * The position without the move clocks: what repetition compares. The en passant square counts
 * only when a pawn can really take there (FIDE 9.2.2: the same possible moves), so 1. e4 marking
 * e3 doesn't make that position differ from the same one later.
 */
export function positionKey(pos: Position): string {
  const [board, turn, castling, ep] = toFen(pos).split(" ");
  const epLive = ep !== "-" && legalMoves(pos).some((m) => m.enPassant);
  return `${board} ${turn} ${castling} ${epLive ? ep : "-"}`;
}

/* ---------- Attacks ---------- */

const KNIGHT_STEPS = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
] as const;
const KING_STEPS = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
] as const;
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

function at(file: number, rank: number): number {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? rank * 8 + file : -1;
}

/** Is `sq` attacked by any piece of `by`? */
export function attacked(board: Int8Array, sq: number, by: Side): boolean {
  const f = fileOf(sq);
  const r = rankOf(sq);
  const colour = by === "b" ? BLACK : 0;
  // Pawns attack diagonally forward, so look one rank back from their point of view.
  const pr = by === "w" ? r - 1 : r + 1;
  for (const df of [-1, 1]) {
    const s = at(f + df, pr);
    if (s >= 0 && board[s] === (PAWN | colour)) return true;
  }
  for (const [df, dr] of KNIGHT_STEPS) {
    const s = at(f + df, r + dr);
    if (s >= 0 && board[s] === (KNIGHT | colour)) return true;
  }
  for (const [df, dr] of KING_STEPS) {
    const s = at(f + df, r + dr);
    if (s >= 0 && board[s] === (KING | colour)) return true;
  }
  for (const [dirs, kinds] of [
    [ROOK_DIRS, [ROOK, QUEEN]],
    [BISHOP_DIRS, [BISHOP, QUEEN]],
  ] as const) {
    for (const [df, dr] of dirs) {
      let s = at(f + df, r + dr);
      let k = 1;
      while (s >= 0) {
        const p = board[s]!;
        if (p) {
          if ((p & BLACK) === colour && (kinds as readonly number[]).includes(typeOf(p))) return true;
          break;
        }
        k++;
        s = at(f + df * k, r + dr * k);
      }
    }
  }
  return false;
}

export function kingSquare(board: Int8Array, side: Side): number {
  const king = KING | (side === "b" ? BLACK : 0);
  for (let s = 0; s < 64; s++) if (board[s] === king) return s;
  return -1;
}

export function inCheck(pos: Position, side: Side = pos.turn): boolean {
  const k = kingSquare(pos.board, side);
  return k >= 0 && attacked(pos.board, k, other(side));
}

/* ---------- Moves ---------- */

function pseudoMoves(pos: Position): Move[] {
  const moves: Move[] = [];
  const { board } = pos;
  const mine = pos.turn === "b" ? BLACK : 0;
  const isMine = (p: number) => p !== 0 && (p & BLACK) === mine;
  const isTheirs = (p: number) => p !== 0 && (p & BLACK) !== mine;
  const push = (from: number, to: number, extra: Partial<Move> = {}) =>
    moves.push({ from, to, piece: board[from]!, captured: board[to]!, promotion: 0, ...extra });

  for (let from = 0; from < 64; from++) {
    const p = board[from]!;
    if (!isMine(p)) continue;
    const f = fileOf(from);
    const r = rankOf(from);
    switch (typeOf(p)) {
      case PAWN: {
        const dir = mine ? -1 : 1;
        const start = mine ? 6 : 1;
        const last = mine ? 0 : 7;
        const addPawn = (to: number, extra: Partial<Move> = {}) => {
          if (rankOf(to) === last) for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) push(from, to, { ...extra, promotion: promo });
          else push(from, to, extra);
        };
        const one = at(f, r + dir);
        if (one >= 0 && !board[one]) {
          addPawn(one);
          const two = at(f, r + 2 * dir);
          if (r === start && !board[two]) push(from, two);
        }
        for (const df of [-1, 1]) {
          const to = at(f + df, r + dir);
          if (to < 0) continue;
          if (isTheirs(board[to]!)) addPawn(to);
          else if (to === pos.ep) moves.push({ from, to, piece: p, captured: PAWN | (mine ? 0 : BLACK), promotion: 0, enPassant: true });
        }
        break;
      }
      case KNIGHT:
      case KING: {
        const steps = typeOf(p) === KNIGHT ? KNIGHT_STEPS : KING_STEPS;
        for (const [df, dr] of steps) {
          const to = at(f + df, r + dr);
          if (to >= 0 && !isMine(board[to]!)) push(from, to);
        }
        if (typeOf(p) === KING) castles(pos, from, moves);
        break;
      }
      default: {
        const t = typeOf(p);
        const dirs = t === ROOK ? ROOK_DIRS : t === BISHOP ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
        for (const [df, dr] of dirs) {
          for (let k = 1; ; k++) {
            const to = at(f + df * k, r + dr * k);
            if (to < 0 || isMine(board[to]!)) break;
            push(from, to);
            if (board[to]) break;
          }
        }
      }
    }
  }
  return moves;
}

function castles(pos: Position, from: number, moves: Move[]): void {
  const white = pos.turn === "w";
  const home = white ? 4 : 60;
  if (from !== home) return;
  const enemy = other(pos.turn);
  const { board } = pos;
  const rook = ROOK | (white ? 0 : BLACK);
  if (attacked(board, home, enemy)) return;
  if (pos.castling.includes(white ? "K" : "k") && !board[home + 1] && !board[home + 2] && board[home + 3] === rook && !attacked(board, home + 1, enemy) && !attacked(board, home + 2, enemy)) {
    moves.push({ from, to: home + 2, piece: board[from]!, captured: 0, promotion: 0, castle: "short" });
  }
  if (pos.castling.includes(white ? "Q" : "q") && !board[home - 1] && !board[home - 2] && !board[home - 3] && board[home - 4] === rook && !attacked(board, home - 1, enemy) && !attacked(board, home - 2, enemy)) {
    moves.push({ from, to: home - 2, piece: board[from]!, captured: 0, promotion: 0, castle: "long" });
  }
}

/** The position after a move (not checked for legality: use `legalMoves` for that). */
export function play(pos: Position, m: Move): Position {
  const board = pos.board.slice();
  board[m.to] = m.promotion ? m.promotion | (m.piece & BLACK) : m.piece;
  board[m.from] = 0;
  if (m.enPassant) board[m.to + (pos.turn === "w" ? -8 : 8)] = 0;
  if (m.castle === "short") {
    board[m.from + 1] = board[m.from + 3]!;
    board[m.from + 3] = 0;
  } else if (m.castle === "long") {
    board[m.from - 1] = board[m.from - 4]!;
    board[m.from - 4] = 0;
  }
  let castling = pos.castling;
  const strip = (chars: string) => {
    for (const c of chars) castling = castling.replace(c, "");
  };
  if (m.piece === KING) strip("KQ");
  if (m.piece === (KING | BLACK)) strip("kq");
  for (const sq of [m.from, m.to]) {
    if (sq === 0) strip("Q");
    if (sq === 7) strip("K");
    if (sq === 56) strip("q");
    if (sq === 63) strip("k");
  }
  const pawn = typeOf(m.piece) === PAWN;
  return {
    board,
    turn: other(pos.turn),
    castling,
    ep: pawn && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1,
    halfmove: pawn || m.captured ? 0 : pos.halfmove + 1,
    fullmove: pos.fullmove + (pos.turn === "b" ? 1 : 0),
  };
}

/** Every legal move in the position. */
export function legalMoves(pos: Position): Move[] {
  return pseudoMoves(pos).filter((m) => !inCheck(play(pos, m), pos.turn));
}

/** Counts leaf positions to a depth: the standard test of a move generator. */
export function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = legalMoves(pos);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(play(pos, m), depth - 1);
  return n;
}

/* ---------- Notation ---------- */

const SAN_LETTER = ["", "", "N", "B", "R", "Q", "K"];

/** Standard algebraic notation: e4, Nxf6+, O-O, exd8=Q#. */
export function toSan(pos: Position, m: Move, legal: readonly Move[] = legalMoves(pos)): string {
  let san: string;
  if (m.castle) san = m.castle === "short" ? "O-O" : "O-O-O";
  else {
    const t = typeOf(m.piece);
    const capture = m.captured !== 0;
    if (t === PAWN) {
      san = (capture ? `${FILES[fileOf(m.from)]}x` : "") + squareName(m.to) + (m.promotion ? `=${SAN_LETTER[m.promotion]}` : "");
    } else {
      const rivals = legal.filter((o) => o !== m && o.piece === m.piece && o.to === m.to && o.from !== m.from);
      let which = "";
      if (rivals.length > 0) {
        const sameFile = rivals.some((o) => fileOf(o.from) === fileOf(m.from));
        const sameRank = rivals.some((o) => rankOf(o.from) === rankOf(m.from));
        which = !sameFile ? FILES[fileOf(m.from)]! : !sameRank ? String(rankOf(m.from) + 1) : squareName(m.from);
      }
      san = SAN_LETTER[t]! + which + (capture ? "x" : "") + squareName(m.to);
    }
  }
  const after = play(pos, m);
  if (inCheck(after)) san += legalMoves(after).length === 0 ? "#" : "+";
  return san;
}

/** Finds a legal move from SAN (checks and annotations ignored), or null. */
export function fromSan(pos: Position, san: string): Move | null {
  const clean = san.replace(/[+#!?]/g, "").replace(/0/g, "O").trim();
  const legal = legalMoves(pos);
  return legal.find((m) => toSan(pos, m, legal).replace(/[+#]/g, "") === clean) ?? null;
}

/** "e2e4", "e7e8q". */
export const toUci = (m: Move) => squareName(m.from) + squareName(m.to) + (m.promotion ? "  nbrq"[m.promotion]! : "");

export function fromUci(pos: Position, uci: string): Move | null {
  return legalMoves(pos).find((m) => toUci(m) === uci.trim().toLowerCase()) ?? null;
}
