import { START_SFEN, fromSfen, inCheck, legalMoves, play, positionKey, toJapanese, toSfen, toWestern } from "./rules.ts";
import type { Move, Position, Side } from "./rules.ts";

/**
 * A game of shogi: the moves so far, the positions they made, and how it ended.
 *
 *  - No legal move loses (checkmate; shogi has no stalemate draw).
 *  - Sennichite: the same position (board, hands, side to move) four times ends the game. If one
 *    side checked on every move of the cycle, that side loses; otherwise it is a draw.
 */
export type Ending = { readonly winner: Side; readonly reason: "checkmate" | "perpetual check" | "resignation" | "time" } | { readonly winner: null; readonly reason: "repetition" | "agreement" };

export interface PlayedMove {
  readonly move: Move;
  readonly western: string;
  readonly japanese: string;
  readonly check: boolean;
}

export interface Game {
  readonly start: string;
  readonly positions: readonly Position[];
  readonly moves: readonly PlayedMove[];
  readonly ending: Ending | null;
}

export function newGame(sfen: string = START_SFEN): Game {
  return { start: sfen, positions: [fromSfen(sfen)], moves: [], ending: null };
}

export const current = (game: Game): Position => game.positions[game.positions.length - 1]!;
const otherSide = (s: Side): Side => (s === "b" ? "w" : "b");

export function move(game: Game, m: Move): Game {
  if (game.ending) throw new Error("The game is over");
  const pos = current(game);
  const legal = legalMoves(pos);
  const found = legal.find((x) => x.from === m.from && x.to === m.to && x.promote === m.promote && x.piece === m.piece);
  if (!found) throw new Error("Not a legal move");
  const after = play(pos, found);
  const previous = game.moves[game.moves.length - 1]?.move ?? null;
  const played: PlayedMove = { move: found, western: toWestern(pos, found, legal), japanese: toJapanese(pos, found, previous), check: inCheck(after) };
  const next: Game = { ...game, positions: [...game.positions, after], moves: [...game.moves, played] };
  return { ...next, ending: boardEnding(next) };
}

export function boardEnding(game: Game): Ending | null {
  const pos = current(game);
  if (legalMoves(pos).length === 0) return { winner: otherSide(pos.turn), reason: "checkmate" };
  const key = positionKey(pos);
  const seen: number[] = [];
  game.positions.forEach((p, i) => {
    if (positionKey(p) === key) seen.push(i);
  });
  if (seen.length >= 4) {
    const cycle = game.moves.slice(seen[0]!);
    const first = game.positions[seen[0]!]!.turn;
    const moverAt = (i: number): Side => (i % 2 === 0 ? first : otherSide(first));
    const allChecks = (side: Side) => cycle.every((m, i) => moverAt(i) !== side || m.check);
    const b = allChecks("b");
    const w = allChecks("w");
    if (b && !w) return { winner: "w", reason: "perpetual check" };
    if (w && !b) return { winner: "b", reason: "perpetual check" };
    return { winner: null, reason: "repetition" };
  }
  return null;
}

export function resign(game: Game, side: Side): Game {
  return game.ending ? game : { ...game, ending: { winner: otherSide(side), reason: "resignation" } };
}
export function agreeDraw(game: Game): Game {
  return game.ending ? game : { ...game, ending: { winner: null, reason: "agreement" } };
}
export function timeOut(game: Game, side: Side): Game {
  return game.ending ? game : { ...game, ending: { winner: otherSide(side), reason: "time" } };
}
export function takeBack(game: Game, plies = 1): Game {
  const n = Math.max(0, Math.min(plies, game.moves.length));
  if (n === 0) return game;
  return { ...game, positions: game.positions.slice(0, -n), moves: game.moves.slice(0, -n), ending: null };
}

/** "1. P-7f P-3d 2. P-2f …" (numbered by sente's moves). */
export function moveList(game: Game): string {
  const parts: string[] = [];
  const firstTurn = game.positions[0]!.turn;
  game.moves.forEach((m, i) => {
    const senteMove = (i % 2 === 0) === (firstTurn === "b");
    const n = Math.floor(i / 2) + 1;
    if (senteMove) parts.push(`${n}. ${m.western}`);
    else parts.push(i === 0 ? `${n}... ${m.western}` : m.western);
  });
  return parts.join(" ");
}

/** The kifu: one Japanese move per line, numbered. */
export function kifu(game: Game): string {
  return game.moves.map((m, i) => `${String(i + 1).padStart(3, " ")} ${m.japanese}`).join("\n");
}

export const sfenOf = (game: Game) => toSfen(current(game));
