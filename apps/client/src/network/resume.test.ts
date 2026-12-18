import { beforeEach, describe, expect, it } from "vitest";
import { clearTable, loadSeat, markTable, pendingTable, RESUME_WITHIN_MS, saveSeat } from "./resume";

/** Just enough of a browser window: two storages and a location (the tests run in Node). */
class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}
(globalThis as Record<string, unknown>).window = { localStorage: new MemoryStorage(), sessionStorage: new MemoryStorage(), location: { hostname: "localhost" } };

describe("coming back to a table", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("remembers the table for half an hour", () => {
    markTable("chess", { kind: "lan-guest", url: "ws://192.168.1.20:8765/room" }, 1_000);
    expect(pendingTable(RESUME_WITHIN_MS, 1_000 + 60_000)).toEqual({ game: "chess", target: { kind: "lan-guest", url: "ws://192.168.1.20:8765/room" }, savedAt: 1_000 });
    expect(pendingTable(RESUME_WITHIN_MS, 1_000 + RESUME_WITHIN_MS + 1)).toBeNull();
  });

  it("forgets a table left on purpose, but only that game's", () => {
    markTable("go", { kind: "lan-host" });
    clearTable("chess");
    expect(pendingTable()?.game).toBe("go");
    clearTable("go");
    expect(pendingTable()).toBeNull();
  });

  it("ignores junk", () => {
    window.localStorage.setItem("ourjong.table.v1", '{"game":"chess","target":{"kind":"evil"},"savedAt":1}');
    expect(pendingTable(Number.MAX_SAFE_INTEGER)).toBeNull();
    window.localStorage.setItem("ourjong.table.v1", "not json");
    expect(pendingTable()).toBeNull();
  });

  it("keeps a seat's token, but not an old one", () => {
    saveSeat("k", { code: "ABCD", name: "Mei", token: "t0k" }, 5_000);
    expect(loadSeat("k", 5_000 + 1_000)).toEqual({ code: "ABCD", name: "Mei", token: "t0k" });
    expect(loadSeat("k", 5_000 + RESUME_WITHIN_MS + 1)).toBeNull();
    saveSeat("k", null);
    expect(loadSeat("k")).toBeNull();
  });
});
