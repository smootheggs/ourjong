import type { Rng } from "./random.ts";
import { randomInt, shuffled } from "./random.ts";

/**
 * Mind Meld: a dial from one idea to its opposite ("Snack" to "Meal"). One player sees where the
 * hidden target sits on the dial and gives a clue; their team turns the needle to where they
 * think the clue belongs. Closest to the target scores 4, then 3, then 2. With two teams, the
 * other team calls whether the target is left or right of the needle, for a point. First team to
 * 10 wins. With fewer than four players everyone is one team, trying for the best total over
 * seven cards.
 *
 * Dial positions run from 0 (the left idea) to 1 (the right idea). The spectrums are written for
 * SlothLynx.
 */
export const SPECTRUMS: readonly (readonly [string, string])[] = [
  ["Snack", "Meal"],
  ["Overrated", "Underrated"],
  ["Cold", "Hot"],
  ["Useless", "Useful"],
  ["Boring", "Exciting"],
  ["Cheap", "Expensive"],
  ["Quiet", "Loud"],
  ["Tiny", "Huge"],
  ["Easy to spell", "Hard to spell"],
  ["Bad habit", "Good habit"],
  ["Ordinary pet", "Exotic pet"],
  ["Smells bad", "Smells good"],
  ["Old-fashioned", "Futuristic"],
  ["Calm", "Chaotic"],
  ["Indoor", "Outdoor"],
  ["Comfort food", "Fancy food"],
  ["Forgettable", "Unforgettable"],
  ["Morning", "Night"],
  ["Rough", "Smooth"],
  ["Short-lived", "Lasts forever"],
  ["Underpaid job", "Overpaid job"],
  ["Easy to draw", "Hard to draw"],
  ["Kid's thing", "Grown-up thing"],
  ["Soft", "Hard"],
  ["Safe", "Dangerous"],
  ["Sweet", "Savory"],
  ["Mild", "Spicy"],
  ["Simple", "Complicated"],
  ["Ugly", "Beautiful"],
  ["Slow", "Fast"],
  ["Rare", "Everywhere"],
  ["Weak", "Strong"],
  ["Low effort", "High effort"],
  ["Lucky", "Unlucky"],
  ["Silly", "Serious"],
  ["Underground", "In the sky"],
  ["Hated", "Loved"],
  ["Sad song", "Happy song"],
  ["Wet", "Dry"],
  ["Polite", "Rude"],
  ["Real", "Made up"],
  ["Light", "Heavy"],
  ["Ancient", "Brand new"],
  ["Good at a party", "Bad at a party"],
  ["Relaxing", "Stressful"],
  ["Cute", "Scary"],
  ["Sport", "Not a sport"],
  ["Sandwich", "Not a sandwich"],
  ["Hobby", "Job"],
  ["Small talk", "Deep talk"],
  ["Healthy", "Unhealthy"],
  ["Common sense", "Hidden talent"],
  ["Holiday treat", "Everyday treat"],
  ["Tourist trap", "Hidden gem"],
  ["Feels long", "Feels short"],
  ["Dull colour", "Bright colour"],
  ["Plain", "Fancy"],
  ["Needs practice", "Comes naturally"],
  ["Sci-fi", "Fantasy"],
  ["City", "Countryside"],
];

/** Scoring bands, as half-widths around the target: the 4, the 3, the 2. */
export const BANDS = { four: 0.021, three: 0.0625, two: 0.104 } as const;
export const WIN_SCORE = 10;
export const COOP_CARDS = 7;

export interface MindMeldTeam {
  readonly name: string;
  readonly playerIds: readonly string[];
  readonly score: number;
}

export interface MindMeldTurn {
  readonly team: number;
  readonly psychic: string;
  readonly spectrum: readonly [string, string];
  /** Where the target is (0–1). */
  readonly target: number;
  readonly clue: string;
  readonly needle: number;
  /** The other team's call (two teams only). */
  readonly call: "left" | "right" | null;
  readonly revealed: boolean;
  /** Points to the guessing team, and to the other team, once revealed. */
  readonly points: number;
  readonly callPoint: number;
}

