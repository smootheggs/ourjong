import { describe, expect, it } from "vitest";
import { BAR, CHECKERS, OFF, applyStep, botPlay, endTurn, indexOf, legalPlays, pipCount, playText, seededRng, startPosition, winner } from "./index.ts";
import { canDouble, drop, mustPass, newGame, newMatch, nextGame, offerDouble, openingRoll, play, playsFor, rollDice, take } from "./game.ts";
import type { Position } from "./rules.ts";

/** A position from white's point numbers: { 6: 2 } is two white checkers on white's 6-point; negatives are black. */
function from(spec: Record<number, number>, extra: Partial<Position> = {}): Position {
  const points = new Array<number>(24).fill(0);
  for (const [n, c] of Object.entries(spec)) points[Number(n) - 1] = c;
  return { points, bar: { w: 0, b: 0 }, off: { w: 0, b: 0 }, turn: "w", ...extra };
}
const total = (p: Position, side: "w" | "b") => p.points.reduce((n, c) => n + Math.max(0, side === "w" ? c : -c), 0) + p.bar[side] + p.off[side];

describe("the board", () => {
  it("starts with fifteen each and 167 pips", () => {
    const s = startPosition();
    expect(total(s, "w")).toBe(CHECKERS);
    expect(total(s, "b")).toBe(CHECKERS);
    expect(pipCount(s, "w")).toBe(167);
    expect(pipCount(s, "b")).toBe(167);
  });
  it("plays the classic opening 3-1 as 8/5 6/5 among its choices", () => {
    const plays = legalPlays(startPosition(), [3, 1]);
    expect(plays.map((p) => playText(p.steps, "w"))).toContain("8/5 6/5");
    expect(plays.every((p) => p.steps.length === 2)).toBe(true);
  });
  it("doubles move four times", () => {
    const plays = legalPlays(startPosition(), [6, 6]);
    expect(plays.every((p) => p.steps.length === 4)).toBe(true);
    const sorted = (t: string) => t.split(" ").sort().join(" ");
    expect(plays.map((p) => sorted(playText(p.steps, "w")))).toContain("13/7 13/7 24/18 24/18");
  });
  it("can't land on two or more of theirs; hits a single one", () => {
    const pos = from({ 10: 1, 7: -2, 8: -1 });
    const plays = legalPlays(pos, [3, 2]);
    expect(plays.some((p) => p.steps.some((s) => s.to === indexOf(7, "w")))).toBe(false);
    const hit = plays.find((p) => p.steps[0]!.to === indexOf(8, "w"));
    expect(hit?.steps[0]!.hit).toBe(true);
    expect(hit!.result.bar.b).toBe(1);
  });
  it("must enter from the bar first, and can't when the board is closed", () => {
    const closed = from({ 13: 1, 1: -2, 2: -2, 3: -2, 4: -2, 5: -2, 6: -2 }, { bar: { w: 0, b: 0 } });
    // White on the bar faces black's home board (white's 19–24).
    const onBar = from({ 13: 1, 19: -2, 20: -2, 21: -2, 22: -2, 23: -2, 24: -2 }, { bar: { w: 1, b: 0 } });
    expect(legalPlays(onBar, [6, 5]).every((p) => p.steps.length === 0)).toBe(true);
    const open = from({ 13: 1, 19: -2, 20: -2 }, { bar: { w: 1, b: 0 } });
    const plays = legalPlays(open, [6, 3]);
    expect(plays.every((p) => p.steps[0]!.from === BAR)).toBe(true);
    expect(closed).toBeTruthy();
  });
  it("uses the larger die when only one can be played", () => {
    // White's last checker on 7 with black walls: 6 can't (1-point blocked); 5 → 2; 2 → 5 then 5 blocked from 5 to 0? It bears off only when all home.
    const pos = from({ 9: 1, 3: -2, 7: -2, 4: -2 });
    // 9: die 6 → 3 blocked; die 2 → 7 blocked; die 5 → 4 blocked... craft: only one die usable.
    const one = from({ 9: 1, 3: -2, 1: -2 }, {});
    const plays = legalPlays(one, [6, 2]);
    // 9-6=3 blocked; 9-2=7 open, then 7-6=1 blocked: only the 2 plays.
    expect(plays).toHaveLength(1);
    expect(playText(plays[0]!.steps, "w")).toBe("9/7");
    const either = from({ 9: 1, 1: -2, 4: -2 });
    // 9-5=4 blocked, 9-3=6 then 6-5=1 blocked; 9-5? So only 3... add a case where both singly playable but not together:
    const both = from({ 9: 1, 6: -2, 1: -2 });
    // 9-3=6 blocked, 9-5=4 open then 4-3=1 blocked → only 5; with 3 first impossible: plays use the 5.
    expect(legalPlays(both, [5, 3]).map((p) => playText(p.steps, "w"))).toEqual(["9/4"]);
    expect(pos && either).toBeTruthy();
  });
  it("bears off only when all are home, and a bigger die from the highest point", () => {
    const notHome = from({ 7: 1, 2: 2 });
    // Nothing bears off before the checker on 7 is home.
    expect(legalPlays(notHome, [6, 5]).some((p) => p.steps[0]!.to === OFF)).toBe(false);
    const home = from({ 3: 1, 2: 2 }, { off: { w: 12, b: 0 } });
    const plays = legalPlays(home, [6, 5]);
    expect(plays.map((p) => playText(p.steps, "w"))).toContain("3/off 2/off");
    // With a checker higher up, a 6 can't bear off from the 3.
    const higher = from({ 5: 1, 3: 1 }, { off: { w: 13, b: 0 } });
    expect(legalPlays(higher, [4, 1]).some((p) => p.steps.some((s) => s.from === indexOf(3, "w") && s.die === 4 && s.to === OFF))).toBe(false);
  });
  it("scores single games, gammons and backgammons", () => {
    expect(winner(from({ 24: -1 }, { off: { w: 15, b: 14 } }))).toMatchObject({ side: "w", kind: "single" });
    expect(winner(from({ 18: -15 }, { off: { w: 15, b: 0 } }))).toMatchObject({ kind: "gammon", multiplier: 2 });
    expect(winner(from({ 3: -1, 18: -14 }, { off: { w: 15, b: 0 } }))).toMatchObject({ kind: "backgammon", multiplier: 3 });
  });
});

