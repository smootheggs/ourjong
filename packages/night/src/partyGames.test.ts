import { describe, expect, it } from "vitest";
import {
  BANDS,
  COOP_CARDS,
  addSlips,
  dealTurn,
  fishbowlWinner,
  gotIt,
  mindMeldWinner,
  newFishbowl,
  newMindMeld,
  nextRound,
  nextUp,
  pointsFor,
  reveal,
  seededRng,
  setCall,
  setNeedle,
  skip,
  startPlay,
  startTurn,
  teamTotal,
  timeUp,
} from "./index.ts";

describe("mind meld", () => {
  it("scores 4, 3, 2 by distance", () => {
    expect(pointsFor(0.5, 0.5)).toBe(4);
    expect(pointsFor(0.5 + BANDS.four + 0.01, 0.5)).toBe(3);
    expect(pointsFor(0.5 + BANDS.three + 0.01, 0.5)).toBe(2);
    expect(pointsFor(0.9, 0.5)).toBe(0);
  });
  it("two teams alternate, the other team's call scores, first to 10 wins", () => {
    const rng = seededRng("mm");
    let g = newMindMeld(["a", "b", "c", "d"]);
    expect(g.coop).toBe(false);
    expect(g.teams.map((t) => t.playerIds)).toEqual([
      ["a", "c"],
      ["b", "d"],
    ]);
    g = dealTurn(g, rng);
    expect(g.turn!.team).toBe(0);
    expect(g.turn!.psychic).toBe("a");
    g = setNeedle(g, g.turn!.target + 0.05);
    g = setCall(g, "left");
    g = reveal(g);
    expect(g.teams[0]!.score).toBe(3);
    expect(g.teams[1]!.score).toBe(1);
    g = dealTurn(g, rng);
    expect(g.turn!.team).toBe(1);
    while (!g.over) {
      g = dealTurn(g, rng);
      g = reveal(setNeedle(g, g.turn!.target));
    }
    expect(mindMeldWinner(g)).not.toBeNull();
  });
  it("fewer than four players play together, seven cards", () => {
    const rng = seededRng("coop");
    let g = newMindMeld(["a", "b"]);
    expect(g.coop).toBe(true);
    for (let i = 0; i < COOP_CARDS; i++) g = reveal(dealTurn(g, rng));
    expect(g.over).toBe(true);
  });
});

describe("fishbowl", () => {
  it("three rounds with the same slips; time carries over when the bowl empties", () => {
    const rng = seededRng("fb");
    let g = newFishbowl(["a", "b", "c", "d"]);
    g = addSlips(g, ["Golden Gate Bridge", "  ", "Grandma's flan"]);
    g = addSlips(g, ["Pelé", "A rainbow"]);
    expect(g.slips).toHaveLength(4);
    g = startPlay(g, rng);
    expect(nextUp(g)).toMatchObject({ giver: "a", team: 0 });
    g = startTurn(g, 0, rng);
    g = skip(g, rng);
    g = gotIt(g, 1000, rng);
    g = gotIt(g, 2000, rng);
    g = timeUp(g);
    expect(nextUp(g)).toMatchObject({ giver: "b", team: 1 });
    g = startTurn(g, 0, rng);
    g = gotIt(g, 1000, rng);
    g = gotIt(g, 2000, rng);
    expect(g.phase).toBe("between");
    expect(g.teams.map(teamTotal)).toEqual([2, 2]);
    // Fox's giver had time left: they start the next round.
    expect(nextUp(g)).toMatchObject({ giver: "b", team: 1 });
    expect(nextUp(g).ms).toBeLessThan(60_000);
    g = nextRound(g, rng);
    expect(g.bowl).toHaveLength(4);
    for (let r = 1; r < 3; r++) {
      while (g.phase === "play") {
        g = startTurn(g, 0, rng);
        g = gotIt(g, 100, rng);
        if (g.phase === "play") g = timeUp(g);
      }
      if (g.phase === "between") g = nextRound(g, rng);
    }
    expect(g.phase).toBe("over");
    expect(g.teams[0]!.scores).toHaveLength(3);
    expect(fishbowlWinner(g) === null || typeof fishbowlWinner(g) === "number").toBe(true);
  });
});