export interface MindMeldGame {
  readonly teams: readonly MindMeldTeam[];
  /** Everyone together on one team (fewer than four players). */
  readonly coop: boolean;
  readonly turn: MindMeldTurn | null;
  /** Turns played, and the next psychic in each team. */
  readonly played: number;
  readonly nextPsychic: readonly number[];
  readonly used: readonly number[];
  readonly over: boolean;
}

/** Teams from tonight's players, alternating seats (Owls and Foxes), or one team below four players. */
export function newMindMeld(playerIds: readonly string[]): MindMeldGame {
  const coop = playerIds.length < 4;
  const teams: MindMeldTeam[] = coop
    ? [{ name: "Everyone", playerIds: [...playerIds], score: 0 }]
    : [
        { name: "Team Owl", playerIds: playerIds.filter((_, i) => i % 2 === 0), score: 0 },
        { name: "Team Fox", playerIds: playerIds.filter((_, i) => i % 2 === 1), score: 0 },
      ];
  return { teams, coop, turn: null, played: 0, nextPsychic: teams.map(() => 0), used: [], over: false };
}

/** Deals the next card: the team whose turn it is, their next psychic, a fresh spectrum and target. */
export function dealTurn(g: MindMeldGame, rng: Rng): MindMeldGame {
  if (g.over) return g;
  const team = g.played % g.teams.length;
  const t = g.teams[team]!;
  const psychic = t.playerIds[g.nextPsychic[team]! % t.playerIds.length]!;
  const unused = SPECTRUMS.map((_, i) => i).filter((i) => !g.used.includes(i));
  const pool = unused.length > 0 ? unused : SPECTRUMS.map((_, i) => i);
  const card = shuffled(rng, pool)[0]!;
  // Never right at an edge, so all its bands fit on the dial.
  const target = BANDS.two + (randomInt(rng, 1000) / 1000) * (1 - 2 * BANDS.two);
  return {
    ...g,
    used: [...g.used, card],
    turn: { team, psychic, spectrum: SPECTRUMS[card]!, target, clue: "", needle: 0.5, call: null, revealed: false, points: 0, callPoint: 0 },
  };
}

export const setClue = (g: MindMeldGame, clue: string): MindMeldGame => (g.turn && !g.turn.revealed ? { ...g, turn: { ...g.turn, clue: clue.slice(0, 60) } } : g);
export const setNeedle = (g: MindMeldGame, needle: number): MindMeldGame => (g.turn && !g.turn.revealed ? { ...g, turn: { ...g.turn, needle: Math.max(0, Math.min(1, needle)) } } : g);
export const setCall = (g: MindMeldGame, call: "left" | "right"): MindMeldGame => (g.turn && !g.turn.revealed && !g.coop ? { ...g, turn: { ...g.turn, call } } : g);

/** Points for a needle this far from the target. */
export function pointsFor(needle: number, target: number): number {
  const d = Math.abs(needle - target);
  return d <= BANDS.four ? 4 : d <= BANDS.three ? 3 : d <= BANDS.two ? 2 : 0;
}

/** Opens the shutter: scores the turn and moves on to the next team. */
export function reveal(g: MindMeldGame): MindMeldGame {
  const t = g.turn;
  if (!t || t.revealed) return g;
  const points = pointsFor(t.needle, t.target);
  const side = t.target < t.needle ? "left" : "right";
  const callPoint = !g.coop && t.call === side && points < 4 ? 1 : 0;
  const teams = g.teams.map((team, i) => ({ ...team, score: team.score + (i === t.team ? points : 0) + (i !== t.team ? callPoint : 0) }));
  const played = g.played + 1;
  const nextPsychic = g.nextPsychic.map((n, i) => (i === t.team ? n + 1 : n));
  const over = g.coop ? played >= COOP_CARDS : teams.some((x) => x.score >= WIN_SCORE);
  return { ...g, teams, played, nextPsychic, turn: { ...t, revealed: true, points, callPoint }, over };
}

/** The winning team (two teams, once it's over), or null. */
export function mindMeldWinner(g: MindMeldGame): number | null {
  if (!g.over || g.coop) return null;
  const [a, b] = g.teams;
  return a!.score === b!.score ? null : a!.score > b!.score ? 0 : 1;
}
