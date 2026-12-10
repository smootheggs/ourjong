import { unpackWords } from "@ourjong/night";

/**
 * The Crossword Tiles word list: about 270,000 English words, shipped with the app (public/
 * words-en.txt, packed by tools/pack-words.mjs) and loaded the first time a word is checked.
 * Source: the Letterpress list (atebits/Words, CC0), as filtered by sindresorhus/word-list (MIT).
 */
let loading: Promise<Set<string> | null> | null = null;

export function loadWords(): Promise<Set<string> | null> {
  loading ??= fetch(`${import.meta.env.BASE_URL}words-en.txt`)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then(unpackWords)
    .catch(() => {
      loading = null; // try again next time
      return null;
    });
  return loading;
}
