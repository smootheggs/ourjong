import { describe, expect, it } from "vitest";
import packed from "../../public/words-en.txt?raw";
import { unpackWords } from "@ourjong/night";

describe("the shipped word list", () => {
  it("unpacks to the whole list, game words included", () => {
    const words = unpackWords(packed);
    expect(words.size).toBe(269870);
    for (const w of ["qi", "za", "quartz", "cats", "running", "aah"]) expect(words.has(w)).toBe(true);
    for (const w of ["a", "qzx", "Quartz"]) expect(words.has(w)).toBe(false);
  });
});
