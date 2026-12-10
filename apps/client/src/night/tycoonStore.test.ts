import { describe, expect, it } from "vitest";
import { editProperty } from "@ourjong/night";
import { DEFAULT_TYCOON, loadTycoonPrefs, saveTycoonPrefs } from "./tycoonStore";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe("the Property Tycoon bank's saved edition", () => {
  it("keeps your names, prices and house rules", () => {
    const store = memory();
    const edition = editProperty(DEFAULT_TYCOON.edition, "kite", { name: "Ocean Drive", price: 110 });
    saveTycoonPrefs(store, { edition, rules: { startingCash: 2000, salary: 400, pot: false } });
    const back = loadTycoonPrefs(store);
    expect(back.edition.properties.find((p) => p.id === "kite")).toMatchObject({ name: "Ocean Drive", price: 110 });
    expect(back.rules).toEqual({ startingCash: 2000, salary: 400, pot: false });
  });

  it("falls back for anything broken", () => {
    const store = memory();
    store.setItem("ourjong.tycoon.v1", "{oops");
    expect(loadTycoonPrefs(store)).toEqual(DEFAULT_TYCOON);
    expect(loadTycoonPrefs(null)).toEqual(DEFAULT_TYCOON);
  });
});
