// Packs a word list (one lowercase word a line, sorted) for the Crossword Tiles word check.
// Each line keeps only what differs from the word before it: one character for how many
// letters it shares with that word ("0"–"9", then "a"–"z" for 10–35), then the new letters.
// Usage: node tools/pack-words.mjs <words.txt> apps/client/public/words-en.txt
import { readFileSync, writeFileSync } from "node:fs";

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("usage: node tools/pack-words.mjs <words.txt> <out.txt>");
  process.exit(1);
}
const words = readFileSync(input, "utf8").split("\n").map((w) => w.trim()).filter((w) => /^[a-z]{2,15}$/.test(w)).sort();
let previous = "";
const lines = [];
for (const word of new Set(words)) {
  let shared = 0;
  while (shared < Math.min(35, previous.length, word.length) && previous[shared] === word[shared]) shared++;
  lines.push(shared.toString(36) + word.slice(shared));
  previous = word;
}
writeFileSync(output, lines.join("\n") + "\n");
console.log(`${lines.length} words → ${output}`);
