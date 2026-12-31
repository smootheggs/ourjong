import { describe, expect, it } from "vitest";
import { dominoSet, fives as f, seededRng, tiengow as tg, train as t } from "./index.ts";

describe("sets", () => {
  it("has 28 double-six and 91 double-twelve tiles", () => {
    expect(dominoSet(6)).toHaveLength(28);
    expect(dominoSet(12)).toHaveLength(91);
  });
});

describe("all fives", () => {
  const d = (a: number, b: number, id = a * 10 + b) => ({ id, a, b });
  const lineOf = (center: ReturnType<typeof d>, arms: Partial<Record<f.Arm, [number, number, number][]>>): f.Line => ({
    center,
    spinner: center.a === center.b,
    arms: {
      left: (arms.left ?? []).map(([a, b, open]) => ({ tile: d(a, b), open })),
      right: (arms.right ?? []).map(([a, b, open]) => ({ tile: d(a, b), open })),
      up: (arms.up ?? []).map(([a, b, open]) => ({ tile: d(a, b), open })),
      down: (arms.down ?? []).map(([a, b, open]) => ({ tile: d(a, b), open })),
    },
  });

  it("counts the ends, doubles in full", () => {
    expect(f.endCount(lineOf(d(5, 5), {}))).toBe(10);
    expect(f.endCount(lineOf(d(3, 2), {}))).toBe(5);
    // 5-5 spinner with 5-1 on the left: 1 + the double's other side (10).
    expect(f.endCount(lineOf(d(5, 5), { left: [[5, 1, 1]] }))).toBe(11);
    // Both sides played, up and down open but empty: they don't count.
    expect(f.endCount(lineOf(d(5, 5), { left: [[5, 1, 1]], right: [[5, 4, 4]] }))).toBe(5);
    expect(f.endCount(lineOf(d(5, 5), { left: [[5, 1, 1]], right: [[5, 4, 4]], up: [[5, 0, 0]] }))).toBe(5);
    // A double at the end of an arm counts both halves.
    expect(f.endCount(lineOf(d(3, 2), { left: [[3, 3, 3]] }))).toBe(8);
  });

  it("opens the spinner's other sides once both are played", () => {
    expect(f.armEnd(lineOf(d(5, 5), { left: [[5, 1, 1]] }), "up")).toBeNull();
    expect(f.armEnd(lineOf(d(5, 5), { left: [[5, 1, 1]], right: [[5, 4, 4]] }), "up")).toBe(5);
    expect(f.armEnd(lineOf(d(3, 2), { left: [[3, 1, 1]], right: [[2, 4, 4]] }), "up")).toBeNull();
  });

  it("plays whole games with bots to the target", () => {
    for (const players of [2, 3, 4]) {
      const rng = seededRng(`fives-${players}`);
      let scores = Array(players).fill(0) as number[];
      let leader: number | null = null;
      for (let hand = 0; hand < 40 && Math.max(...scores) < 150; hand++) {
        let h = f.dealFives(players, scores, leader, rng);
        const total = h.hands.flat().length + h.boneyard.length;
        expect(total).toBe(28);
        for (let step = 0; !h.over && step < 500; step++) {
          const m = f.fivesBot(h, ((h.turn % 3) + 1) as f.FivesLevel, rng);
          if (m) h = f.playFives(h, m);
          else if (h.boneyard.length) h = f.drawFives(h);
          else h = f.passFives(h);
        }
        expect(h.over).not.toBeNull();
        for (const s of h.scores) expect(s % 5).toBe(0);
        scores = [...h.scores];
        leader = h.over!.winner;
      }
      expect(Math.max(...scores)).toBeGreaterThanOrEqual(150);
    }
  });
});

describe("mexican train", () => {
  const run = (players: number, levels: t.TrainLevel[], seed: string) => {
    const rng = seededRng(seed);
    let r = t.dealTrain(players, 12, 0, rng);
    expect(r.hands.flat().length + r.boneyard.length).toBe(90);
    for (let step = 0; !r.over && step < 2000; step++) {
      const m = t.trainBot(r, levels[r.turn]!, rng);
      if (m) r = t.playTrain(r, m);
      else if (t.canDraw(r)) r = t.drawTrain(r);
      else r = t.passTrain(r);
    }
    return r;
  };

  it("deals 15 tiles each to four and keeps the engine out", () => {
    const r = t.dealTrain(4, 9, 0, seededRng("deal"));
    expect(r.hands.every((h) => h.length === 15)).toBe(true);
    expect(r.engine).toMatchObject({ a: 9, b: 9 });
    expect(r.hands.flat().some((x) => x.a === 9 && x.b === 9)).toBe(false);
  });

  it("makes a double be covered before anything else", () => {
    let r = t.dealTrain(2, 12, 0, seededRng("double"));
    const seven = { id: 998, a: 7, b: 7 };
    const cover = { id: 997, a: 7, b: 3 };
    r = { ...r, trains: r.trains.map((tr, i) => (i === 0 ? { ...tr, tiles: [{ tile: { id: 999, a: 12, b: 7 }, open: 7 }] } : tr)), hands: [[seven, cover, ...r.hands[0]!.slice(2)], r.hands[1]!] };
    r = t.playTrain(r, { tile: seven, train: 0 });
    expect(r.turn).toBe(0);
    expect(r.open).toBe(0);
    expect(t.trainMoves(r).every((m) => m.train === 0 && (m.tile.a === 7 || m.tile.b === 7))).toBe(true);
    r = t.playTrain(r, { tile: cover, train: 0 });
    expect(r.open).toBeNull();
    expect(r.turn).toBe(1);
  });

  it("raises the marker on a pass and lowers it on your own play", () => {
    let r = t.dealTrain(2, 12, 0, seededRng("marker"));
    r = { ...r, hands: [[{ id: 900, a: 1, b: 2 }], r.hands[1]!], boneyard: [] };
    expect(t.canPass(r)).toBe(true);
    r = t.passTrain(r);
    expect(r.trains[0]!.marker).toBe(true);
    expect(t.playableTrains(r, 1)).toContain(0);
  });

  it("plays rounds to the end, and the expert usually beats the novice", () => {
    let expert = 0;
    for (let i = 0; i < 30; i++) {
      const r = run(2, [3, 1], `vs-${i}`);
      expect(r.over).not.toBeNull();
      if (t.handScore(r.hands[0]!) < t.handScore(r.hands[1]!)) expert++;
    }
    expect(expert).toBeGreaterThan(16);
    expect(run(4, [1, 2, 3, 2], "four").over).not.toBeNull();
  });

  it("finds the longest run", () => {
    const tiles = [
      { id: 1, a: 12, b: 3 },
      { id: 2, a: 3, b: 5 },
      { id: 3, a: 5, b: 9 },
      { id: 4, a: 12, b: 11 },
    ];
    expect(t.longestRun(12, tiles).map((x) => x.id)).toEqual([1, 2, 3]);
  });
});

