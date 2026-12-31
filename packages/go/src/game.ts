import { BLACK, EMPTY, PASS, WHITE, newPosition, pointName, tryPlay } from "./board.ts";
import type { GoPosition, Stone } from "./board.ts";
import { DEFAULT_KOMI, scoreArea } from "./scoring.ts";
import type { GoScore } from "./scoring.ts";

/**
 * A game of Go: the positions so far, the moves, the komi, and how it ended. Two passes in a row
 * stop play for counting; the players then mark dead stones and agree (or resume play).
 */

export type GoEnding =
  | { readonly winner: Stone; readonly reason: "resignation" | "time" }
  | { readonly winner: Stone | null; readonly reason: "count"; readonly score: GoScore };

export interface GoGame {
  readonly size: number;
  readonly komi: number;
  readonly positions: readonly GoPosition[];
  /** Points played (PASS for a pass), in order. */
  readonly moves: readonly number[];
  readonly ending: GoEnding | null;
}

export function newGoGame(size: number, komi = DEFAULT_KOMI): GoGame {
  return { size, komi, positions: [newPosition(size)], moves: [], ending: null };
}

export const currentPosition = (g: GoGame): GoPosition => g.positions[g.positions.length - 1]!;

/** Both sides have passed in a row: time to count. */
export const isCounting = (g: GoGame): boolean => g.ending === null && currentPosition(g).passes >= 2;

/*
 * Positional superko (area scoring's rule): a move may not bring back a board that has been seen
 * before in the game, whoever was to move then. Simple ko (the ko point) is one case of it; this
 * also stops the longer cycles (triple ko, sending two returning one) that would never end.
 * Passing never counts: it leaves the board as it is by design.
 */
const boardKey = (board: Uint8Array): string => board.join("");
const seenBoards = (g: GoGame): Set<string> => new Set(g.positions.map((p) => boardKey(p.board)));

/** The empty points the side to move may not play because of superko (for the bot and coach). */
export function superkoBanned(g: GoGame): number[] {
  const pos = currentPosition(g);
  const seen = seenBoards(g);
  const out: number[] = [];
  for (let p = 0; p < pos.board.length; p++) {
    if (pos.board[p] !== EMPTY) continue;
    const r = tryPlay(pos, p);
    if (r && seen.has(boardKey(r.position.board))) out.push(p);
  }
  return out;
}

/** Plays a point or PASS; null when the move is illegal (superko included) or the game is over or being counted. */
export function playMove(g: GoGame, point: number): GoGame | null {
  if (g.ending || isCounting(g)) return null;
  const r = tryPlay(currentPosition(g), point);
  if (!r) return null;
  if (point !== PASS && seenBoards(g).has(boardKey(r.position.board))) return null;
  return { ...g, positions: [...g.positions, r.position], moves: [...g.moves, point] };
}

/** Takes back the last `n` moves (and any ending). */
export function undoMoves(g: GoGame, n = 1): GoGame {
  const k = Math.max(0, Math.min(n, g.moves.length));
  if (k === 0) return { ...g, ending: null };
  return { ...g, positions: g.positions.slice(0, -k), moves: g.moves.slice(0, -k), ending: null };
}

/** Counting found a disagreement: play on from the same position, the side to move first. */
export function resumePlay(g: GoGame): GoGame {
  const pos = currentPosition(g);
  return { ...g, positions: [...g.positions.slice(0, -1), { ...pos, passes: 0 }] };
}

export function resign(g: GoGame, side: Stone): GoGame {
  return g.ending ? g : { ...g, ending: { winner: side === BLACK ? WHITE : BLACK, reason: "resignation" } };
}

export function loseOnTime(g: GoGame, side: Stone): GoGame {
  return g.ending ? g : { ...g, ending: { winner: side === BLACK ? WHITE : BLACK, reason: "time" } };
}

/** The players agree to the count with these dead stones. */
export function agreeCount(g: GoGame, dead: ReadonlySet<number>): GoGame {
  const score = scoreArea(currentPosition(g), dead, g.komi);
  return { ...g, ending: { winner: score.winner, reason: "count", score } };
}

/** "B+7.5", "W+R", "B+T", or "0" for a tie. */
export function resultText(e: GoEnding): string {
  if (e.winner === null) return "0";
  const side = e.winner === BLACK ? "B" : "W";
  if (e.reason !== "count") return `${side}+${e.reason === "resignation" ? "R" : "T"}`;
  return `${side}+${e.score.margin}`;
}

/** The game record in SGF, the format every Go program reads. */
export function toSgf(g: GoGame, names: { black?: string; white?: string } = {}): string {
  const letter = (n: number) => String.fromCharCode(97 + n);
  let turn: Stone = BLACK;
  const nodes = g.moves.map((p) => {
    const tag = turn === BLACK ? "B" : "W";
    turn = turn === BLACK ? WHITE : BLACK;
    return p === PASS ? `;${tag}[]` : `;${tag}[${letter(p % g.size)}${letter(Math.floor(p / g.size))}]`;
  });
  const result = g.ending ? `RE[${resultText(g.ending)}]` : "";
  return `(;GM[1]FF[4]CA[UTF-8]AP[SlothLynx]SZ[${g.size}]KM[${g.komi}]RU[Chinese]PB[${names.black ?? "Black"}]PW[${names.white ?? "White"}]${result}${nodes.join("")})`;
}

/** "D4", "pass": the last few moves as words, for the move list. */
export const moveNames = (g: GoGame): string[] => g.moves.map((p) => pointName(g.size, p));
