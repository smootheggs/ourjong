import type { Rng } from "./random.ts";
import { shuffled } from "./random.ts";

/**
 * Fishbowl: everyone writes a few slips (a person, a place, a thing) into the bowl. Three rounds
 * use the same slips, each with a harder rule: say anything, then one word, then act it out, for
 * example. On a turn, one player gives clues to their team against the clock; each slip guessed
 * is a point. When the bowl empties the round ends, and the time left carries over to that same
 * player at the start of the next round.
 */
export type RoundStyle = "describe" | "forbidden" | "one" | "charades" | "sounds" | "freeze";

export const ROUND_STYLES: readonly { id: RoundStyle; label: string; rule: string }[] = [
  { id: "describe", label: "Describe it", rule: "Say anything, except the words on the slip." },
  { id: "forbidden", label: "Forbidden words", rule: "Describe it without the slip's words, or any part of them, or what rhymes with them." },
  { id: "one", label: "One word", rule: "One word per slip, said as often as you like. No gestures, no sounds." },
  { id: "charades", label: "Charades", rule: "No words, no sounds: act it out." },
  { id: "sounds", label: "Sounds only", rule: "Noises, hums and sound effects. No words, no gestures." },
  { id: "freeze", label: "Freeze frame", rule: "Strike one pose and hold it. No moving, no sounds." },
];
export const DEFAULT_ROUNDS: readonly RoundStyle[] = ["describe", "one", "charades"];
export const styleOf = (id: RoundStyle) => ROUND_STYLES.find((s) => s.id === id)!;

export interface FishbowlTeam {
  readonly name: string;
  readonly playerIds: readonly string[];
  /** Points per round. */
  readonly scores: readonly number[];
}

export interface FishbowlTurn {
  /** Who gives the clues. */
  readonly giver: string;
  readonly team: number;
  /** The slip showing now (an index into `slips`), or null when the bowl is empty. */
  readonly slip: number | null;
  readonly got: number;
  readonly startedAt: number | null;
  /** Time on the clock for this turn (a full turn, or what carried over). */
  readonly durationMs: number;
  readonly over: boolean;
}

export interface FishbowlGame {
  readonly teams: readonly FishbowlTeam[];
  readonly rounds: readonly RoundStyle[];
  readonly turnMs: number;
  readonly slips: readonly string[];
  /** Slips still in the bowl this round (indices into `slips`). */
  readonly bowl: readonly number[];
  readonly round: number;
  /** Turns taken (all rounds), and each team's next clue-giver. */
  readonly turns: number;
  readonly nextGiver: readonly number[];
  readonly turn: FishbowlTurn | null;
  /** Time left from the turn that emptied the bowl, for that giver at the next round's start. */
  readonly carry: { readonly giver: string; readonly team: number; readonly ms: number } | null;
  readonly phase: "slips" | "play" | "between" | "over";
}

export function newFishbowl(playerIds: readonly string[], rounds: readonly RoundStyle[] = DEFAULT_ROUNDS, turnMs = 60_000): FishbowlGame {
  const teams = [
    { name: "Team Owl", playerIds: playerIds.filter((_, i) => i % 2 === 0), scores: rounds.map(() => 0) },
    { name: "Team Fox", playerIds: playerIds.filter((_, i) => i % 2 === 1), scores: rounds.map(() => 0) },
  ];
  return { teams, rounds: [...rounds], turnMs, slips: [], bowl: [], round: 0, turns: 0, nextGiver: [0, 0], turn: null, carry: null, phase: "slips" };
}

export const cleanSlip = (raw: string): string => raw.replace(/\s+/g, " ").trim().slice(0, 40);

/** Adds one player's slips (blank ones dropped). */
export function addSlips(g: FishbowlGame, texts: readonly string[]): FishbowlGame {
  const clean = texts.map(cleanSlip).filter((t) => t.length > 0);
  return { ...g, slips: [...g.slips, ...clean] };
}

/** Everyone has written: the bowl fills and the first round begins. */
export function startPlay(g: FishbowlGame, rng: Rng): FishbowlGame {
  if (g.slips.length === 0) return g;
  return {
    ...g,
    bowl: shuffled(
      rng,
      g.slips.map((_, i) => i),
    ),
    round: 0,
    phase: "play",
    turn: null,
  };
}

