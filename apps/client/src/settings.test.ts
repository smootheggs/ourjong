import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, LEGACY_DIFFICULTY_KEY, SETTINGS_KEY, loadSettings, parseSettings, saveSettings } from "./settings";
import type { KeyValueStore } from "./settings";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe("parseSettings", () => {
  it("returns the defaults for anything that isn't an object", () => {
    for (const raw of [null, undefined, 3, "x", []]) expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid fields and replaces only the bad ones", () => {
    const parsed = parseSettings({ sound: false, haptics: "yes", botLevel: 3, mahjongRules: "mcr", extra: 1 });
    expect(parsed).toEqual({ ...DEFAULT_SETTINGS, sound: false, botLevel: 3 });
  });

  it("accepts every valid rules choice", () => {
    expect(parseSettings({ mahjongRules: "tw" }).mahjongRules).toBe("tw");
    expect(parseSettings({ mahjongRules: "hk" }).mahjongRules).toBe("hk");
    expect(parseSettings({ mahjongRules: "jp" }).mahjongRules).toBe("jp");
  });
});

describe("loadSettings / saveSettings", () => {
  it("round-trips", () => {
    const store = memoryStore();
    const settings = { ...DEFAULT_SETTINGS, sound: false, coachDefault: true, botLevel: 2 as const };
    saveSettings(store, settings);
    expect(loadSettings(store)).toEqual(settings);
  });

  it("brings over the bot level from the old difficulty key", () => {
    expect(loadSettings(memoryStore({ [LEGACY_DIFFICULTY_KEY]: "3" })).botLevel).toBe(3);
    expect(loadSettings(memoryStore({ [LEGACY_DIFFICULTY_KEY]: "9" }))).toEqual(DEFAULT_SETTINGS);
  });

  it("prefers the new key over the old one", () => {
    const store = memoryStore({ [LEGACY_DIFFICULTY_KEY]: "3", [SETTINGS_KEY]: JSON.stringify({ botLevel: 2 }) });
    expect(loadSettings(store).botLevel).toBe(2);
  });

  it("survives corrupt JSON and a store that throws", () => {
    expect(loadSettings(memoryStore({ [SETTINGS_KEY]: "{not json" }))).toEqual(DEFAULT_SETTINGS);
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => undefined,
    };
    expect(loadSettings(throwing)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(throwing, DEFAULT_SETTINGS)).not.toThrow();
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("the game server's address", () => {
  it("keeps an http(s) origin and nothing else", async () => {
    const { cleanServerUrl } = await import("./settings");
    expect(cleanServerUrl("https://play.example.com/path?x=1")).toBe("https://play.example.com");
    expect(cleanServerUrl("play.example.com")).toBe("https://play.example.com");
    expect(cleanServerUrl("http://192.168.1.5:3001")).toBe("http://192.168.1.5:3001");
    for (const bad of ["", "   ", "javascript:alert(1)", "ftp://x", "https://user:pw@x.com", 42, null, "x".repeat(300)]) {
      expect(cleanServerUrl(bad)).toBe("");
    }
  });
});
