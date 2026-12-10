import { describe, expect, it } from "vitest";
import { TW_TAI } from "@ourjong/engine";
import { TAI_GROUPS } from "./ReferenceGuide";

describe("the guide's tai table", () => {
  it("lists every tai the engine scores, exactly once", () => {
    const listed = TAI_GROUPS.flatMap((g) => g.names);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual(Object.keys(TW_TAI).sort());
  });
});