/** Whose turn is next: the carried-over player first, else the teams take turns, each rotating its givers. */
export function nextUp(g: FishbowlGame): { giver: string; team: number; ms: number } {
  if (g.carry) return { ...g.carry };
  const team = g.turns % 2;
  const ids = g.teams[team]!.playerIds.length > 0 ? g.teams[team]!.playerIds : g.teams[1 - team]!.playerIds;
  return { giver: ids[g.nextGiver[team]! % ids.length]!, team, ms: g.turnMs };
}

const draw = (bowl: readonly number[], rng: Rng): number | null => (bowl.length === 0 ? null : bowl[Math.floor(rng() * bowl.length) % bowl.length]!);

/** A turn begins (the clock starts now). */
export function startTurn(g: FishbowlGame, now: number, rng: Rng): FishbowlGame {
  if (g.phase !== "play" || (g.turn && !g.turn.over)) return g;
  const up = nextUp(g);
  return { ...g, carry: null, turn: { giver: up.giver, team: up.team, slip: draw(g.bowl, rng), got: 0, startedAt: now, durationMs: up.ms, over: false } };
}

export const turnLeftMs = (t: FishbowlTurn, now: number): number => (t.startedAt === null ? t.durationMs : Math.max(0, t.durationMs - (now - t.startedAt)));

/** The slip was guessed: a point, the slip leaves the bowl; an empty bowl ends the round. */
export function gotIt(g: FishbowlGame, now: number, rng: Rng): FishbowlGame {
  const t = g.turn;
  if (!t || t.over || t.slip === null) return g;
  const bowl = g.bowl.filter((s) => s !== t.slip);
  const teams = g.teams.map((team, i) => (i === t.team ? { ...team, scores: team.scores.map((s, r) => (r === g.round ? s + 1 : s)) } : team));
  const turn = { ...t, got: t.got + 1 };
  if (bowl.length === 0) {
    const left = turnLeftMs(t, now);
    return endRound({ ...g, teams, bowl, turn: { ...turn, slip: null, over: true } }, left > 3000 ? { giver: t.giver, team: t.team, ms: left } : null);
  }
  // The next slip, not the same one again if another is there.
  return { ...g, teams, bowl, turn: { ...turn, slip: draw(bowl, rng) } };
}

/** Pass, or the rule was broken: the slip goes back in the bowl and another comes out. */
export function skip(g: FishbowlGame, rng: Rng): FishbowlGame {
  const t = g.turn;
  if (!t || t.over || t.slip === null) return g;
  const others = g.bowl.filter((s) => s !== t.slip);
  return { ...g, turn: { ...t, slip: others.length > 0 ? draw(others, rng) : t.slip } };
}

/** The clock ran out: the slip showing goes back, the turn ends, the other team is up. */
export function timeUp(g: FishbowlGame): FishbowlGame {
  const t = g.turn;
  if (!t || t.over) return g;
  return finishTurn({ ...g, turn: { ...t, slip: null, over: true } });
}

function finishTurn(g: FishbowlGame): FishbowlGame {
  const t = g.turn!;
  return { ...g, turns: g.turns + 1, nextGiver: g.nextGiver.map((n, i) => (i === t.team ? n + 1 : n)) };
}

function endRound(g: FishbowlGame, carry: FishbowlGame["carry"]): FishbowlGame {
  const done = finishTurn(g);
  // The player who emptied the bowl keeps their place: their turn continues next round.
  const kept = carry ? { ...done, turns: done.turns - 1, nextGiver: done.nextGiver.map((n, i) => (i === carry.team ? n - 1 : n)) } : done;
  const last = g.round >= g.rounds.length - 1;
  return { ...kept, carry: last ? null : carry, phase: last ? "over" : "between" };
}

/** The next round: every slip back in the bowl. */
export function nextRound(g: FishbowlGame, rng: Rng): FishbowlGame {
  if (g.phase !== "between") return g;
  return {
    ...g,
    round: g.round + 1,
    bowl: shuffled(
      rng,
      g.slips.map((_, i) => i),
    ),
    turn: null,
    phase: "play",
  };
}

export const teamTotal = (t: FishbowlTeam): number => t.scores.reduce((a, b) => a + b, 0);

/** The winning team at the end, or null for a tie (or before the end). */
export function fishbowlWinner(g: FishbowlGame): number | null {
  if (g.phase !== "over") return null;
  const [a, b] = g.teams.map(teamTotal);
  return a === b ? null : a! > b! ? 0 : 1;
}
