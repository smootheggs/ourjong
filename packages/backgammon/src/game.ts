import { applyStep, endTurn, legalPlays, other, playText, roll, startPosition, winner } from "./rules.ts";
import type { Play, Position, Side, Step, WinKind } from "./rules.ts";

/**
 * A game of backgammon as it is played: the opening roll, rolling, playing, the doubling cube
 * (double, take or drop), and the result in points. And a match to N points, with the Crawford
 * rule (no doubling in the game after someone first reaches match point). Plain data throughout.
 */
export type Phase = "opening" | "roll" | "move" | "doubled" | "over";

export interface LogLine {
  readonly side: Side;
  readonly text: string;
}

export interface Game {
  readonly pos: Position;
  readonly dice: readonly [number, number] | null;
  readonly cube: { readonly value: number; readonly owner: Side | null };
  readonly cubeAllowed: boolean;
  readonly phase: Phase;
  readonly log: readonly LogLine[];
  readonly result: { readonly winner: Side; readonly points: number; readonly kind: WinKind | "drop" } | null;
}

export function newGame(cubeAllowed = true): Game {
  return { pos: startPosition(), dice: null, cube: { value: 1, owner: null }, cubeAllowed, phase: "opening", log: [], result: null };
}

/** Each side rolls one die (again on a tie); the higher starts, playing both numbers. */
export function openingRoll(game: Game, rng: () => number): Game {
  if (game.phase !== "opening") return game;
  let w = 0;
  let b = 0;
  while (w === b) [w, b] = roll(rng);
  const first: Side = w > b ? "w" : "b";
  return { ...game, pos: { ...game.pos, turn: first }, dice: [w, b], phase: "move" };
}

/** Rolls for the side to move; with no legal move the turn passes at once. */
export function rollDice(game: Game, rng: () => number, dice?: readonly [number, number]): Game {
  if (game.phase !== "roll") return game;
  const d = dice ?? roll(rng);
  return { ...game, dice: d, phase: "move" };
}

export const playsFor = (game: Game): Play[] => (game.phase === "move" && game.dice ? legalPlays(game.pos, game.dice) : []);

/** No legal move for this roll: the turn simply passes. */
export function mustPass(game: Game): boolean {
  if (game.phase !== "move") return false;
  const plays = playsFor(game);
  return plays.length === 0 || plays[0]!.steps.length === 0;
}

/**
 * Plays a whole turn's steps (one of `playsFor`), and passes the turn or ends the game. The steps
 * must come to the same place as one of the legal plays, using as many dice (passing only when
 * there is no move at all): anything else throws.
 */
export function play(game: Game, steps: readonly Step[]): Game {
  if (game.phase !== "move" || !game.dice) throw new Error("Not time to move");
  let pos = game.pos;
  for (const s of steps) pos = applyStep(pos, s);
  const legal = legalPlays(game.pos, game.dice).filter((p) => p.steps.length > 0);
  const end = JSON.stringify(pos);
  const allowed = legal.length === 0 ? steps.length === 0 : legal.some((p) => p.steps.length === steps.length && JSON.stringify(p.steps.reduce(applyStep, game.pos)) === end);
  if (!allowed) throw new Error(legal.length && !steps.length ? "There is a move to make: no passing" : "Those steps aren't a legal play with these dice");
  const line: LogLine = { side: game.pos.turn, text: `${game.dice[0]}–${game.dice[1]}: ${playText(steps, game.pos.turn)}` };
  const won = winner(pos);
  if (won) return { ...game, pos, dice: null, phase: "over", log: [...game.log, line], result: { winner: won.side, points: won.multiplier * game.cube.value, kind: won.kind } };
  return { ...game, pos: endTurn(pos), dice: null, phase: "roll", log: [...game.log, line] };
}

export function canDouble(game: Game): boolean {
  return game.phase === "roll" && game.cubeAllowed && game.cube.value < 64 && (game.cube.owner === null || game.cube.owner === game.pos.turn);
}

export function offerDouble(game: Game): Game {
  return canDouble(game) ? { ...game, phase: "doubled", log: [...game.log, { side: game.pos.turn, text: `doubles to ${game.cube.value * 2}` }] } : game;
}

/** The other side takes: the cube doubles and is theirs; the doubler goes on to roll. */
export function take(game: Game): Game {
  if (game.phase !== "doubled") return game;
  const taker = other(game.pos.turn);
  return { ...game, cube: { value: game.cube.value * 2, owner: taker }, phase: "roll", log: [...game.log, { side: taker, text: "takes" }] };
}

/** The other side drops: the doubler wins what the cube showed before the double. */
export function drop(game: Game): Game {
  if (game.phase !== "doubled") return game;
  const dropper = other(game.pos.turn);
  return { ...game, phase: "over", log: [...game.log, { side: dropper, text: "drops" }], result: { winner: game.pos.turn, points: game.cube.value, kind: "drop" } };
}

export function resign(game: Game, side: Side): Game {
  if (game.phase === "over") return game;
  return { ...game, phase: "over", result: { winner: other(side), points: game.cube.value, kind: "drop" } };
}

/* ---------- Matches ---------- */

export interface Match {
  /** Points to win; 0 plays single games for ever (money play). */
  readonly length: number;
  readonly score: { readonly w: number; readonly b: number };
  /** Whether the doubling cube is used at all. */
  readonly cube: boolean;
  /** Someone has been one point from winning: the Crawford game has been played or is now. */
  readonly crawfordDone: boolean;
  readonly game: Game;
}

export function newMatch(length: number, cube = true): Match {
  return { length, cube, score: { w: 0, b: 0 }, crawfordDone: false, game: newGame(cube && length !== 1) };
}

export function matchWinner(match: Match): Side | null {
  if (match.length === 0) return null;
  return match.score.w >= match.length ? "w" : match.score.b >= match.length ? "b" : null;
}

/** After a game: the score, and the next game (the Crawford game has no cube). */
export function nextGame(match: Match): Match {
  const r = match.game.result;
  if (!r) return match;
  const score = { ...match.score, [r.winner]: match.score[r.winner] + r.points };
  const atPoint = match.length > 0 && (score.w === match.length - 1 || score.b === match.length - 1);
  const crawford = atPoint && !match.crawfordDone;
  return { ...match, score, crawfordDone: match.crawfordDone || crawford, game: newGame(match.cube && match.length !== 1 && !crawford) };
}
