import { afterEach, describe, expect, it, vi } from "vitest";
import { checkForUpdate } from "./update";

class MemoryStorage {
  private readonly m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("the update check", () => {
  it("remembers a check that got no answer, so the next screen doesn't ask again at once", async () => {
    const store = new MemoryStorage();
    vi.stubGlobal("localStorage", store);
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    await expect(checkForUpdate()).resolves.toBeNull();
    expect(Number(store.getItem("ourjong.update.tried.v1"))).toBeGreaterThan(0);
  });
});
