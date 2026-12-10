import { describe, expect, it } from "vitest";
import { DEFAULT_NIGHT, NIGHT_KEY, loadNightPrefs, parseNightPrefs, saveNightPrefs } from "./nightStore";

describe("night prefs", () => {
  it("keeps only known packs and drops the group when saving it is off", () => {
    const prefs = parseNightPrefs({ packIds: ["food", "nope", 3, "food"], group: [{ name: "Kai" }], saveGroup: false });
    expect(prefs.packIds).toEqual(["food"]);
    expect(prefs.group).toEqual([]);
  });

  it("never writes names unless the group is saved", () => {
    const data: Record<string, string> = {};
    const store = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), removeItem: () => undefined };
    const group = [{ id: "p1", name: "Kai", colour: 0 }];
    saveNightPrefs(store, { ...DEFAULT_NIGHT, saveGroup: false, group, groupName: "Sunday" });
    expect(data[NIGHT_KEY]).not.toContain("Kai");
    saveNightPrefs(store, { ...DEFAULT_NIGHT, saveGroup: true, group, groupName: "Sunday" });
    expect(loadNightPrefs(store).group.map((p) => p.name)).toEqual(["Kai"]);
    expect(loadNightPrefs(store).groupName).toBe("Sunday");
  });

  it("survives junk", () => {
    expect(parseNightPrefs("x")).toEqual(DEFAULT_NIGHT);
    expect(loadNightPrefs({ getItem: () => "{", setItem: () => undefined, removeItem: () => undefined })).toEqual(DEFAULT_NIGHT);
  });
});
