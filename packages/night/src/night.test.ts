import { describe, expect, it } from "vitest";
import {
  EMPTY_MATCH,
  WORD_PACKS,
  addDie,
  addPlayer,
  addRound,
  allVoted,
  castVote,
  cleanName,
  closeVote,
  defaultPackIds,
  describeDice,
  formatClock,
  imposterProblem,
  leaders,
  movePlayer,
  nameProblem,
  newCountdown,
  newScorePad,
  nextReveal,
  parsePlayers,
  pause,
  randomInt,
  recordRound,
  remainingMs,
  removeDie,
  removeVote,
  resolveGuess,
  restart,
  rollDice,
  secretFor,
  seededRng,
  setScore,
  shuffled,
  start,
  startRound,
  startVote,
  syncPlayers,
  topSuspect,
  totals,
  usedWordsOf,
  wordsFrom,
} from "./index.ts";
import type { ImposterConfig, ImposterRound, NightPlayer, Rng } from "./index.ts";

const seq = (...values: number[]): Rng => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe("random", () => {
  it("is repeatable from a seed and stays in range", () => {
    const a = seededRng("night"), b = seededRng("night");
    for (let i = 0; i < 50; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(() => randomInt(a, 0)).toThrow();
    expect(randomInt(() => 0.999999999, 6)).toBe(5);
  });

  it("shuffles without losing or adding anything", () => {
    const out = shuffled(seededRng("s"), [1, 2, 3, 4, 5]);
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("players", () => {
  it("cleans names and refuses blanks, duplicates and an eleventh player", () => {
    expect(cleanName("  Mei   Ling  ")).toBe("Mei Ling");
    expect(cleanName("x".repeat(40))).toHaveLength(16);
    let players: readonly NightPlayer[] = [];
    expect(nameProblem(players, "   ")).not.toBeNull();
    players = addPlayer(players, "Mei");
    expect(nameProblem(players, "mei")).toMatch(/already/);
    expect(addPlayer(players, "MEI")).toBe(players);
    for (let i = 0; i < 9; i++) players = addPlayer(players, `P${i}`);
    expect(players).toHaveLength(10);
    expect(nameProblem(players, "One more")).toMatch(/Up to/);
  });

  it("gives each player a unique id and colour, and moves seats", () => {
    let players = addPlayer(addPlayer(addPlayer([], "A"), "B"), "C");
    expect(new Set(players.map((p) => p.id)).size).toBe(3);
    expect(players.map((p) => p.colour)).toEqual([0, 1, 2]);
    players = movePlayer(players, players[2]!.id, -1);
    expect(players.map((p) => p.name)).toEqual(["A", "C", "B"]);
    expect(movePlayer(players, players[0]!.id, -1)).toBe(players);
  });

  it("reads a saved group defensively", () => {
    expect(parsePlayers("nope")).toEqual([]);
    expect(parsePlayers([{ name: "Kai" }, { name: 3 }, null, { name: "Kai" }, { name: "Lin" }]).map((p) => p.name)).toEqual(["Kai", "Lin"]);
  });
});

describe("dice", () => {
  it("rolls each die within its sides and spots doubles", () => {
    const roll = rollDice([6, 6], seq(0.5, 0.5));
    expect(roll.faces).toEqual([4, 4]);
    expect(roll.total).toBe(8);
    expect(roll.doubles).toBe(true);
    expect(rollDice([20], seq(0.999)).faces).toEqual([20]);
    expect(rollDice([6], seq(0)).doubles).toBe(false);
  });

  it("keeps the tray between one and six known dice", () => {
    expect(addDie([6], 7)).toEqual([6]);
    expect(removeDie([6], 0)).toEqual([6]);
    let tray = [6];
    for (let i = 0; i < 10; i++) tray = addDie(tray, 6) as number[];
    expect(tray).toHaveLength(6);
    expect(describeDice([6, 6, 20])).toBe("2 × d6 + d20");
  });
});

describe("score pad", () => {
  it("totals rounds, treats blanks as zero and finds the leaders", () => {
    let pad = addRound(addRound(newScorePad(["a", "b", "c"])));
    expect(leaders(pad)).toEqual([]);
    pad = setScore(pad, 0, 0, 10);
    pad = setScore(pad, 0, 1, 25);
    pad = setScore(pad, 1, 0, 15);
    expect(totals(pad)).toEqual([25, 25, 0]);
    expect(leaders(pad)).toEqual([0, 1]);
    expect(leaders({ ...pad, lowWins: true })).toEqual([2]);
    expect(setScore(pad, 9, 0, 1)).toBe(pad);
    expect(setScore(pad, 0, 0, Number.NaN).rounds[0]![0]).toBeNull();
    expect(setScore(pad, 0, 0, 1e9).rounds[0]![0]).toBe(999999);
  });

  it("follows players joining and leaving", () => {
    let pad = setScore(addRound(newScorePad(["a", "b"])), 0, 1, 7);
    pad = syncPlayers(pad, ["b", "c"]);
    expect(pad.rounds[0]).toEqual([7, null]);
  });
});

describe("countdown", () => {
  it("counts from a clock, pauses and restarts", () => {
    let c = newCountdown(60_000);
    expect(remainingMs(c, 0)).toBe(60_000);
    c = start(c, 1000);
    expect(remainingMs(c, 11_000)).toBe(50_000);
    c = pause(c, 11_000);
    expect(remainingMs(c, 99_000)).toBe(50_000);
    c = start(c, 100_000);
    expect(remainingMs(c, 200_000)).toBe(0);
    expect(start(pause(c, 200_000), 200_001).startedAt).toBeNull();
    expect(remainingMs(restart(c, 5), 5)).toBe(60_000);
    expect(formatClock(65_000)).toBe("1:05");
    expect(formatClock(100)).toBe("0:01");
    expect(formatClock(0)).toBe("0:00");
  });
});

describe("word packs", () => {
  it("has no duplicate words within a pack and tags each word with its pack", () => {
    for (const pack of WORD_PACKS) expect(new Set(pack.words).size).toBe(pack.words.length);
    const words = wordsFrom(new Set(["animals"]));
    expect(words.every((w) => w.category === "Animals")).toBe(true);
    expect(defaultPackIds().size).toBeGreaterThan(0);
  });
});

describe("imposter", () => {
  const ids = ["y", "m", "l", "k", "a"];
  const config: ImposterConfig = { playerIds: ids, imposters: 1, tellCategory: true, talkMs: 120_000 };
  const words = [{ text: "Lighthouse", category: "Places" }, { text: "Airport", category: "Places" }];

  function dealt(imposter: string): ImposterRound {
    const round = startRound(config, words, new Set(), 0, seededRng("r"));
    return { ...round, imposterIds: [imposter] };
  }

  it("refuses too few players or no words", () => {
    expect(imposterProblem(2, 5)).not.toBeNull();
    expect(imposterProblem(3, 0)).not.toBeNull();
    expect(() => startRound({ ...config, playerIds: ["a", "b"] }, words, new Set(), 0, seededRng("x"))).toThrow();
  });

  it("deals one imposter (two only from six players), prefers unused words and starts the reveal at the given seat", () => {
    const round = startRound({ ...config, imposters: 2 }, words, new Set(["Lighthouse"]), 2, seededRng("x"));
    expect(round.imposterIds).toHaveLength(1);
    expect(round.word.text).toBe("Airport");
    expect(round.order[0]).toBe("l");
    expect(round.order).toHaveLength(5);
    expect(round.firstSpeaker).not.toBe(round.order[0]);
    const six = startRound({ ...config, playerIds: [...ids, "j"], imposters: 2 }, words, new Set(), 0, seededRng("x"));
    expect(new Set(six.imposterIds).size).toBe(2);
  });

  it("shows the word to everyone but the imposter, who may get the category", () => {
    const round = dealt("l");
    expect(secretFor(round, "y")).toEqual({ imposter: false, word: round.word.text, category: "Places" });
    expect(secretFor(round, "l")).toEqual({ imposter: true, category: "Places" });
    expect(secretFor({ ...round, config: { ...config, tellCategory: false } }, "l")).toEqual({ imposter: true, category: null });
  });

  it("passes the device round, then talks, then votes", () => {
    let round = dealt("l");
    for (let i = 0; i < ids.length; i++) round = nextReveal(round);
    expect(round.phase.type).toBe("talk");
    round = startVote(round);
    expect(round.phase).toEqual({ type: "vote", votes: [0, 0, 0, 0, 0] });
  });

  function voted(imposter: string, votes: number[]): ImposterRound {
    let round = startVote({ ...dealt(imposter), phase: { type: "talk" } });
    votes.forEach((count, seat) => {
      for (let i = 0; i < count; i++) round = castVote(round, seat);
    });
    return round;
  }

  it("caps the votes at one per player and lets a vote be taken back", () => {
    let round = voted("l", [0, 0, 5, 0, 0]);
    expect(allVoted(round)).toBe(true);
    expect(castVote(round, 0)).toBe(round);
    round = removeVote(round, 2);
    expect(allVoted(round)).toBe(false);
    expect(removeVote(round, 0)).toBe(round);
  });

  it("scores a caught imposter, with the steal", () => {
    const round = closeVote(voted("l", [1, 0, 3, 1, 0]));
    expect(round.phase).toMatchObject({ type: "guess", suspect: "l" });
    const missed = resolveGuess(round, false);
    expect(missed.phase.type === "done" && missed.phase.outcome.points).toEqual({ y: 1, m: 1, l: 0, k: 1, a: 1 });
    const stolen = resolveGuess(round, true);
    expect(stolen.phase.type === "done" && stolen.phase.outcome.points).toEqual({ y: 1, m: 1, l: 2, k: 1, a: 1 });
  });

  it("lets the imposter escape on a wrong pick or a tie", () => {
    const wrong = closeVote(voted("l", [0, 3, 2, 0, 0]));
    expect(wrong.phase.type === "done" && wrong.phase.outcome).toMatchObject({ suspect: "m", caught: false, points: { l: 2, m: 0 } });
    const tie = closeVote(voted("l", [0, 2, 2, 1, 0]));
    expect(tie.phase.type === "done" && tie.phase.outcome).toMatchObject({ suspect: null, caught: false });
    expect(topSuspect(ids, [0, 0, 0, 0, 0])).toBeNull();
  });

  it("adds rounds up over the night and remembers the words", () => {
    const round = resolveGuess(closeVote(voted("l", [0, 0, 5, 0, 0])), false);
    const match = recordRound(recordRound(EMPTY_MATCH, round), round);
    expect(match.scores).toEqual({ y: 2, m: 2, l: 0, k: 2, a: 2 });
    expect(usedWordsOf(match).has(round.word.text)).toBe(true);
    expect(recordRound(EMPTY_MATCH, dealt("l"))).toBe(EMPTY_MATCH);
  });
});

describe("choosing dice", () => {
  it("changes a die's kind, cycles through the kinds and reads a saved set back", async () => {
    const { setDie, nextSides, parseDice } = await import("./dice.ts");
    expect(setDie([6, 6], 1, 20)).toEqual([6, 20]);
    expect(setDie([6], 0, 7)).toEqual([6]);
    expect(nextSides(6)).toBe(8);
    expect(nextSides(20)).toBe(4);
    expect(parseDice([20, "x", 3, 6], [6, 6])).toEqual([20, 6]);
    expect(parseDice([], [6, 6])).toEqual([6, 6]);
    expect(parseDice("junk", [6])).toEqual([6]);
  });
});

describe("recording a round from elsewhere", () => {
  it("fills an empty last round, else adds one", async () => {
    const { newScorePad, addRound, writeRound: recordRound, totals } = await import("./scorePad.ts");
    let pad = addRound(newScorePad(["a", "b", "c"]));
    const first = recordRound(pad, { a: 51, b: -17 });
    expect(first.round).toBe(0);
    expect(first.pad.rounds).toEqual([[51, -17, 0]]);
    const second = recordRound(first.pad, { c: 9 });
    expect(second.round).toBe(1);
    expect(totals(second.pad)).toEqual([51, -17, 9]);
    pad = second.pad;
    expect(pad.rounds).toHaveLength(2);
  });
});
