/**
 * The tiles of Rummy Tiles: two copies of 1 to 13 in four colours, and two jokers. 106 in all.
 */
export const COLOURS = ["red", "blue", "orange", "black"] as const;
export type Colour = (typeof COLOURS)[number];

export const MIN_VALUE = 1;
export const MAX_VALUE = 13;
/** What a joker costs the player left holding it when the game ends. */
export const JOKER_PENALTY = 30;

export interface NumberTile {
  readonly id: number;
  readonly kind: "number";
  readonly colour: Colour;
  readonly value: number;
}

export interface JokerTile {
  readonly id: number;
  readonly kind: "joker";
}

export type Tile = NumberTile | JokerTile;

export const isJoker = (tile: Tile): tile is JokerTile => tile.kind === "joker";

/** Every tile, in a fixed order with ids 0 to 105. Shuffle before dealing. */
export function buildTileSet(): Tile[] {
  const tiles: Tile[] = [];
  let id = 0;
  for (let copy = 0; copy < 2; copy++) {
    for (const colour of COLOURS) {
      for (let value = MIN_VALUE; value <= MAX_VALUE; value++) tiles.push({ id: id++, kind: "number", colour, value });
    }
  }
  tiles.push({ id: id++, kind: "joker" }, { id: id++, kind: "joker" });
  return tiles;
}

export const TILE_COUNT = 106;

/** How much a tile left on a rack costs at the end. */
export const penaltyOf = (tile: Tile): number => (isJoker(tile) ? JOKER_PENALTY : tile.value);

/** "red 7", "Joker": the words a screen reader hears. */
export const tileName = (tile: Tile): string => (isJoker(tile) ? "Joker" : `${tile.colour} ${tile.value}`);

/**
 * Rack orders. "runs" groups by colour then value (7 8 9), "groups" by value then colour (7 7 7).
 * Jokers go last either way.
 */
export function sortRack(rack: readonly Tile[], by: "runs" | "groups"): Tile[] {
  const colourRank = (t: NumberTile) => COLOURS.indexOf(t.colour);
  return rack.slice().sort((a, b) => {
    if (isJoker(a) || isJoker(b)) return Number(isJoker(a)) - Number(isJoker(b)) || a.id - b.id;
    const primary = by === "runs" ? colourRank(a) - colourRank(b) : a.value - b.value;
    const secondary = by === "runs" ? a.value - b.value : colourRank(a) - colourRank(b);
    return primary || secondary || a.id - b.id;
  });
}
