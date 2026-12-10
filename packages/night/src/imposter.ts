import type { Rng } from "./random.ts";
import { pick, shuffled } from "./random.ts";
import type { Word } from "./packs.ts";

/**
 * Imposter: everyone at the table sees the same secret word, except the imposter (or two), who
 * only learns the category if the table allows it. Each player gives one clue, the table talks,
 * then votes. Catch the imposter and everyone else scores; miss, and the imposter does. A caught
 * imposter gets one guess at the word to steal the round back.
 *
 * Scoring, per round:
 *   - not caught (wrong player or a tie at the top): each imposter +2
 *   - caught: each other player +1; the caught imposter then guesses, and a right guess is +2
 */

export interface ImposterConfig {
  /** Seat order; the reveal starts with `firstPlayer` and goes round. */
  readonly playerIds: readonly string[];
  readonly imposters: 1 | 2;
  readonly tellCategory: boolean;
  readonly talkMs: number;
}

export type ImposterPhase =
  /** Passing the device: `turn` indexes `order`. */
  | { readonly type: "reveal"; readonly turn: number }
  | { readonly type: "talk" }
  /** Open tally: one vote per player, tapped in any order. */
  | { readonly type: "vote"; readonly votes: readonly number[] }
  /** The caught imposter's one guess. */
  | { readonly type: "guess"; readonly suspect: string; readonly votes: readonly number[] }
  | { readonly type: "done"; readonly outcome: ImposterOutcome };

export interface ImposterOutcome {
  /** The most-voted player, or null on a tie at the top. */
  readonly suspect: string | null;
  readonly caught: boolean;
  /** Whether the caught imposter named the word (null when nobody was caught). */
  readonly guessedWord: boolean | null;
  readonly points: Readonly<Record<string, number>>;
  readonly votes: readonly number[];
}

export interface ImposterRound {
  readonly config: ImposterConfig;
  readonly word: Word;
  readonly imposterIds: readonly string[];
  /** Who looks at the device, in turn. */
  readonly order: readonly string[];
  /** Who speaks first once everyone has looked. */
  readonly firstSpeaker: string;
  readonly phase: ImposterPhase;
}

export function maxImposters(players: number): 1 | 2 {
  return players >= 6 ? 2 : 1;
}

/** Why a round can't start, or null. */
export function imposterProblem(playerCount: number, wordCount: number): string | null {
  if (playerCount < 3) return "Imposter needs at least 3 players";
  if (wordCount === 0) return "Pick at least one word pack";
  return null;
}

/**
 * Deals a round: a word not used yet tonight (when any are left), the imposters, and the reveal
 * order starting from seat `firstSeat`.
 */
export function startRound(config: ImposterConfig, words: readonly Word[], usedWords: ReadonlySet<string>, firstSeat: number, rng: Rng): ImposterRound {
  const problem = imposterProblem(config.playerIds.length, words.length);
  if (problem !== null) throw new Error(problem);
  const count = Math.min(config.imposters, maxImposters(config.playerIds.length));
  const fresh = words.filter((w) => !usedWords.has(w.text));
  const word = pick(rng, fresh.length > 0 ? fresh : words);
  const imposterIds = shuffled(rng, config.playerIds).slice(0, count);
  const n = config.playerIds.length;
  const start = ((firstSeat % n) + n) % n;
  const order = config.playerIds.map((_, i) => config.playerIds[(start + i) % n]!);
  // The first speaker is never an imposter's easiest seat: anyone but the first to look.
  const firstSpeaker = pick(rng, order.slice(1));
  return { config: { ...config, imposters: count as 1 | 2 }, word, imposterIds, order, firstSpeaker, phase: { type: "reveal", turn: 0 } };
}

export const isImposter = (round: ImposterRound, id: string): boolean => round.imposterIds.includes(id);

/** What player `id` is shown when they peek. */
export function secretFor(round: ImposterRound, id: string): { imposter: true; category: string | null } | { imposter: false; word: string; category: string } {
  if (isImposter(round, id)) return { imposter: true, category: round.config.tellCategory ? round.word.category : null };
  return { imposter: false, word: round.word.text, category: round.word.category };
}

