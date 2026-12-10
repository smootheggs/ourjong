/**
 * Tonight's table: who is playing, in seating order. Names are what people typed, trimmed and
 * capped; colours are handed out in seat order so each player keeps one all night.
 */
export interface NightPlayer {
  readonly id: string;
  readonly name: string;
  /** Index into the client's player colours. */
  readonly colour: number;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const MAX_NAME = 16;

/** A tidy name: trimmed, inner spaces collapsed, at most MAX_NAME characters (whole letters). */
export function cleanName(raw: string): string {
  return Array.from(raw.trim().replace(/\s+/g, " ")).slice(0, MAX_NAME).join("");
}

/** Why a name can't be added, or null when it can. */
export function nameProblem(players: readonly NightPlayer[], raw: string): string | null {
  const name = cleanName(raw);
  if (name === "") return "Type a name first";
  if (players.length >= MAX_PLAYERS) return `Up to ${MAX_PLAYERS} players`;
  if (players.some((p) => p.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return `${name} is already playing`;
  return null;
}

function nextColour(players: readonly NightPlayer[]): number {
  const used = new Set(players.map((p) => p.colour));
  for (let c = 0; ; c++) if (!used.has(c)) return c;
}

function nextId(players: readonly NightPlayer[]): string {
  const taken = new Set(players.map((p) => p.id));
  for (let n = players.length + 1; ; n++) if (!taken.has(`p${n}`)) return `p${n}`;
}

/** Adds a player at the end; returns the same list when the name can't be added. */
export function addPlayer(players: readonly NightPlayer[], raw: string): readonly NightPlayer[] {
  if (nameProblem(players, raw) !== null) return players;
  return [...players, { id: nextId(players), name: cleanName(raw), colour: nextColour(players) }];
}

export function removePlayer(players: readonly NightPlayer[], id: string): readonly NightPlayer[] {
  return players.filter((p) => p.id !== id);
}

/** Moves a player one seat up (-1) or down (+1); out of range does nothing. */
export function movePlayer(players: readonly NightPlayer[], id: string, by: -1 | 1): readonly NightPlayer[] {
  const i = players.findIndex((p) => p.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= players.length) return players;
  const out = players.slice();
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** Reads a saved group back, dropping anything malformed. */
export function parsePlayers(raw: unknown): readonly NightPlayer[] {
  if (!Array.isArray(raw)) return [];
  let out: readonly NightPlayer[] = [];
  for (const item of raw) {
    const name = typeof item === "object" && item !== null && typeof (item as { name?: unknown }).name === "string" ? (item as { name: string }).name : "";
    out = addPlayer(out, name);
  }
  return out;
}
