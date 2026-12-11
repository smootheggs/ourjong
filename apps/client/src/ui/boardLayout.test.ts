import { describe, expect, it } from "vitest";
import { boardLayout } from "./boardLayout";

const opts = { reserve: 340, sideMin: 280, sideMax: 420, gap: 16, minBoard: 240 };

describe("boardLayout", () => {
  it("a phone held upright: the board as wide as the screen", () => {
    expect(boardLayout(380, 860, opts)).toEqual({ mode: "portrait", board: 380, boardHeight: 380, panel: 380, compact: false });
  });
  it("a tablet upright, including a big one", () => {
    expect(boardLayout(768, 1220, opts)).toMatchObject({ mode: "portrait", board: 768 });
    expect(boardLayout(1100, 1760, opts)).toMatchObject({ mode: "portrait", board: 1100 });
  });
  it("a tablet on its side: the board as tall as the screen, the panel beside it", () => {
    expect(boardLayout(1248, 772, opts)).toEqual({ mode: "landscape", board: 772, boardHeight: 772, panel: 420, compact: false });
    expect(boardLayout(1780, 1100, opts)).toMatchObject({ mode: "landscape", board: 1100, panel: 420 });
  });
  it("a phone on its side keeps a usable board", () => {
    const l = boardLayout(860, 380, opts);
    expect(l.mode).toBe("landscape");
    expect(l.board).toBe(380);
    expect(l.panel).toBeGreaterThanOrEqual(280);
  });
  it("a narrow landscape window gives the panel its minimum", () => {
    const l = boardLayout(900, 700, opts);
    expect(l).toMatchObject({ mode: "landscape", board: 604, panel: 280 });
  });
  it("whole pixels, never negative", () => {
    const l = boardLayout(401.6, 100, opts);
    expect(Number.isInteger(l.board)).toBe(true);
    expect(l.board).toBeGreaterThanOrEqual(0);
  });
  it("a short phone squeezes the panel rather than the board", () => {
    const full = boardLayout(336, 616, opts);
    const squeezed = boardLayout(336, 616, { ...opts, compactReserve: 280 });
    expect(full.compact).toBe(false);
    expect(squeezed).toMatchObject({ mode: "portrait", board: 336, compact: true });
    // A tall phone has room for the whole panel and is not squeezed.
    expect(boardLayout(388, 891, { ...opts, compactReserve: 280 })).toMatchObject({ mode: "portrait", board: 388, compact: false });
  });
  it("fits a taller board (xiangqi, shogi) by its aspect", () => {
    const tall = { ...opts, aspect: 0.7 };
    const phone = boardLayout(388, 891, tall);
    expect(phone.mode).toBe("portrait");
    expect(phone.boardHeight).toBeLessThanOrEqual(891 - opts.reserve + 1);
    expect(phone.board).toBeLessThanOrEqual(388);
    const tablet = boardLayout(1248, 772, tall);
    expect(tablet).toMatchObject({ mode: "landscape" });
    expect(tablet.boardHeight).toBeLessThanOrEqual(772);
    expect(tablet.board + tall.gap + tablet.panel).toBeLessThanOrEqual(1248);
  });
});