describe("tien gow", () => {
  const set = tg.tienGowSet();
  const find = (name: string, a?: number) => set.filter((x) => x.name === name && (a === undefined || x.a === a || x.b === a));

  it("has 32 tiles: 22 civil, 10 military", () => {
    expect(set).toHaveLength(32);
    expect(set.filter((x) => x.suit === "civil")).toHaveLength(22);
    // Every pip total counted: each civil tile twice, each military once.
    expect(new Set(set.map((x) => `${x.a}-${x.b}`)).size).toBe(21);
  });

  it("ranks and recognises combinations", () => {
    const [h1, h2] = find("Heaven");
    const nines = find("Nine");
    expect(tg.combo([h1!, h2!])!.kind).toBe("pair-civil");
    expect(tg.combo([nines[0]!, nines[1]!])!.kind).toBe("pair-military");
    expect(tg.combo([h1!, nines[0]!])!.name).toBe("Heaven nine");
    expect(tg.combo([h1!, h2!, nines[0]!])!.kind).toBe("triplet");
    expect(tg.combo([h1!, h2!, ...nines])!.kind).toBe("quartet");
    expect(tg.combo([find("Six")[0]!, find("Three")[0]!])!.kind).toBe("supreme");
    expect(tg.combo([h1!, find("Earth")[0]!])).toBeNull();
    const eights = find("Eight");
    expect(tg.combo([nines[0]!, eights[0]!])).toBeNull();
  });

  it("lets the first of equal tiles win", () => {
    const [n1, n2] = find("Nine");
    const pair = (seat: number, tiles: tg.Tile[], down = false): tg.TrickPlay => ({ seat, tiles, down });
    expect(tg.trickBest([pair(0, [n1!]), pair(1, [n2!])])!.seat).toBe(0);
    expect(tg.beats(tg.combo([find("Heaven")[0]!]), tg.combo([n1!])!)).toBe(false);
    expect(tg.trickBest([pair(0, [find("Plum")[0]!]), pair(1, [find("Heaven")[0]!]), pair(2, [find("Earth")[0]!])])!.seat).toBe(1);
  });

  it("plays hands to the end and settles the score", () => {
    const rng = seededRng("tiengow");
    let scores = [0, 0, 0, 0];
    let banker = 0;
    for (let hand = 0; hand < 30; hand++) {
      let h = tg.dealTienGow(banker, scores, rng);
      for (let step = 0; !h.over && step < 100; step++) h = tg.playTienGow(h, tg.tienGowBot(h, ((h.turn % 3) + 1) as tg.TienGowLevel, rng));
      expect(h.over).not.toBeNull();
      expect(h.taken.reduce((a, b) => a + b, 0)).toBe(8);
      scores = [...h.scores];
      banker = h.over!.winner;
    }
  });

  it("refuses bad plays", () => {
    let h = tg.dealTienGow(0, [0, 0, 0, 0], seededRng("bad"));
    expect(tg.legalPlay(h, { tiles: [h.hands[1]![0]!], down: false })).not.toBeNull();
    h = tg.playTienGow(h, { tiles: [h.hands[0]![0]!], down: false });
    expect(tg.legalPlay(h, { tiles: h.hands[1]!.slice(0, 2), down: true })).toMatch(/Play 1 tile/);
  });
});

describe("all fives: drawing", () => {
  it("draws only when no tile can be played", () => {
    const h = f.dealFives(2, [0, 0], null, seededRng("fives-draw"));
    // The opening player can play any tile: drawing isn't allowed.
    expect(f.fivesMoves(h).length).toBeGreaterThan(0);
    expect(f.canDrawFives(h)).toBe(false);
    expect(() => f.drawFives(h)).toThrow(/play/);
  });
});