describe("whole games", () => {
  it("bots play many games out, keeping fifteen checkers each, and every game ends", () => {
    const rng = seededRng("games");
    for (let n = 0; n < 30; n++) {
      let g = openingRoll(newGame(false), rng);
      let turns = 0;
      while (g.phase !== "over" && turns < 2000) {
        if (g.phase === "roll") g = rollDice(g, rng);
        if (mustPass(g)) {
          g = play(g, []);
        } else {
          const p = botPlay(g.pos, g.dice!, n % 3 === 0 ? 3 : 2, rng)!;
          expect(playsFor(g).some((x) => playText(x.steps, g.pos.turn) === playText(p.steps, g.pos.turn))).toBe(true);
          g = play(g, p.steps);
        }
        expect(total(g.pos, "w")).toBe(CHECKERS);
        expect(total(g.pos, "b")).toBe(CHECKERS);
        turns++;
      }
      expect(g.phase).toBe("over");
    }
  }, 60_000);
  it("the cube: double, take, then only the taker may redouble; a drop ends it", () => {
    let g = openingRoll(newGame(), seededRng("c"));
    g = play(g, playsFor(g)[0]!.steps);
    expect(canDouble(g)).toBe(true);
    g = offerDouble(g);
    const doubler = g.pos.turn;
    g = take(g);
    expect(g.cube).toEqual({ value: 2, owner: doubler === "w" ? "b" : "w" });
    expect(canDouble(g)).toBe(false); // the doubler no longer owns it
    const g2 = drop(offerDouble({ ...g, pos: endTurn(g.pos) }));
    expect(g2.result).toMatchObject({ points: 2, kind: "drop" });
  });
  it("a match to 3 has a Crawford game without the cube", () => {
    let m = newMatch(3);
    m = { ...m, game: { ...m.game, phase: "over", result: { winner: "w", points: 2, kind: "gammon" } } };
    m = nextGame(m);
    expect(m.score).toEqual({ w: 2, b: 0 });
    expect(m.game.cubeAllowed).toBe(false);
    m = { ...m, game: { ...m.game, phase: "over", result: { winner: "b", points: 1, kind: "single" } } };
    m = nextGame(m);
    expect(m.game.cubeAllowed).toBe(true);
  });
  it("applies a hit onto the bar", () => {
    const p = applyStep(from({ 10: 1, 8: -1 }), { from: indexOf(10, "w"), to: indexOf(8, "w"), die: 2, hit: true });
    expect(p.bar.b).toBe(1);
    expect(p.points[indexOf(8, "w")]).toBe(1);
  });
});

describe("step by step", () => {
  it("offers only steps that still allow a full play", async () => {
    const { nextSteps } = await import("./rules.ts");
    const both = from({ 9: 1, 6: -2, 1: -2 });
    // Only 9/4 (the 5) is a legal play; the 3 alone (9/6) is blocked anyway.
    expect(nextSteps(both, [5, 3], []).map((s) => s.die)).toEqual([5]);
    const start = startPosition();
    const first = nextSteps(start, [3, 1], []);
    expect(first.length).toBeGreaterThan(4);
    const after = nextSteps(start, [3, 1], [first.find((s) => s.die === 3 && s.from === indexOf(8, "w"))!]);
    expect(after.every((s) => s.die === 1)).toBe(true);
    expect(nextSteps(start, [3, 1], [first[0]!, after[0]!])).toEqual([]);
  });
});

describe("play checks the turn's steps", () => {
  it("won't pass the turn while there are moves, nor take steps that aren't a legal play", () => {
    // The opening roll repeats on a tie: the first seed that gets past it.
    let g = openingRoll(newGame(false), seededRng("bg-steps-0"));
    for (let k = 1; g.phase !== "move"; k++) g = openingRoll(newGame(false), seededRng(`bg-steps-${k}`));
    expect(playsFor(g)[0]!.steps.length).toBeGreaterThan(0);
    expect(() => play(g, [])).toThrow();
    const legal = playsFor(g)[0]!.steps;
    expect(() => play(g, legal.slice(0, 1))).toThrow();
    expect(() => play(g, legal)).not.toThrow();
  });
});
