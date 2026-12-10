import { describe, expect, it } from "vitest";
import { EMPTY_WHO_AM_I, TILT_START, answer, currentWord, endRound, newWhoAmIRound, readTilt, recordWhoAmI, scoreOf, screenAxisG, seededRng, wordsSeen } from "./index.ts";

const words = ["Owl", "Bat", "Fox", "Yak"].map((text) => ({ text, category: "Animals" }));

describe("who am I round", () => {
  it("deals fresh words first and walks the deck", () => {
    let r = newWhoAmIRound("mei", words, new Set(["Owl", "Bat"]), 60_000, seededRng("w"));
    expect(r.deck.slice(0, 2).map((w) => w.text).sort()).toEqual(["Fox", "Yak"]);
    expect(r.deck).toHaveLength(4);
    r = answer(r, true);
    r = answer(r, false);
    expect(scoreOf(r)).toBe(1);
    expect(r.results.map((x) => x.got)).toEqual([true, false]);
    r = answer(answer(r, true), true);
    expect(r.over).toBe(true);
    expect(currentWord(r)).toBeNull();
    expect(answer(r, true)).toBe(r);
  });

  it("ends when time is up and adds up over the night", () => {
    const r = endRound(answer(newWhoAmIRound("kai", words, new Set(), 60_000, seededRng("x")), true));
    expect(r.over).toBe(true);
    const m = recordWhoAmI(recordWhoAmI(EMPTY_WHO_AM_I, r), r);
    expect(m.scores.kai).toBe(2);
    expect(wordsSeen(m).size).toBe(1);
    expect(recordWhoAmI(EMPTY_WHO_AM_I, newWhoAmIRound("kai", words, new Set(), 1, seededRng("y")))).toBe(EMPTY_WHO_AM_I);
    expect(() => newWhoAmIRound("kai", [], new Set(), 1, seededRng("y"))).toThrow();
  });
});

describe("tilt reader", () => {
  it("needs the device upright before it counts a tilt", () => {
    let { state, event } = readTilt(TILT_START, -0.9);
    expect(event).toBeNull();
    ({ state, event } = readTilt(state, 0.1));
    expect(state.armed).toBe(true);
    ({ state, event } = readTilt(state, -0.8));
    expect(event).toBe("got");
    // Still tilted: no second answer until it comes back.
    ({ state, event } = readTilt(state, -0.95));
    expect(event).toBeNull();
    ({ state, event } = readTilt(state, 0.5));
    expect(event).toBeNull();
    ({ state, event } = readTilt(state, 0));
    ({ state, event } = readTilt(state, 0.7));
    expect(event).toBe("pass");
    expect(readTilt(state, Number.NaN).event).toBeNull();
  });

  it("reads gravity along the screen's axis whichever way the device is turned", () => {
    expect(screenAxisG(0, 0, 9.81)).toBeCloseTo(1);
    expect(screenAxisG(9.81, 0, 0)).toBeCloseTo(0);
    expect(screenAxisG(0, 6.9, -6.9)).toBeCloseTo(-0.707, 2);
    expect(screenAxisG(0, 0, null)).toBeNaN();
    expect(screenAxisG(0.1, 0.1, 0.1)).toBeNaN();
  });
});
