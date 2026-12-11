/**
 * Shogi rules: positions, legal moves (drops and promotions included), check, and notation (SFEN,
 * USI coordinates, Western and Japanese).
 *
 * The board is 9 × 9: square = row × 9 + col, where row 0 is rank a (一, gote's back rank, at the
 * top) and col 0 is file 9 (on sente's left). Sente ("b", black in SFEN) moves first and up the
 * board; gote ("w") moves down. Pieces are 1 pawn, 2 lance, 3 knight, 4 silver, 5 gold, 6 bishop,
 * 7 rook, 8 king; +8 is the promoted piece (9 tokin … 15 dragon), and +16 marks gote's pieces.
 * Each side's pieces in hand are counted by type (1–7). Positions are plain data and never change.
 */

export const PAWN = 1;
export const LANCE = 2;
export const KNIGHT = 3;
export const SILVER = 4;
export const GOLD = 5;
export const BISHOP = 6;
export const ROOK = 7;
export const KING = 8;
export const PROMOTED = 8;
export const GOTE = 16;

export type Side = "b" | "w";

export interface Position {
  /** 81 squares, 0 for empty. */
  readonly board: Int8Array;
  /** Pieces in hand: hands.b[type] for sente, hands.w[type] for gote (types 1–7). */
  readonly hands: { readonly b: readonly number[]; readonly w: readonly number[] };
  readonly turn: Side;
  readonly ply: number;
}

export interface Move {
  /** The square moved from, or -1 for a drop. */
  readonly from: number;
  readonly to: number;
  /** The piece as it was before moving (for a drop, the piece dropped). */
  readonly piece: number;
  readonly captured: number;
  readonly promote: boolean;
}

export const typeOf = (p: number) => p & 15;
/** A piece's unpromoted kind (a dragon is a rook), for hands and names. */
export const baseOf = (p: number) => {
  const t = p & 15;
  return t > PROMOTED ? t - PROMOTED : t;
};
export const sideOf = (p: number): Side => (p & GOTE ? "w" : "b");
export const isPromoted = (p: number) => (p & 15) > PROMOTED;
export const other = (s: Side): Side => (s === "b" ? "w" : "b");
export const rowOf = (sq: number) => Math.floor(sq / 9);
export const colOf = (sq: number) => sq % 9;
const at = (row: number, col: number) => (row >= 0 && row < 9 && col >= 0 && col < 9 ? row * 9 + col : -1);
const owner = (s: Side) => (s === "w" ? GOTE : 0);

/** "7f": file digit and rank letter, as USI and Western notation write squares. */
export const squareName = (sq: number) => `${9 - colOf(sq)}${"abcdefghi"[rowOf(sq)]}`;
export function squareOf(name: string): number {
  const file = Number(name[0]);
  const row = "abcdefghi".indexOf(name[1] ?? "");
  return name.length !== 2 || !(file >= 1 && file <= 9) || row < 0 ? -1 : at(row, 9 - file);
}

/** Rows (from the mover's view) where its pieces may promote: the far three. */
const inZone = (row: number, s: Side) => (s === "b" ? row <= 2 : row >= 6);
/** Can't move again from here unpromoted: pawns and lances on the last row, knights on the last two. */
function stuck(type: number, row: number, s: Side): boolean {
  const fromFar = s === "b" ? row : 8 - row;
  return ((type === PAWN || type === LANCE) && fromFar === 0) || (type === KNIGHT && fromFar <= 1);
}

/* ---------- SFEN ---------- */

export const START_SFEN = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";
const LETTERS = " plnsgbrk";

