/** Small helpers shared by the Play Together lobbies: room codes and the remembered name. */

// No I or O: too easy to mistake for 1 and 0 when read out.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const NAME_KEY = "ourjong.name";

export function randomCode(): string {
  const bytes = new Uint32Array(4);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 2 ** 32);
  }
  return Array.from(bytes, (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("");
}

export const cleanCode = (value: string): string =>
  value
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase()
    .slice(0, 4);

export function savedName(): string {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function rememberName(name: string): void {
  try {
    window.localStorage.setItem(NAME_KEY, name);
  } catch {
    /* not remembering it is fine */
  }
}
