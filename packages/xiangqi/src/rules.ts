/**
 * Xiangqi (Chinese chess) rules: positions, legal moves, check, and notation (FEN, ICCS
 * coordinates, WXF and traditional Chinese).
 *
 * The board is 9 files × 10 ranks: square = rank × 9 + file, a0 = 0 (red's left corner) … i9 = 89.
 * Red sits at ranks 0–4 and moves first; black at ranks 5–9. Pieces are small numbers (1 general,
 * 2 advisor, 3 elephant, 4 horse, 5 chariot, 6 cannon, 7 soldier) plus 8 for black. A position is
 * plain data and never changes: `play` returns a new one.
 */

export const GENERAL = 1;
export const ADVISOR = 2;
export const ELEPHANT = 3;
export const HORSE = 4;
export const CHARIOT = 5;
export const CANNON = 6;
export const SOLDIER = 7;
export const BLACK = 8;

/** "w" is red (FEN's name for the side that moves first), "b" black. */
export type Side = "w" | "b";

export interface Position {
  /** 90 squares, 0 for empty. */
  readonly board: Int8Array;
  readonly turn: Side;
  /** Plies since the last capture (the no-capture draw). */
  readonly quiet: number;
  readonly fullmove: number;
}

export interface Move {
  readonly from: number;
  readonly to: number;
  readonly piece: number;
  readonly captured: number;
}

export const FILES = 9;
export const RANKS = 10;
export const typeOf = (p: number) => p & 7;
export const sideOf = (p: number): Side => (p & BLACK ? "b" : "w");
export const fileOf = (sq: number) => sq % 9;
export const rankOf = (sq: number) => Math.floor(sq / 9);
export const other = (s: Side): Side => (s === "w" ? "b" : "w");
const at = (file: number, rank: number) => (file >= 0 && file < 9 && rank >= 0 && rank < 10 ? rank * 9 + file : -1);

const FILE_LETTERS = "abcdefghi";
/** ICCS square names: "a0" … "i9". */
export const squareName = (sq: number) => `${FILE_LETTERS[fileOf(sq)]}${rankOf(sq)}`;
export function squareOf(name: string): number {
  const f = FILE_LETTERS.indexOf(name[0] ?? "");
  const r = Number(name.slice(1));
  return f < 0 || name.length !== 2 || !(r >= 0 && r < 10) ? -1 : at(f, r);
}

const inPalace = (file: number, rank: number, side: Side) => file >= 3 && file <= 5 && (side === "w" ? rank <= 2 : rank >= 7);
const ownHalf = (rank: number, side: Side) => (side === "w" ? rank <= 4 : rank >= 5);

/* ---------- FEN ---------- */

export const START_FEN = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";
const LETTERS = " kabnrcp";

export function fromFen(fen: string): Position {
  const [placement, turn = "w", , , quiet = "0", full = "1"] = fen.trim().split(/\s+/);
  const board = new Int8Array(90);
  const rows = (placement ?? "").split("/");
  if (rows.length !== 10) throw new Error(`Bad FEN: ${fen}`);
  rows.forEach((row, i) => {
    const rank = 9 - i;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        // Elephants and horses are also written e/h in some programs.
        const lower = ch.toLowerCase();
        const t = LETTERS.indexOf(lower === "e" ? "b" : lower === "h" ? "n" : lower);
        if (t < 1 || file > 8) throw new Error(`Bad FEN: ${fen}`);
        board[rank * 9 + file] = t | (ch === lower ? BLACK : 0);
        file++;
      }
    }
    if (file !== 9) throw new Error(`Bad FEN: ${fen}`);
  });
  return { board, turn: turn === "b" ? "b" : "w", quiet: Number(quiet) || 0, fullmove: Number(full) || 1 };
}

export function toFen(pos: Position): string {
  return `${placementOf(pos.board)} ${pos.turn} - - ${pos.quiet} ${pos.fullmove}`;
}

