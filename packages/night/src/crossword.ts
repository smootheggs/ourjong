/**
 * Crossword Tiles: a scorekeeper for the classic letter-tile crossword board game. It plays no
 * game itself: players type what was laid on the real board, mark the bonus squares, and get
 * the score, a word check and how many tiles are left in the bag.
 *
 * The usual English set: 100 tiles, two of them blank, letters worth 1 to 10.
 */

export const LETTER_VALUES: Readonly<Record<string, number>> = {
  a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 8, k: 5, l: 1, m: 3,
  n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 8, y: 4, z: 10,
};

export const BAG_SIZE = 100;
export const RACK_SIZE = 7;
/** Using all seven tiles in one turn. */
export const BINGO_BONUS = 50;
export const MAX_WORD = 15;

/**
 * What lies under a letter: a plain square, double or triple letter, or the letter is a blank
 * (worth nothing), or it was already on the board (it counts, but no bonus square and no tile
 * from the rack).
 */
export type Square = "plain" | "DL" | "TL" | "blank" | "board";
export const SQUARES: readonly Square[] = ["plain", "DL", "TL", "blank", "board"];
export const nextSquare = (s: Square): Square => SQUARES[(SQUARES.indexOf(s) + 1) % SQUARES.length]!;

export interface PlayedLetter {
  readonly letter: string;
  readonly square: Square;
}

/** The word's own multiplier: 1, double (2), triple (3); two word squares multiply (4, 6, 9). */
export type WordMultiplier = 1 | 2 | 3 | 4 | 6 | 9;

export interface PlayedWord {
  readonly letters: readonly PlayedLetter[];
  readonly multiplier: WordMultiplier;
}

/** Letters a–z only, lower case, at most 15. */
export function cleanWord(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z]/g, "").slice(0, MAX_WORD);
}

/** A typed word as letters on plain squares, keeping the squares already set where letters stayed. */
export function lettersOf(word: string, before: readonly PlayedLetter[] = []): PlayedLetter[] {
  return [...cleanWord(word)].map((letter, i) => ({ letter, square: before[i]?.letter === letter ? before[i]!.square : "plain" }));
}

export interface WordScore {
  /** The letters' own points, bonus squares applied. */
  readonly letters: number;
  readonly multiplier: number;
  readonly total: number;
  /** One line explaining it, e.g. "Letters 24, Z doubled +10 · 34 × 3 for the triple word". */
  readonly notes: readonly string[];
}

export function scoreWord(word: PlayedWord): WordScore {
  let base = 0;
  let letters = 0;
  const bonuses: string[] = [];
  for (const { letter, square } of word.letters) {
    const value = square === "blank" ? 0 : (LETTER_VALUES[letter] ?? 0);
    const times = square === "DL" ? 2 : square === "TL" ? 3 : 1;
    base += value;
    letters += value * times;
    if (times > 1 && value > 0) bonuses.push(`${letter.toUpperCase()} ${times === 2 ? "doubled" : "tripled"} +${value * (times - 1)}`);
  }
  const notes = [[`Letters ${base}`, ...bonuses].join(", ")];
  if (word.multiplier > 1) notes.push(`${letters} × ${word.multiplier} for the ${MULTIPLIER_NAMES[word.multiplier]}`);
  return { letters, multiplier: word.multiplier, total: letters * word.multiplier, notes };
}

export const MULTIPLIER_NAMES: Record<WordMultiplier, string> = {
  1: "word",
  2: "double word",
  3: "triple word",
  4: "two double words",
  6: "double and triple word",
  9: "two triple words",
};

/** Tiles a turn takes from the rack: every letter of every word not already on the board, counted once per square. */
export function tilesUsed(words: readonly PlayedWord[]): number {
  // A crossing word shares its crossing square with the main word, so only the main word's new
  // tiles are counted; crossing words add nothing to the count.
  const main = words[0];
  return main ? main.letters.filter((l) => l.square !== "board").length : 0;
}

export interface TurnScore {
  readonly words: readonly WordScore[];
  readonly bingo: boolean;
  readonly total: number;
}

export function scoreTurn(words: readonly PlayedWord[], bingo: boolean): TurnScore {
  const scored = words.map(scoreWord);
  const total = scored.reduce((sum, w) => sum + w.total, 0) + (bingo ? BINGO_BONUS : 0);
  return { words: scored, bingo, total };
}

/* ---------- A game ---------- */

export interface CrosswordEntry {
  readonly player: number;
  /** The main word, upper case, for the log ("" for a pass or swap). */
  readonly word: string;
  readonly points: number;
  readonly tiles: number;
}

export interface CrosswordGame {
  readonly players: number;
  readonly turn: number;
  readonly log: readonly CrosswordEntry[];
}

export const newCrossword = (players: number): CrosswordGame => ({ players: Math.max(1, players), turn: 0, log: [] });

export function scoresOf(game: CrosswordGame): number[] {
  const out = new Array<number>(game.players).fill(0);
  for (const e of game.log) out[e.player]! += e.points;
  return out;
}

/** Tiles still in the bag: everyone drew seven to start, and each tile played was replaced. */
export function bagLeft(game: CrosswordGame): number {
  const drawn = RACK_SIZE * game.players + game.log.reduce((sum, e) => sum + e.tiles, 0);
  return Math.max(0, BAG_SIZE - drawn);
}

/** Records a turn and moves on to the next player. */
export function recordTurn(game: CrosswordGame, entry: Omit<CrosswordEntry, "player"> & { player?: number }): CrosswordGame {
  const player = entry.player ?? game.turn;
  return { ...game, log: [...game.log, { ...entry, player }], turn: (player + 1) % game.players };
}

/** Takes back the last turn, and it is that player's turn again. */
export function undoTurn(game: CrosswordGame): CrosswordGame {
  const last = game.log[game.log.length - 1];
  if (!last) return game;
  return { ...game, log: game.log.slice(0, -1), turn: last.player };
}

/* ---------- The word list ---------- */

/**
 * Unpacks the word list shipped with the app: one word a line, each written as how many letters
 * it shares with the word before (one base-36 digit) followed by the letters that differ.
 */
export function unpackWords(packed: string): Set<string> {
  const words = new Set<string>();
  let previous = "";
  for (const line of packed.split("\n")) {
    if (line.length === 0) continue;
    const shared = parseInt(line[0]!, 36);
    if (Number.isNaN(shared)) continue;
    previous = previous.slice(0, shared) + line.slice(1);
    words.add(previous);
  }
  return words;
}
