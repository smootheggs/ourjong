import { describe, expect, it } from "vitest";
import { originAllowed } from "./tables.ts";

describe("originAllowed", () => {
  const site = "https://slothlynx.jorge.workers.dev";
  it("lets in the site itself, the Android app and native tools", () => {
    expect(originAllowed(site, site, undefined)).toBe(true);
    expect(originAllowed("https://appassets.androidplatform.net", site, undefined)).toBe(true);
    expect(originAllowed(null, site, undefined)).toBe(true);
  });
  it("keeps other pages out unless listed", () => {
    expect(originAllowed("https://evil.example", site, undefined)).toBe(false);
    expect(originAllowed("https://friend.example", site, "https://friend.example, https://x.example")).toBe(true);
    expect(originAllowed("https://anyone.example", site, "*")).toBe(true);
  });
});