function placementOf(board: Int8Array): string {
  const rows: string[] = [];
  for (let rank = 9; rank >= 0; rank--) {
    let row = "";
    let empty = 0;
    for (let file = 0; file < 9; file++) {
      const p = board[rank * 9 + file]!;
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
  return rows.join("/");
}

/** The board and the side to move: what repetition compares. */
export const positionKey = (pos: Position) => `${placementOf(pos.board)} ${pos.turn}`;

/* ---------- Attacks ---------- */

const ORTHO = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const DIAG = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
/** A horse's jump [df, dr] and its leg — the square next to it that must be empty — [lf, lr]. */
const HORSE_JUMPS = [
  [1, 2, 0, 1],
  [-1, 2, 0, 1],
  [1, -2, 0, -1],
  [-1, -2, 0, -1],
  [2, 1, 1, 0],
  [2, -1, 1, 0],
  [-2, 1, -1, 0],
  [-2, -1, -1, 0],
] as const;

export function generalSquare(board: Int8Array, side: Side): number {
  const g = GENERAL | (side === "b" ? BLACK : 0);
  for (let sq = 0; sq < 90; sq++) if (board[sq] === g) return sq;
  return -1;
}

/**
 * Is `sq` attacked by `by`? Covers every piece that can reach the other half of the board:
 * chariots, cannons, horses, soldiers and the "flying general" (the two generals may not face each
 * other on an open file). Advisors and elephants never leave home, so they never give check.
 */
export function attacked(board: Int8Array, sq: number, by: Side): boolean {
  const theirs = by === "b" ? BLACK : 0;
  const f = fileOf(sq);
  const r = rankOf(sq);
  // Lines: chariot (or general, straight up the file) on the first piece; cannon on the second.
  for (const [df, dr] of ORTHO) {
    let screens = 0;
    for (let k = 1; ; k++) {
      const s = at(f + df * k, r + dr * k);
      if (s < 0) break;
      const p = board[s]!;
      if (!p) continue;
      if (screens === 0) {
        if ((p & BLACK) === theirs && (typeOf(p) === CHARIOT || (typeOf(p) === GENERAL && df === 0))) return true;
        screens = 1;
      } else {
        if ((p & BLACK) === theirs && typeOf(p) === CANNON) return true;
        break;
      }
    }
  }
  // Horses: a horse at sq − jump attacks sq when its own leg is free.
  const horse = HORSE | theirs;
  for (const [df, dr, lf, lr] of HORSE_JUMPS) {
    const hf = f - df;
    const hr = r - dr;
    const h = at(hf, hr);
    if (h >= 0 && board[h] === horse && !board[at(hf + lf, hr + lr)]!) return true;
  }
  // Soldiers: from in front (from their side's view), or beside once over the river.
  const soldier = SOLDIER | theirs;
  const ahead = by === "w" ? -1 : 1; // a red soldier attacks upward, so it sits below sq
  const behind = at(f, r + ahead);
  if (behind >= 0 && board[behind] === soldier) return true;
  for (const df of [-1, 1]) {
    const s = at(f + df, r);
    if (s >= 0 && board[s] === soldier && !ownHalf(r, by)) return true;
  }
  return false;
}

export function inCheck(pos: Position, side: Side = pos.turn): boolean {
  const g = generalSquare(pos.board, side);
  return g >= 0 && attacked(pos.board, g, other(side));
}

/* ---------- Moves ---------- */

function pseudoMoves(pos: Position, capturesOnly = false): Move[] {
  const moves: Move[] = [];
  const { board } = pos;
  const side = pos.turn;
  const mine = side === "b" ? BLACK : 0;
  const isMine = (p: number) => p !== 0 && (p & BLACK) === mine;
  const push = (from: number, to: number) => {
    const captured = board[to]!;
    if (capturesOnly && !captured) return;
    moves.push({ from, to, piece: board[from]!, captured });
  };

  for (let from = 0; from < 90; from++) {
    const p = board[from]!;
    if (!isMine(p)) continue;
    const f = fileOf(from);
    const r = rankOf(from);
    switch (typeOf(p)) {
      case GENERAL:
        for (const [df, dr] of ORTHO) {
          const to = at(f + df, r + dr);
          if (to >= 0 && inPalace(f + df, r + dr, side) && !isMine(board[to]!)) push(from, to);
        }
        break;
      case ADVISOR:
        for (const [df, dr] of DIAG) {
          const to = at(f + df, r + dr);
          if (to >= 0 && inPalace(f + df, r + dr, side) && !isMine(board[to]!)) push(from, to);
        }
        break;
      case ELEPHANT:
        for (const [df, dr] of DIAG) {
          const to = at(f + 2 * df, r + 2 * dr);
          if (to < 0 || !ownHalf(r + 2 * dr, side) || isMine(board[to]!)) continue;
          if (!board[at(f + df, r + dr)]!) push(from, to); // the elephant's eye must be clear
        }
        break;
      case HORSE:
        for (const [df, dr, lf, lr] of HORSE_JUMPS) {
          const to = at(f + df, r + dr);
          if (to < 0 || isMine(board[to]!)) continue;
          if (!board[at(f + lf, r + lr)]!) push(from, to); // hobbled when its leg is blocked
        }
        break;
      case CHARIOT:
        for (const [df, dr] of ORTHO) {
          for (let k = 1; ; k++) {
            const to = at(f + df * k, r + dr * k);
            if (to < 0 || isMine(board[to]!)) break;
            push(from, to);
            if (board[to]) break;
          }
        }
        break;
      case CANNON:
        for (const [df, dr] of ORTHO) {
          let jumped = false;
          for (let k = 1; ; k++) {
            const to = at(f + df * k, r + dr * k);
            if (to < 0) break;
            const q = board[to]!;
            if (!jumped) {
              if (!q) push(from, to);
              else jumped = true;
            } else if (q) {
              if (!isMine(q)) push(from, to);
              break;
            }
          }
        }
        break;
      case SOLDIER: {
        const fwd = side === "w" ? 1 : -1;
        const one = at(f, r + fwd);
        if (one >= 0 && !isMine(board[one]!)) push(from, one);
        if (!ownHalf(r, side)) {
          for (const df of [-1, 1]) {
            const to = at(f + df, r);
            if (to >= 0 && !isMine(board[to]!)) push(from, to);
          }
        }
        break;
      }
    }
  }
  return moves;
}

/** The position after a move (not checked for legality: use `legalMoves` for that). */
export function play(pos: Position, m: Move): Position {
  const board = pos.board.slice();
  board[m.to] = m.piece;
  board[m.from] = 0;
  return { board, turn: other(pos.turn), quiet: m.captured ? 0 : pos.quiet + 1, fullmove: pos.fullmove + (pos.turn === "b" ? 1 : 0) };
}

/** Legal: the mover's general is not left attacked (which also rules out facing generals). */
export function legalMoves(pos: Position, capturesOnly = false): Move[] {
  return pseudoMoves(pos, capturesOnly).filter((m) => !inCheck(play(pos, m), pos.turn));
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

/** ICCS coordinates: "h2e2". */
export const toIccs = (m: Move) => squareName(m.from) + squareName(m.to);
export function fromIccs(pos: Position, text: string): Move | null {
  const t = text.trim().toLowerCase().replace("-", "");
  return legalMoves(pos).find((m) => toIccs(m) === t) ?? null;
}

/**
 * Files are counted from each player's own right: red's 1 is file i, black's 1 is file a.
 * Moves read piece, file, direction (forward, back, across) and then a distance (pieces that move
 * straight) or the file they land on (horses, elephants, advisors, and any move across).
 */
interface Parts {
  /** The piece, or front/back (and middle) when two or more of the same stand on one file. */
  readonly which: { kind: "file"; file: number } | { kind: "order"; index: number; count: number };
  readonly dir: "+" | "-" | "=";
  readonly arg: number;
}

const fileNumber = (file: number, side: Side) => (side === "w" ? 9 - file : file + 1);

function moveParts(pos: Position, m: Move): Parts {
  const side = sideOf(m.piece);
  const f = fileOf(m.from);
  const fwd = side === "w" ? 1 : -1;
  const dRank = (rankOf(m.to) - rankOf(m.from)) * fwd;
  const dir = dRank > 0 ? "+" : dRank < 0 ? "-" : "=";
  const t = typeOf(m.piece);
  const diagonal = t === HORSE || t === ELEPHANT || t === ADVISOR;
  const arg = dir === "=" || diagonal ? fileNumber(fileOf(m.to), side) : Math.abs(dRank);
  // Same pieces on the same file: count them from the front (the side nearest the enemy).
  const twins: number[] = [];
  for (let r = 0; r < 10; r++) if (pos.board[r * 9 + f] === m.piece) twins.push(r * 9 + f);
  if (twins.length > 1 && t !== ADVISOR && t !== ELEPHANT) {
    twins.sort((a, b) => (rankOf(b) - rankOf(a)) * fwd);
    return { which: { kind: "order", index: twins.indexOf(m.from), count: twins.length }, dir, arg };
  }
  return { which: { kind: "file", file: fileNumber(f, side) }, dir, arg };
}

const WXF_LETTER = ["", "K", "A", "E", "H", "R", "C", "P"];

/** WXF notation: "C2=5", "H8+7", "+R-1". */
export function toWxf(pos: Position, m: Move): string {
  const { which, dir, arg } = moveParts(pos, m);
  const letter = WXF_LETTER[typeOf(m.piece)]!;
  if (which.kind === "file") return `${letter}${which.file}${dir}${arg}`;
  const tag = which.count === 2 ? (which.index === 0 ? "+" : "-") : which.index === 0 ? "+" : which.index === which.count - 1 ? "-" : String(which.index + 1);
  return `${tag}${letter}${dir}${arg}`;
}

const RED_NAMES = ["", "帥", "仕", "相", "傌", "俥", "炮", "兵"];
const BLACK_NAMES = ["", "將", "士", "象", "馬", "車", "砲", "卒"];
/** Each side's own names for its pieces. */
export const pieceName = (p: number) => (p & BLACK ? BLACK_NAMES : RED_NAMES)[typeOf(p)]!;
const RED_NUM = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const BLACK_NUM = ["", "１", "２", "３", "４", "５", "６", "７", "８", "９"];

/** Traditional notation, as a Chinese scoresheet writes it: "炮二平五", "馬８進７", "前俥退一". */
export function toChinese(pos: Position, m: Move): string {
  const { which, dir, arg } = moveParts(pos, m);
  const side = sideOf(m.piece);
  const nums = side === "w" ? RED_NUM : BLACK_NUM;
  const verb = dir === "+" ? "進" : dir === "-" ? "退" : "平";
  const name = pieceName(m.piece);
  if (which.kind === "file") return `${name}${nums[which.file]}${verb}${nums[arg]}`;
  const tag = which.count === 2 ? (which.index === 0 ? "前" : "後") : which.index === 0 ? "前" : which.index === which.count - 1 ? "後" : "中";
  return `${tag}${name}${verb}${nums[arg]}`;
}
