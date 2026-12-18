import { describe, expect, it } from "vitest";
import { isNewer, parseVersion } from "./update";

describe("update check", () => {
  it("reads release tags", () => {
    expect(parseVersion("ourjong-v2.16.0")).toEqual([2, 16, 0]);
    expect(parseVersion("v3.1")).toEqual([3, 1, 0]);
    expect(parseVersion("nightly")).toBeNull();
  });
  it("compares versions part by part", () => {
    expect(isNewer("2.16.0", "2.15.0")).toBe(true);
    expect(isNewer("2.10.0", "2.9.9")).toBe(true);
    expect(isNewer("2.15.0", "2.15.0")).toBe(false);
    expect(isNewer("2.14.1", "2.15.0")).toBe(false);
    expect(isNewer("garbage", "2.15.0")).toBe(false);
  });
});