export function fromSfen(sfen: string): Position {
  const [placement, turn = "b", hand = "-", ply = "1"] = sfen.trim().split(/\s+/);
  const board = new Int8Array(81);
  const rows = (placement ?? "").split("/");
  if (rows.length !== 9) throw new Error(`Bad SFEN: ${sfen}`);
  rows.forEach((text, row) => {
    let col = 0;
    let plus = false;
    for (const ch of text) {
      if (ch === "+") {
        plus = true;
        continue;
      }
      if (/\d/.test(ch)) {
        col += Number(ch);
        continue;
      }
      const t = LETTERS.indexOf(ch.toLowerCase());
      if (t < 1 || col > 8) throw new Error(`Bad SFEN: ${sfen}`);
      board[row * 9 + col] = (plus ? t + PROMOTED : t) | (ch === ch.toLowerCase() ? GOTE : 0);
      plus = false;
      col++;
    }
    if (col !== 9) throw new Error(`Bad SFEN: ${sfen}`);
  });
  const b = [0, 0, 0, 0, 0, 0, 0, 0];
  const w = [0, 0, 0, 0, 0, 0, 0, 0];
  if (hand !== "-") {
    for (const m of hand.matchAll(/(\d*)([PLNSGBRplnsgbr])/g)) {
      const t = LETTERS.indexOf(m[2]!.toLowerCase());
      const n = m[1] ? Number(m[1]) : 1;
      (m[2] === m[2]!.toUpperCase() ? b : w)[t] += n;
    }
  }
  return { board, hands: { b, w }, turn: turn === "w" ? "w" : "b", ply: Number(ply) || 1 };
}

function placementOf(board: Int8Array): string {
  const rows: string[] = [];
  for (let row = 0; row < 9; row++) {
    let text = "";
    let empty = 0;
    for (let col = 0; col < 9; col++) {
      const p = board[row * 9 + col]!;
      if (!p) {
        empty++;
        continue;
      }
      if (empty) text += empty;
      empty = 0;
      const ch = LETTERS[baseOf(p)]!;
      text += (isPromoted(p) ? "+" : "") + (p & GOTE ? ch : ch.toUpperCase());
    }
    if (empty) text += empty;
    rows.push(text);
  }
  return rows.join("/");
}

function handText(pos: Position): string {
  let text = "";
  for (const [side, upper] of [
    ["b", true],
    ["w", false],
  ] as const) {
    for (const t of [ROOK, BISHOP, GOLD, SILVER, KNIGHT, LANCE, PAWN]) {
      const n = pos.hands[side][t]!;
      if (n > 0) text += (n > 1 ? n : "") + (upper ? LETTERS[t]!.toUpperCase() : LETTERS[t]!);
    }
  }
  return text || "-";
}

export const toSfen = (pos: Position) => `${placementOf(pos.board)} ${pos.turn} ${handText(pos)} ${pos.ply}`;
/** Board, hands and side to move: what repetition compares. */
export const positionKey = (pos: Position) => `${placementOf(pos.board)} ${pos.turn} ${handText(pos)}`;

/* ---------- How pieces move ---------- */