/** The current viewer has looked and hidden the card: on to the next, or to the talk. */
export function nextReveal(round: ImposterRound): ImposterRound {
  if (round.phase.type !== "reveal") return round;
  const turn = round.phase.turn + 1;
  return { ...round, phase: turn >= round.order.length ? { type: "talk" } : { type: "reveal", turn } };
}

export function startVote(round: ImposterRound): ImposterRound {
  if (round.phase.type !== "talk") return round;
  return { ...round, phase: { type: "vote", votes: round.config.playerIds.map(() => 0) } };
}

const voteTotal = (votes: readonly number[]) => votes.reduce((a, b) => a + b, 0);

/** One more vote for seat `suspect`; ignored once everyone has voted. */
export function castVote(round: ImposterRound, suspect: number): ImposterRound {
  if (round.phase.type !== "vote") return round;
  const { votes } = round.phase;
  if (suspect < 0 || suspect >= votes.length || voteTotal(votes) >= votes.length) return round;
  return { ...round, phase: { type: "vote", votes: votes.map((v, i) => (i === suspect ? v + 1 : v)) } };
}

export function removeVote(round: ImposterRound, suspect: number): ImposterRound {
  if (round.phase.type !== "vote") return round;
  const { votes } = round.phase;
  if ((votes[suspect] ?? 0) === 0) return round;
  return { ...round, phase: { type: "vote", votes: votes.map((v, i) => (i === suspect ? v - 1 : v)) } };
}

export function allVoted(round: ImposterRound): boolean {
  return round.phase.type === "vote" && voteTotal(round.phase.votes) === round.phase.votes.length;
}

/** The unique most-voted seat's id, or null on a tie at the top or with no votes. */
export function topSuspect(playerIds: readonly string[], votes: readonly number[]): string | null {
  const most = Math.max(0, ...votes);
  if (most === 0) return null;
  const top = votes.flatMap((v, i) => (v === most ? [i] : []));
  return top.length === 1 ? playerIds[top[0]!]! : null;
}

function finish(round: ImposterRound, votes: readonly number[], suspect: string | null, guessedWord: boolean | null): ImposterRound {
  const caught = suspect !== null && isImposter(round, suspect);
  const points: Record<string, number> = Object.fromEntries(round.config.playerIds.map((id) => [id, 0]));
  if (!caught) {
    for (const id of round.imposterIds) points[id] = 2;
  } else {
    for (const id of round.config.playerIds) if (!isImposter(round, id)) points[id] = 1;
    if (guessedWord) points[suspect!] = 2;
  }
  return { ...round, phase: { type: "done", outcome: { suspect, caught, guessedWord: caught ? guessedWord : null, points, votes } } };
}

/** Closes the vote: a caught imposter goes to their guess; otherwise the round is over. */
export function closeVote(round: ImposterRound): ImposterRound {
  if (round.phase.type !== "vote") return round;
  const { votes } = round.phase;
  const suspect = topSuspect(round.config.playerIds, votes);
  if (suspect !== null && isImposter(round, suspect)) return { ...round, phase: { type: "guess", suspect, votes } };
  return finish(round, votes, suspect, null);
}

/** The table says whether the caught imposter named the word. */
export function resolveGuess(round: ImposterRound, correct: boolean): ImposterRound {
  if (round.phase.type !== "guess") return round;
  return finish(round, round.phase.votes, round.phase.suspect, correct);
}

/* ---------- A night of rounds ---------- */

export interface ImposterMatch {
  readonly scores: Readonly<Record<string, number>>;
  readonly rounds: readonly { readonly word: string; readonly imposterIds: readonly string[]; readonly outcome: ImposterOutcome }[];
}

export const EMPTY_MATCH: ImposterMatch = { scores: {}, rounds: [] };

/** Adds a finished round's points; anything else is ignored. */
export function recordRound(match: ImposterMatch, round: ImposterRound): ImposterMatch {
  if (round.phase.type !== "done") return match;
  const { outcome } = round.phase;
  const scores: Record<string, number> = { ...match.scores };
  for (const [id, p] of Object.entries(outcome.points)) scores[id] = (scores[id] ?? 0) + p;
  return { scores, rounds: [...match.rounds, { word: round.word.text, imposterIds: round.imposterIds, outcome }] };
}

export function usedWordsOf(match: ImposterMatch): Set<string> {
  return new Set(match.rounds.map((r) => r.word));
}
