import type { Tile, Wall } from "./types.ts";

/** Flowers and seasons: set aside when drawn and replaced from the back of the wall. */
export const isBonusTile = (tile: Tile): boolean => tile.face.kind === "flower" || tile.face.kind === "season";

/**
 * Replacement draw (after a kong, or for a flower): the last tile of the dead wall (the back
 * of the wall), and `deadDrawCount` goes up.
 *
 * Dead wall balancing: the dead wall is always the final `deadWallSize` tiles of the wall,
 * so after a draw the last tile of the live wall joins its front, keeping it at exactly
 * `deadWallSize` tiles (replacements keep coming from the back). When the live wall is
 * already empty there is nothing to move and the dead wall simply shrinks.
 */
export function takeDeadWallTile(wall: Wall): { tile: Tile; wall: Wall } {
  const tile = wall.deadWall[wall.deadWall.length - 1];
  if (tile === undefined) {
    throw new Error("Cannot draw a replacement tile: the dead wall is empty");
  }

  const remainingDead = wall.deadWall.slice(0, -1);
  const lastLive = wall.liveTiles[wall.liveTiles.length - 1];
  const balanced = lastLive !== undefined;

  return {
    tile,
    wall: {
      ...wall,
      liveTiles: balanced ? wall.liveTiles.slice(0, -1) : wall.liveTiles,
      deadWall: balanced ? [lastLive, ...remainingDead] : remainingDead,
      deadDrawCount: wall.deadDrawCount + 1,
    },
  };
}

/**
 * Turns a drawn tile into a playable one: while it is a flower or season, it is set aside and a
 * replacement comes from the back of the wall (補花). Returns the playable tile (null if the wall
 * ran out while replacing), the wall after, and the bonus tiles set aside, in order.
 */
export function replaceBonus(tile: Tile, wall: Wall): { tile: Tile | null; wall: Wall; bonus: Tile[] } {
  const bonus: Tile[] = [];
  let current: Tile = tile;
  let w = wall;
  while (isBonusTile(current)) {
    bonus.push(current);
    if (w.deadWall.length === 0) return { tile: null, wall: w, bonus };
    const next = takeDeadWallTile(w);
    current = next.tile;
    w = next.wall;
  }
  return { tile: current, wall: w, bonus };
}
