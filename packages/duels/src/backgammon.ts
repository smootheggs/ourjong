import { canDouble, diceList, drop, matchWinner, maxSteps, mustPass, newMatch, nextGame, nextSteps, offerDouble, openingRoll, other, play, resign, rollDice, take } from "@ourjong/backgammon";
import type { Match, Step } from "@ourjong/backgammon";
import type { DuelAdapter, DuelEnding, Side } from "./types.ts";

/**
 * Backgammon over a network: a match to 1, 3, 5 or 7 points, with or without the cube.
 *
 * The dice are the host's: the host rolls them itself ("~open 5 3", "~dice 6 1", actions no player
 * can send) and puts them in the move list, so both players replay the same rolls. A side that
 * can double presses Roll ("roll") or Double ("double"); one that can't is rolled for at once, and
 * a turn with no legal move passes by itself ("~pass").
 *
 * Players: "roll", "double", "take", "drop", a turn's moves ("m" + per checker its point as a
 * letter, a = the bar, b–y = points 0–23, and the die: "mk6f1"), "resign" (this game), "next"
 * (the next game of the match). Leaving or the clock loses the whole match.
 */
export interface BackgammonDuel {
  readonly match: Match;
  /** The side to move has asked for the dice. */
  readonly rolling: boolean;
  /** Who lost the match by resigning it, leaving or the clock. */
  readonly lost: { readonly side: Side; readonly reason: string } | null;
}

export const BACKGAMMON_LENGTHS = [1, 3, 5, 7] as const;

/** Dice as a random source would give them (for the engine's own rolling functions). */
const fixedDice = (values: readonly number[]) => {
  let i = 0;
  return () => (values[i++ % values.length]! - 1) / 6 + 1e-6;
};

export function encodeSteps(steps: readonly Step[]): string {
  return `m${steps.map((s) => `${String.fromCharCode(97 + s.from + 1)}${s.die}`).join("")}`;
}

function decodeSteps(text: string): { from: number; die: number }[] | null {
  if (!/^m([a-y][1-6]){0,4}$/.test(text)) return null;
  const out: { from: number; die: number }[] = [];
  for (let i = 1; i < text.length; i += 2) out.push({ from: text.charCodeAt(i) - 97 - 1, die: Number(text[i + 1]) });
  return out;
}

const over = (m: Match): boolean => m.game.phase === "over" && m.game.result !== null;
/** The match winner, counting a game that has just ended. */
const champion = (m: Match): Side | null => (over(m) ? matchWinner(nextGame(m)) : matchWinner(m));

export const backgammonDuel: DuelAdapter<BackgammonDuel> = {
  kind: "backgammon",
  noDraws: true,
  first: "w",
  sideNames: { w: "White", b: "Black" },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { length?: unknown; cube?: unknown }) : {};
    const length = BACKGAMMON_LENGTHS.includes(o.length as 1) ? (o.length as number) : 3;
    return { length, cube: o.cube === 0 ? 0 : 1 };
  },
  newGame: (options) => ({ match: newMatch(BACKGAMMON_LENGTHS.includes(options.length as 1) ? options.length! : 3, options.cube !== 0), rolling: false, lost: null }),
  toAct: (g) => {
    if (backgammonDuel.ending(g)) return null;
    const game = g.match.game;
    if (game.phase === "over") return "both";
    return game.phase === "doubled" ? other(game.pos.turn) : game.pos.turn;
  },
  act: (g, side, action) => {
    if (backgammonDuel.ending(g)) return null;
    const m = g.match;
    const game = m.game;
    const turn = game.pos.turn;
    const set = (game2: typeof game, rolling = false): BackgammonDuel => ({ ...g, match: { ...m, game: game2 }, rolling });
    const dice = /^~(open|dice) ([1-6]) ([1-6])$/.exec(action);
    if (dice) {
      const a = Number(dice[2]);
      const b = Number(dice[3]);
      if (dice[1] === "open") return game.phase === "opening" && a !== b ? set(openingRoll(game, fixedDice([a, b]))) : null;
      return game.phase === "roll" && side === turn ? set(rollDice(game, Math.random, [a, b])) : null;
    }
    switch (action) {
      case "~pass":
        return mustPass(game) && side === turn ? set(play(game, [])) : null;
      case "roll":
        return game.phase === "roll" && side === turn && !g.rolling ? { ...g, rolling: true } : null;
      case "double":
        return side === turn && !g.rolling && canDouble(game) ? set(offerDouble(game)) : null;
      case "take":
        return game.phase === "doubled" && side === other(turn) ? set(take(game)) : null;
      case "drop":
        return game.phase === "doubled" && side === other(turn) ? set(drop(game)) : null;
      case "resign":
        return game.phase !== "over" && game.phase !== "opening" ? set(resign(game, side)) : null;
      case "next":
        return over(m) && champion(m) === null ? { ...g, match: nextGame(m), rolling: false } : null;
    }
    const wanted = decodeSteps(action);
    if (!wanted || game.phase !== "move" || !game.dice || side !== turn) return null;
    const steps: Step[] = [];
    for (const w of wanted) {
      const step = nextSteps(game.pos, game.dice, steps).find((s) => s.from === w.from && s.die === w.die);
      if (!step) return null;
      steps.push(step);
    }
    if (steps.length !== maxSteps(game.pos, diceList(game.dice))) return null;
    return set(play(game, steps));
  },
  auto: (g, rng) => {
    if (backgammonDuel.ending(g)) return null;
    const game = g.match.game;
    const roll = () => 1 + Math.floor(rng() * 6);
    if (game.phase === "opening") {
      let a = roll();
      let b = roll();
      while (a === b) [a, b] = [roll(), roll()];
      return { side: "w", action: `~open ${a} ${b}` };
    }
    if (game.phase === "roll" && (g.rolling || !canDouble(game))) return { side: game.pos.turn, action: `~dice ${roll()} ${roll()}` };
    if (game.phase === "move" && mustPass(game)) return { side: game.pos.turn, action: "~pass" };
    return null;
  },
  ending: (g): DuelEnding | null => {
    if (g.lost) return { winner: other(g.lost.side), reason: g.lost.reason };
    const winner = champion(g.match);
    return winner ? { winner, reason: g.match.length > 1 ? "match" : "game" } : null;
  },
  resign: (g, side) => (g.lost ? g : { ...g, lost: { side, reason: "resignation" } }),
  // Backgammon has no draws.
  agreeDraw: (g) => g,
  timeOut: (g, side) => (g.lost ? g : { ...g, lost: { side, reason: "time" } }),
};
