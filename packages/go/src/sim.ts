import { BLACK, EMPTY, PASS, WHITE, neighboursOf } from "./board.ts";
import type { GoPosition, Stone } from "./board.ts";
import type { Rng } from "./random.ts";

/**
 * A fast, mutable board for the bot's random playouts. Same rules as board.ts (captures, no
 * suicide, simple ko), built for speed: flat typed arrays, a stamp array instead of fresh "seen"
 * sets, and a liberty check that stops at the first liberty it finds.
 */
export class Sim {
  readonly size: number;
  readonly n: number;
  readonly nb: readonly Int16Array[];
  board: Uint8Array;
  turn: Stone = BLACK;
  ko = -1;
  passes = 0;
  /** Stones captured by each side this game: [unused, black, white]. */
  captures = [0, 0, 0];
  private readonly stamp: Uint32Array;
  private mark = 1;
  private readonly stack: Int16Array;
  private readonly diagonals: readonly Int16Array[];

  constructor(size: number) {
    this.size = size;
    this.n = size * size;
    this.nb = neighboursOf(size);
    this.board = new Uint8Array(this.n);
    this.stamp = new Uint32Array(this.n);
    this.stack = new Int16Array(this.n);
    this.diagonals = Array.from({ length: this.n }, (_, p) => {
      const x = p % size;
      const y = Math.floor(p / size);
      const out: number[] = [];
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < size && ny < size) out.push(ny * size + nx);
      }
      return Int16Array.from(out);
    });
  }

  load(pos: GoPosition): this {
    this.board.set(pos.board);
    this.turn = pos.turn;
    this.ko = pos.ko;
    this.passes = pos.passes;
    this.captures = [0, pos.captures[1], pos.captures[2]];
    return this;
  }

  private nextMark(): number {
    this.mark++;
    if (this.mark === 0xffffffff) {
      this.stamp.fill(0);
      this.mark = 1;
    }
    return this.mark;
  }

  /** Does the group at `p` have a liberty other than `except`? */
  hasLiberty(p: number, except: number): boolean {
    const colour = this.board[p];
    const m = this.nextMark();
    const stack = this.stack;
    let top = 0;
    stack[top++] = p;
    this.stamp[p] = m;
    while (top > 0) {
      const s = stack[--top]!;
      for (const q of this.nb[s]!) {
        const c = this.board[q];
        if (c === EMPTY) {
          if (q !== except) return true;
        } else if (c === colour && this.stamp[q] !== m) {
          this.stamp[q] = m;
          stack[top++] = q;
        }
      }
    }
    return false;
  }

  /** How many liberties the group at `p` has, counting up to `cap`. */
  liberties(p: number, cap = 99): number {
    const colour = this.board[p];
    const m = this.nextMark();
    const lm = this.nextMark();
    const stack = this.stack;
    let top = 0;
    let libs = 0;
    stack[top++] = p;
    this.stamp[p] = m;
    // Stones get one mark and liberties another: a point is never both.
    while (top > 0) {
      const s = stack[--top]!;
      for (const q of this.nb[s]!) {
        const c = this.board[q];
        if (c === EMPTY) {
          if (this.stamp[q] !== lm) {
            this.stamp[q] = lm;
            if (++libs >= cap) return libs;
          }
        } else if (c === colour && this.stamp[q] !== m) {
          this.stamp[q] = m;
          stack[top++] = q;
        }
      }
    }
    return libs;
  }

  private removeGroup(p: number): number {
    const colour = this.board[p];
    const stack = this.stack;
    let top = 0;
    let count = 0;
    stack[top++] = p;
    this.board[p] = EMPTY;
    while (top > 0) {
      const s = stack[--top]!;
      count++;
      for (const q of this.nb[s]!) {
        if (this.board[q] === colour) {
          this.board[q] = EMPTY;
          stack[top++] = q;
        }
      }
    }
    return count;
  }

  /** Legal for the side to move: empty, not ko, not suicide. */
  isLegal(p: number): boolean {
    if (this.board[p] !== EMPTY || p === this.ko) return false;
    const me = this.turn;
    for (const q of this.nb[p]!) {
      const c = this.board[q];
      if (c === EMPTY) return true;
      if (c === me ? this.hasLiberty(q, p) : !this.hasLiberty(q, p)) return true;
    }
    return false;
  }

  /** A real eye of `colour` at `p` (filling it would only hurt): playouts never fill these. */
  isEye(p: number, colour: Stone): boolean {
    if (this.board[p] !== EMPTY) return false;
    for (const q of this.nb[p]!) if (this.board[q] !== colour) return false;
    const enemy = colour === BLACK ? WHITE : BLACK;
    let bad = 0;
    const diag = this.diagonals[p]!;
    for (const q of diag) if (this.board[q] === enemy) bad++;
    return diag.length < 4 ? bad === 0 : bad < 2;
  }

  /** Plays a legal move (or PASS) and returns the stones it captured. */
  play(p: number): number {
    const me = this.turn;
    const them: Stone = me === BLACK ? WHITE : BLACK;
    this.turn = them;
    if (p === PASS) {
      this.passes++;
      this.ko = -1;
      return 0;
    }
    this.passes = 0;
    this.board[p] = me;
    let captured = 0;
    let lastCaptured = -1;
    for (const q of this.nb[p]!) {
      if (this.board[q] === them && !this.hasLiberty(q, -1)) {
        lastCaptured = q;
        captured += this.removeGroup(q);
      }
    }
    this.captures[me]! += captured;
    this.ko = -1;
    if (captured === 1) {
      // A single stone that took a single stone and now has one liberty: that point is ko.
      let alone = true;
      let libs = 0;
      for (const q of this.nb[p]!) {
        if (this.board[q] === me) alone = false;
        else if (this.board[q] === EMPTY) libs++;
      }
      if (alone && libs === 1) this.ko = lastCaptured;
    }
    return captured;
  }

  /** A random legal move that does not fill one's own eye, or PASS. */
  randomMove(rng: Rng): number {
    const n = this.n;
    const start = Math.floor(rng() * n);
    const me = this.turn;
    for (let i = 0; i < n; i++) {
      const p = (start + i) % n;
      if (this.board[p] === EMPTY && !this.isEye(p, me) && this.isLegal(p)) return p;
    }
    return PASS;
  }

  /** A capture if one is on offer (for stronger playouts), else -1. */
  captureMove(rng: Rng): number {
    const n = this.n;
    const them = this.turn === BLACK ? WHITE : BLACK;
    const start = Math.floor(rng() * n);
    for (let i = 0; i < n; i++) {
      const p = (start + i) % n;
      if (this.board[p] !== them) continue;
      // A group in atari: its single liberty captures it.
      let lib = -1;
      let count = 0;
      for (const q of this.nb[p]!) if (this.board[q] === EMPTY) {
        lib = q;
        count++;
      }
      if (count === 1 && !this.hasLiberty(p, lib) && this.isLegal(lib)) return lib;
    }
    return -1;
  }

  /** Area score at the end of a playout: stones plus single-colour empty points. Black minus white. */
  areaScore(): number {
    let score = 0;
    for (let p = 0; p < this.n; p++) {
      const c = this.board[p];
      if (c === BLACK) score++;
      else if (c === WHITE) score--;
      else {
        let b = false;
        let w = false;
        for (const q of this.nb[p]!) {
          if (this.board[q] === BLACK) b = true;
          else if (this.board[q] === WHITE) w = true;
        }
        if (b && !w) score++;
        else if (w && !b) score--;
      }
    }
    return score;
  }

  /**
   * Plays random moves to the end (both sides passing) and returns the area score, black minus
   * white. `firstBy` records who first played each point, for the bot's AMAF statistics.
   */
  playout(rng: Rng, captureFirst: boolean, firstBy?: Uint8Array): number {
    const limit = this.n * 3;
    let moves = 0;
    while (this.passes < 2 && moves < limit) {
      let p = captureFirst && rng() < 0.7 ? this.captureMove(rng) : -1;
      if (p < 0) p = this.randomMove(rng);
      if (firstBy && p !== PASS && firstBy[p] === 0) firstBy[p] = this.turn;
      this.play(p);
      moves++;
    }
    return this.areaScore();
  }
}
