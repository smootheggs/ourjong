import { BISHOP, BLACK, KING, KNIGHT, START_FEN, fromFen, inCheck, legalMoves, play, positionKey, toFen, toSan, typeOf } from "./rules.ts";
import type { Move, Position, Side } from "./rules.ts";

/**
 * A game of chess: the moves so far, the positions they made, and how it ended. Like a
 * position, a game is plain data that never changes in place.
 */

export type Ending =
  | { readonly result: "1-0" | "0-1"; readonly reason: "checkmate" | "resignation" | "time" }
  | { readonly result: "1/2-1/2"; readonly reason: "stalemate" | "repetition" | "fifty moves" | "insufficient material" | "agreement" | "time vs. insufficient material" };

export interface PlayedMove {
  readonly move: Move;
  readonly san: string;
}

export interface Game {
  readonly start: string;
  readonly positions: readonly Position[];
  readonly moves: readonly PlayedMove[];
  readonly ending: Ending | null;
}

export function newGame(fen: string = START_FEN): Game {
  return { start: fen, positions: [fromFen(fen)], moves: [], ending: null };
}

export const current = (game: Game): Position => game.positions[game.positions.length - 1]!;

/** Plays a legal move (found by `legalMoves`), notes it, and ends the game when the board says so. */
export function move(game: Game, m: Move): Game {
  if (game.ending) throw new Error("The game is over");
  const pos = current(game);
  const legal = legalMoves(pos);
  const found = legal.find((x) => x.from === m.from && x.to === m.to && x.promotion === m.promotion);
  if (!found) throw new Error("Not a legal move");
  const san = toSan(pos, found, legal);
  const next: Game = { ...game, positions: [...game.positions, play(pos, found)], moves: [...game.moves, { move: found, san }] };
  return { ...next, ending: boardEnding(next) };
}

/** What the board itself says: mate, stalemate, or a draw by rule. */
export function boardEnding(game: Game): Ending | null {
  const pos = current(game);
  if (legalMoves(pos).length === 0) {
    return inCheck(pos) ? { result: pos.turn === "w" ? "0-1" : "1-0", reason: "checkmate" } : { result: "1/2-1/2", reason: "stalemate" };
  }
  if (insufficientMaterial(pos)) return { result: "1/2-1/2", reason: "insufficient material" };
  if (pos.halfmove >= 100) return { result: "1/2-1/2", reason: "fifty moves" };
  const key = positionKey(pos);
  if (game.positions.filter((p) => positionKey(p) === key).length >= 3) return { result: "1/2-1/2", reason: "repetition" };
  return null;
}

/** Neither side can mate: kings alone, or a king with one minor piece, or bishops all on one colour. */
export function insufficientMaterial(pos: Position): boolean {
  const pieces: { type: number; sq: number }[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq]!;
    if (p && typeOf(p) !== KING) pieces.push({ type: typeOf(p), sq });
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1) return pieces[0]!.type === KNIGHT || pieces[0]!.type === BISHOP;
  if (pieces.every((p) => p.type === BISHOP)) {
    const colours = new Set(pieces.map((p) => ((p.sq >> 3) + (p.sq & 7)) % 2));
    return colours.size === 1;
  }
  return false;
}

/** Can this side still mate at all? (A flag fall against bare material is a draw.) */
export function canMate(pos: Position, side: Side): boolean {
  const mine = side === "b" ? BLACK : 0;
  const pieces: number[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq]!;
    if (p && (p & BLACK) === mine && typeOf(p) !== KING) pieces.push(typeOf(p));
  }
  if (pieces.length === 0) return false;
  return !(pieces.length === 1 && (pieces[0] === KNIGHT || pieces[0] === BISHOP));
}

export function resign(game: Game, side: Side): Game {
  return game.ending ? game : { ...game, ending: { result: side === "w" ? "0-1" : "1-0", reason: "resignation" } };
}

export function agreeDraw(game: Game): Game {
  return game.ending ? game : { ...game, ending: { result: "1/2-1/2", reason: "agreement" } };
}

/** A flag fell: the side out of time loses, unless the other side can't mate. */
export function timeOut(game: Game, side: Side): Game {
  if (game.ending) return game;
  const winner: Side = side === "w" ? "b" : "w";
  if (!canMate(current(game), winner)) return { ...game, ending: { result: "1/2-1/2", reason: "time vs. insufficient material" } };
  return { ...game, ending: { result: side === "w" ? "0-1" : "1-0", reason: "time" } };
}

/** Takes back the last `plies` half-moves. */
export function takeBack(game: Game, plies = 1): Game {
  const n = Math.max(0, Math.min(plies, game.moves.length));
  if (n === 0) return game;
  return { ...game, positions: game.positions.slice(0, -n), moves: game.moves.slice(0, -n), ending: null };
}

/** "1. e4 e5 2. Nf3 Nc6" */
export function moveList(game: Game): string {
  const first = fromFen(game.start);
  let number = first.fullmove;
  let white = first.turn === "w";
  const parts: string[] = [];
  game.moves.forEach((m, i) => {
    if (white) parts.push(`${number}. ${m.san}`);
    else parts.push(i === 0 ? `${number}... ${m.san}` : m.san);
    if (!white) number++;
    white = !white;
  });
  return parts.join(" ");
}

/** The game as PGN, to copy into any chess program. */
export function toPgn(game: Game, tags: { white?: string; black?: string; date?: Date } = {}): string {
  const d = tags.date ?? new Date();
  const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  const result = game.ending?.result ?? "*";
  const header = [
    `[Event "SlothLynx"]`,
    `[Site "SlothLynx"]`,
    `[Date "${date}"]`,
    `[White "${(tags.white ?? "White").replace(/"/g, "'")}"]`,
    `[Black "${(tags.black ?? "Black").replace(/"/g, "'")}"]`,
    `[Result "${result}"]`,
    ...(game.start !== START_FEN ? [`[SetUp "1"]`, `[FEN "${game.start}"]`] : []),
  ];
  return `${header.join("\n")}\n\n${moveList(game)} ${result}\n`;
}

/** The current position's FEN. */
export const fenOf = (game: Game) => toFen(current(game));
