import { describe, expect, it } from "vitest";
import { resolveTheme } from "./roomTheme";
import { parseSettings } from "../settings";

describe("themes", () => {
  it("the felt stays the default, and unknown themes fall back to it", () => {
    expect(parseSettings({}).theme).toBe("felt");
    expect(parseSettings({ theme: "neon" }).theme).toBe("felt");
    expect(parseSettings({ theme: "oled" }).theme).toBe("oled");
    expect(parseSettings({ theme: "white", matchPhone: "yes" }).matchPhone).toBe(false);
  });
  it("the chosen theme shows unless it matches the phone", () => {
    expect(resolveTheme({ theme: "white", matchPhone: false }, true)).toBe("white");
    expect(resolveTheme({ theme: "felt", matchPhone: false }, false)).toBe("felt");
  });
  it("matching the phone means White by day and OLED black at night", () => {
    expect(resolveTheme({ theme: "felt", matchPhone: true }, false)).toBe("white");
    expect(resolveTheme({ theme: "felt", matchPhone: true }, true)).toBe("oled");
  });
});
