import { CANNON, CHARIOT, HORSE, SOLDIER, START_FEN, fromFen, inCheck, legalMoves, play, positionKey, toChinese, toFen, toWxf, typeOf } from "./rules.ts";
import type { Move, Position, Side } from "./rules.ts";

/**
 * A game of xiangqi: the moves so far, the positions they made, and how it ended. Plain data
 * that never changes in place.
 *
 * Endings follow the common Asian rules in simplified form:
 *  - no legal move loses, in check or not (there is no stalemate draw in xiangqi);
 *  - a position seen three times ends the game: if one side checked on every move of the cycle
 *    and the other didn't, the side giving perpetual check loses; otherwise it is a draw;
 *  - 60 moves each (120 plies) without a capture is a draw, and so is a board where neither side
 *    has a piece that can cross the river.
 */

export type Ending =
  | { readonly result: "1-0" | "0-1"; readonly reason: "checkmate" | "stalemate" | "perpetual check" | "resignation" | "time" }
  | { readonly result: "1/2-1/2"; readonly reason: "repetition" | "no captures" | "insufficient material" | "agreement" };

export interface PlayedMove {
  readonly move: Move;
  /** WXF ("C2=5") and the Chinese scoresheet ("炮二平五"). */
  readonly wxf: string;
  readonly chinese: string;
  /** Did it give check? (Needed for the perpetual-check rule.) */
  readonly check: boolean;
}

export interface Game {
  readonly start: string;
  readonly positions: readonly Position[];
  readonly moves: readonly PlayedMove[];
  readonly ending: Ending | null;
}

export const NO_CAPTURE_PLIES = 120;

export function newGame(fen: string = START_FEN): Game {
  return { start: fen, positions: [fromFen(fen)], moves: [], ending: null };
}

export const current = (game: Game): Position => game.positions[game.positions.length - 1]!;

const winFor = (side: Side) => (side === "w" ? "1-0" : "0-1");

/** Plays a legal move (found by `legalMoves`), notes it, and ends the game when the rules say so. */
export function move(game: Game, m: Move): Game {
  if (game.ending) throw new Error("The game is over");
  const pos = current(game);
  const found = legalMoves(pos).find((x) => x.from === m.from && x.to === m.to);
  if (!found) throw new Error("Not a legal move");
  const after = play(pos, found);
  const played: PlayedMove = { move: found, wxf: toWxf(pos, found), chinese: toChinese(pos, found), check: inCheck(after) };
  const next: Game = { ...game, positions: [...game.positions, after], moves: [...game.moves, played] };
  return { ...next, ending: boardEnding(next) };
}

/** What the board says: mate (or no move at all), perpetual check, repetition, or a dead draw. */
export function boardEnding(game: Game): Ending | null {
  const pos = current(game);
  if (legalMoves(pos).length === 0) return { result: winFor(pos.turn === "w" ? "b" : "w"), reason: inCheck(pos) ? "checkmate" : "stalemate" };
  if (insufficientMaterial(pos)) return { result: "1/2-1/2", reason: "insufficient material" };
  const key = positionKey(pos);
  const seen: number[] = [];
  game.positions.forEach((p, i) => {
    if (positionKey(p) === key) seen.push(i);
  });
  if (seen.length >= 3) {
    // The moves of the cycle: from the first time the position stood to now.
    const cycle = game.moves.slice(seen[0]!);
    const first = fromFen(game.start).turn;
    const moverAt = (plyIndex: number): Side => ((plyIndex % 2 === 0) === (first === "w") ? "w" : "b");
    const allChecks = (side: Side) => cycle.every((m, i) => moverAt(seen[0]! + i) !== side || m.check);
    const red = allChecks("w");
    const black = allChecks("b");
    if (red && !black) return { result: "0-1", reason: "perpetual check" };
    if (black && !red) return { result: "1-0", reason: "perpetual check" };
    return { result: "1/2-1/2", reason: "repetition" };
  }
  if (pos.quiet >= NO_CAPTURE_PLIES) return { result: "1/2-1/2", reason: "no captures" };
  return null;
}

/** Neither side has a chariot, horse, cannon or soldier: nothing can ever give check. */
export function insufficientMaterial(pos: Position): boolean {
  for (let sq = 0; sq < 90; sq++) {
    const t = typeOf(pos.board[sq]!);
    if (t === CHARIOT || t === HORSE || t === CANNON || t === SOLDIER) return false;
  }
  return true;
}

export function resign(game: Game, side: Side): Game {
  return game.ending ? game : { ...game, ending: { result: winFor(side === "w" ? "b" : "w"), reason: "resignation" } };
}

export function agreeDraw(game: Game): Game {
  return game.ending ? game : { ...game, ending: { result: "1/2-1/2", reason: "agreement" } };
}

/** A flag fell: the side out of time loses. */
export function timeOut(game: Game, side: Side): Game {
  return game.ending ? game : { ...game, ending: { result: winFor(side === "w" ? "b" : "w"), reason: "time" } };
}

/** Takes back the last `plies` half-moves. */
export function takeBack(game: Game, plies = 1): Game {
  const n = Math.max(0, Math.min(plies, game.moves.length));
  if (n === 0) return game;
  return { ...game, positions: game.positions.slice(0, -n), moves: game.moves.slice(0, -n), ending: null };
}

/** "1. C2=5 H8+7 2. H2+3 R9=8", or the Chinese scoresheet. */
export function moveList(game: Game, style: "wxf" | "chinese" = "wxf"): string {
  const first = fromFen(game.start);
  let number = first.fullmove;
  let red = first.turn === "w";
  const parts: string[] = [];
  game.moves.forEach((m, i) => {
    const text = style === "wxf" ? m.wxf : m.chinese;
    if (red) parts.push(`${number}. ${text}`);
    else parts.push(i === 0 ? `${number}... ${text}` : text);
    if (!red) number++;
    red = !red;
  });
  return parts.join(" ");
}

/** The current position's FEN. */
export const fenOf = (game: Game) => toFen(current(game));
