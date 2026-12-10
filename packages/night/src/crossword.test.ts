import { describe, expect, it } from "vitest";
import { BINGO_BONUS, bagLeft, cleanWord, lettersOf, newCrossword, nextSquare, recordTurn, scoreTurn, scoreWord, scoresOf, tilesUsed, undoTurn, unpackWords } from "./crossword.ts";

describe("Crossword Tiles", () => {
  it("scores a word with letter and word bonuses (QUARTZ, Z on a double letter, triple word)", () => {
    const letters = lettersOf("Quartz").map((l) => (l.letter === "z" ? { ...l, square: "DL" as const } : l));
    const score = scoreWord({ letters, multiplier: 3 });
    expect(score.total).toBe(102);
    expect(score.notes).toEqual(["Letters 24, Z doubled +10", "34 × 3 for the triple word"]);
  });

  it("counts blanks as nothing and board letters without bonuses or tiles", () => {
    const word = { letters: [{ letter: "c", square: "board" as const }, { letter: "a", square: "blank" as const }, { letter: "t", square: "TL" as const }], multiplier: 1 as const };
    expect(scoreWord(word).total).toBe(3 + 0 + 3);
    expect(tilesUsed([word])).toBe(2);
  });

  it("adds crossing words and the bingo", () => {
    const main = { letters: lettersOf("seven"), multiplier: 1 as const };
    const cross = { letters: lettersOf("as"), multiplier: 2 as const };
    expect(scoreTurn([main, cross], true).total).toBe(8 + 4 + BINGO_BONUS);
  });

  it("cleans typing and keeps squares where letters stayed", () => {
    expect(cleanWord("Qu-artz 9!")).toBe("quartz");
    const before = lettersOf("cat").map((l, i) => (i === 2 ? { ...l, square: "TL" as const } : l));
    expect(lettersOf("cats", before).map((l) => l.square)).toEqual(["plain", "plain", "TL", "plain"]);
    expect(nextSquare("plain")).toBe("DL");
    expect(nextSquare("board")).toBe("plain");
  });

  it("keeps score, the turn, the bag, and undoes", () => {
    let game = newCrossword(3);
    expect(bagLeft(game)).toBe(79);
    game = recordTurn(game, { word: "QUARTZ", points: 102, tiles: 6 });
    game = recordTurn(game, { word: "", points: 0, tiles: 0 });
    expect(game.turn).toBe(2);
    expect(scoresOf(game)).toEqual([102, 0, 0]);
    expect(bagLeft(game)).toBe(73);
    game = undoTurn(game);
    expect(game.turn).toBe(1);
    expect(bagLeft({ ...game, log: Array.from({ length: 30 }, () => ({ player: 0, word: "X", points: 1, tiles: 7 })) })).toBe(0);
  });

  it("unpacks the shipped word list format", () => {
    const words = unpackWords("0aa\n2h\n3ed\n0cat\n3s\n");
    expect([...words]).toEqual(["aa", "aah", "aahed", "cat", "cats"]);
  });
});