type Step = readonly [number, number];
const GOLD_STEPS: readonly Step[] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, 0],
];
const SILVER_STEPS: readonly Step[] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const ORTHO: readonly Step[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const DIAG: readonly Step[] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const KING_STEPS: readonly Step[] = [...ORTHO, ...DIAG];

/** Single steps, for sente (gote's are mirrored), by piece type. */
const STEPS: Record<number, readonly Step[]> = {
  [PAWN]: [[-1, 0]],
  [SILVER]: SILVER_STEPS,
  [GOLD]: GOLD_STEPS,
  [KING]: KING_STEPS,
  [PAWN + PROMOTED]: GOLD_STEPS,
  [LANCE + PROMOTED]: GOLD_STEPS,
  [KNIGHT + PROMOTED]: GOLD_STEPS,
  [SILVER + PROMOTED]: GOLD_STEPS,
  [BISHOP + PROMOTED]: ORTHO,
  [ROOK + PROMOTED]: DIAG,
};
/** Slides, for sente. */
const SLIDES: Record<number, readonly Step[]> = {
  [LANCE]: [[-1, 0]],
  [BISHOP]: DIAG,
  [ROOK]: ORTHO,
  [BISHOP + PROMOTED]: DIAG,
  [ROOK + PROMOTED]: ORTHO,
};

export function kingSquare(board: Int8Array, side: Side): number {
  const k = KING | owner(side);
  for (let sq = 0; sq < 81; sq++) if (board[sq] === k) return sq;
  return -1;
}

/** Is `sq` attacked by any piece of `by`? */
export function attacked(board: Int8Array, sq: number, by: Side): boolean {
  const r = rowOf(sq);
  const c = colOf(sq);
  const theirs = owner(by);
  const flip = by === "b" ? 1 : -1;
  // Steps: a piece at sq − step attacks sq.
  for (const [dr, dc] of KING_STEPS) {
    const q = at(r - dr, c - dc);
    if (q < 0) continue;
    const p = board[q]!;
    if (!p || (p & GOTE) !== theirs) continue;
    const steps = STEPS[typeOf(p)];
    if (steps && steps.some(([sr, sc]) => sr * flip === dr && sc === dc)) return true;
  }
  // Knights jump two forward and one across.
  for (const dc of [-1, 1]) {
    const q = at(r + 2 * flip, c - dc);
    if (q >= 0 && board[q] === (KNIGHT | theirs)) return true;
  }
  // Slides: the first piece along each line.
  for (const [dr, dc] of KING_STEPS) {
    for (let k = 1; ; k++) {
      const q = at(r + dr * k, c + dc * k);
      if (q < 0) break;
      const p = board[q]!;
      if (!p) continue;
      if ((p & GOTE) === theirs) {
        const slides = SLIDES[typeOf(p)];
        // The attacker moves by (−dr, −dc) to reach sq.
        if (slides && slides.some(([sr, sc]) => sr * flip === -dr && sc === -dc)) return true;
      }
      break;
    }
  }
  return false;
}

export function inCheck(pos: Position, side: Side = pos.turn): boolean {
  const k = kingSquare(pos.board, side);
  return k >= 0 && attacked(pos.board, k, other(side));
}

function pseudoMoves(pos: Position, capturesOnly: boolean): Move[] {
  const moves: Move[] = [];
  const { board } = pos;
  const side = pos.turn;
  const mine = owner(side);
  const flip = side === "b" ? 1 : -1;
  const isMine = (p: number) => p !== 0 && (p & GOTE) === mine;
  const add = (from: number, to: number) => {
    const piece = board[from]!;
    const captured = board[to]!;
    if (capturesOnly && !captured) return;
    const t = typeOf(piece);
    const canPromote = t < KING && t !== GOLD && (inZone(rowOf(from), side) || inZone(rowOf(to), side));
    if (canPromote) moves.push({ from, to, piece, captured, promote: true });
    if (!canPromote || !stuck(t, rowOf(to), side)) moves.push({ from, to, piece, captured, promote: false });
  };
  for (let from = 0; from < 81; from++) {
    const p = board[from]!;
    if (!isMine(p)) continue;
    const t = typeOf(p);
    const r = rowOf(from);
    const c = colOf(from);
    for (const [dr, dc] of STEPS[t] ?? []) {
      const to = at(r + dr * flip, c + dc);
      if (to >= 0 && !isMine(board[to]!)) add(from, to);
    }
    if (t === KNIGHT) {
      for (const dc of [-1, 1]) {
        const to = at(r - 2 * flip, c + dc);
        if (to >= 0 && !isMine(board[to]!)) add(from, to);
      }
    }
    for (const [dr, dc] of SLIDES[t] ?? []) {
      for (let k = 1; ; k++) {
        const to = at(r + dr * flip * k, c + dc * k);
        if (to < 0 || isMine(board[to]!)) break;
        add(from, to);
        if (board[to]) break;
      }
    }
  }
  if (capturesOnly) return moves;
  // Drops.
  const hand = pos.hands[side];
  const pawnFiles = new Set<number>();
  for (let sq = 0; sq < 81; sq++) if (board[sq] === (PAWN | mine)) pawnFiles.add(colOf(sq));
  for (let t = PAWN; t <= ROOK; t++) {
    if (!hand[t]) continue;
    for (let to = 0; to < 81; to++) {
      if (board[to]) continue;
      if (stuck(t, rowOf(to), side)) continue; // a piece that could never move again
      if (t === PAWN && pawnFiles.has(colOf(to))) continue; // nifu: two pawns on one file
      moves.push({ from: -1, to, piece: t | mine, captured: 0, promote: false });
    }
  }
  return moves;
}

/** The position after a move (not checked for legality: use `legalMoves` for that). */
export function play(pos: Position, m: Move): Position {
  const board = pos.board.slice();
  const side = pos.turn;
  const hand = pos.hands[side].slice();
  if (m.from < 0) {
    hand[baseOf(m.piece)]!--;
    board[m.to] = m.piece;
  } else {
    board[m.from] = 0;
    board[m.to] = m.promote ? m.piece + PROMOTED : m.piece;
    if (m.captured) hand[baseOf(m.captured)]!++;
  }
  const hands = side === "b" ? { b: hand, w: pos.hands.w } : { b: pos.hands.b, w: hand };
  return { board, hands, turn: other(side), ply: pos.ply + 1 };
}

/** Every legal move: the king not left in check, and no pawn drop that mates (uchifuzume). */
export function legalMoves(pos: Position, capturesOnly = false): Move[] {
  const out: Move[] = [];
  for (const m of pseudoMoves(pos, capturesOnly)) {
    const after = play(pos, m);
    if (inCheck(after, pos.turn)) continue;
    if (m.from < 0 && typeOf(m.piece) === PAWN && inCheck(after) && !hasLegalMove(after)) continue;
    out.push(m);
  }
  return out;
}

/** Any legal move at all (stops at the first). */
export function hasLegalMove(pos: Position): boolean {
  for (const m of pseudoMoves(pos, false)) {
    const after = play(pos, m);
    if (inCheck(after, pos.turn)) continue;
    // (Whether this move would itself be an illegal mating pawn drop doesn't matter: a pawn drop
    // can't answer the check it would have to answer and also mate.)
    return true;
  }
  return false;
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

/** USI: "7g7f", "8h2b+", "P*5e". */
export function toUsi(m: Move): string {
  if (m.from < 0) return `${LETTERS[baseOf(m.piece)]!.toUpperCase()}*${squareName(m.to)}`;
  return `${squareName(m.from)}${squareName(m.to)}${m.promote ? "+" : ""}`;
}
export function fromUsi(pos: Position, text: string): Move | null {
  const t = text.trim();
  return legalMoves(pos).find((m) => toUsi(m) === t) ?? null;
}

const WESTERN = ["", "P", "L", "N", "S", "G", "B", "R", "K"];

/** Western notation: "P-7f", "Bx2b+", "S*5e", "N-3c=", "G6a-5b" (origin only when needed). */
export function toWestern(pos: Position, m: Move, legal: readonly Move[] = legalMoves(pos)): string {
  const letter = (isPromoted(m.piece) ? "+" : "") + WESTERN[baseOf(m.piece)]!;
  if (m.from < 0) return `${letter}*${squareName(m.to)}`;
  const rivals = legal.some((o) => o.from >= 0 && o.from !== m.from && o.to === m.to && o.piece === m.piece);
  // A drop of the same kind to the same square would also be "P-5e"-like; the "*" keeps them apart.
  const origin = rivals ? squareName(m.from) : "";
  const t = typeOf(m.piece);
  const couldPromote = t < KING && t !== GOLD && !isPromoted(m.piece) && (inZone(rowOf(m.from), pos.turn) || inZone(rowOf(m.to), pos.turn));
  return `${letter}${origin}${m.captured ? "x" : "-"}${squareName(m.to)}${m.promote ? "+" : couldPromote ? "=" : ""}`;
}

const KANJI = ["", "歩", "香", "桂", "銀", "金", "角", "飛", "玉", "と", "成香", "成桂", "成銀", "", "馬", "龍"];
/** A piece's name as printed on it: 歩 … 飛, 王/玉, and the promoted と, 杏, 圭, 全, 馬, 龍. */
export const PIECE_FACE = ["", "歩", "香", "桂", "銀", "金", "角", "飛", "玉", "と", "杏", "圭", "全", "", "馬", "龍"];
const WIDE = ["", "１", "２", "３", "４", "５", "６", "７", "８", "９"];
const RANK_KANJI = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];

/** Japanese notation, as a kifu writes it: "▲７六歩", "△同　角", "▲５五銀打", "▲２三歩成". */
export function toJapanese(pos: Position, m: Move, previous: Move | null = null): string {
  const mark = pos.turn === "b" ? "▲" : "△";
  const square = previous && previous.to === m.to ? "同　" : `${WIDE[9 - colOf(m.to)]}${RANK_KANJI[rowOf(m.to)]}`;
  const name = KANJI[typeOf(m.piece)]!;
  if (m.from < 0) {
    const onBoardCanReach = legalMoves(pos).some((o) => o.from >= 0 && o.to === m.to && baseOf(o.piece) === baseOf(m.piece) && !isPromoted(o.piece));
    return `${mark}${square}${name}${onBoardCanReach ? "打" : ""}`;
  }
  const t = typeOf(m.piece);
  const couldPromote = t < KING && t !== GOLD && !isPromoted(m.piece) && (inZone(rowOf(m.from), pos.turn) || inZone(rowOf(m.to), pos.turn));
  return `${mark}${square}${name}${m.promote ? "成" : couldPromote ? "不成" : ""}`;
}
