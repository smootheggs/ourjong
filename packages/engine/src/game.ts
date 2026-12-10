import { replaceBonus } from "./drawing.ts";
import { isRiichi, newRiichiState } from "./riichi-game.ts";
import type {
  DragonName,
  GameState,
  Player,
  RuleSetConfig,
  SeatIndex,
  SuitName,
  SuitRank,
  Tile,
  TileFace,
  Wall,
  WindName,
} from "./types.ts";

/**
 * Game setup for Hong Kong Old Style: builds the tile set, shuffles the wall with a seeded
 * generator (the same seed always gives the same deal) and deals the opening hands.
 *
 * The result is the state BEFORE play starts: phase "setup", East to act. The first
 * "hand-start" system action then draws the dealer's 14th tile.
 */

/** Hong Kong Old Style: 136 tiles (no flowers), 4 players, 16-tile dead wall, 3 fan to win. */
export const HKOS_RULES: RuleSetConfig = {
  id: "hk-old-style",
  playerCount: 4,
  tileSet: {
    suits: ["bamboo", "characters", "dots"],
    includeWinds: true,
    includeDragons: true,
    includeFlowers: false,
    includeSeasons: false,
    copiesPerFace: 4,
  },
  handSize: 13,
  deadWallSize: 16,
  allowedChows: true,
  chowFrom: "left-only",
  multipleWinsOnDiscard: "head-bump",
  minimumScore: 3,
  scoringSystem: "hk-fan",
  options: {},
};

/**
 * Taiwanese 16-tile (台灣麻將): 144 tiles with four flowers and four seasons, 16-tile hands of five
 * sets and a pair, chows from the left only, no minimum to win, and payments of a base plus so
 * much per tai (see scoring-tw.ts). `options.base` and `options.perTai` are the house's numbers.
 */
export const TW_RULES: RuleSetConfig = {
  id: "taiwanese",
  playerCount: 4,
  tileSet: {
    suits: ["bamboo", "characters", "dots"],
    includeWinds: true,
    includeDragons: true,
    includeFlowers: true,
    includeSeasons: true,
    copiesPerFace: 4,
  },
  handSize: 16,
  deadWallSize: 16,
  allowedChows: true,
  chowFrom: "left-only",
  multipleWinsOnDiscard: "head-bump",
  minimumScore: 0,
  scoringSystem: "tw-tai",
  options: { base: 50, perTai: 20 },
};

/**
 * Japanese Riichi (立直麻雀): 136 tiles with one red five in each suit, a 14-tile dead wall with
 * the dora indicators, chows from the left only, at least one yaku to win, han and fu, 25,000
 * points each, East and South rounds (see riichi.ts and riichi-game.ts).
 */
export const RIICHI_RULES: RuleSetConfig = {
  id: "riichi",
  playerCount: 4,
  tileSet: {
    suits: ["bamboo", "characters", "dots"],
    includeWinds: true,
    includeDragons: true,
    includeFlowers: false,
    includeSeasons: false,
    copiesPerFace: 4,
  },
  handSize: 13,
  deadWallSize: 14,
  allowedChows: true,
  chowFrom: "left-only",
  multipleWinsOnDiscard: "head-bump",
  minimumScore: 1,
  scoringSystem: "riichi",
  options: { redFives: true },
};

/** The rule sets the app offers, by id. */
export const RULE_SETS = { "hk-old-style": HKOS_RULES, taiwanese: TW_RULES, riichi: RIICHI_RULES } as const;

const SEAT_WINDS: readonly WindName[] = ["east", "south", "west", "north"];
const FLOWER_NUMBERS = [1, 2, 3, 4] as const;
const DRAGONS: readonly DragonName[] = ["red", "green", "white"];
const RANKS: readonly SuitRank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/* ---------- Seeded randomness ---------- */

/** Turns any string into a 32-bit seed (xmur3). */
export function hashSeed(text: string): number {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Small, fast, deterministic generator returning numbers in [0, 1) (mulberry32). */
export function seededRandom(seed: string): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- The wall ---------- */

/** Every tile of the set, in a fixed order, with stable ids 0..135. */
function buildTileSet(rules: RuleSetConfig): Tile[] {
  const { tileSet } = rules;
  const faces: TileFace[] = [];

  for (const suit of tileSet.suits as readonly SuitName[]) {
    for (const rank of RANKS) faces.push({ kind: "suit", suit, rank });
  }
  if (tileSet.includeWinds) {
    for (const wind of SEAT_WINDS) faces.push({ kind: "wind", wind });
  }
  if (tileSet.includeDragons) {
    for (const dragon of DRAGONS) faces.push({ kind: "dragon", dragon });
  }

  const tiles: Tile[] = [];
  const redFives = rules.options.redFives === true;
  for (const face of faces) {
    for (let copy = 0; copy < tileSet.copiesPerFace; copy++) {
      // Riichi's red fives (赤ドラ): the first copy of each suit's 5.
      const red = redFives && copy === 0 && face.kind === "suit" && face.rank === 5;
      tiles.push({ id: tiles.length, face, copy, ...(red ? { attributes: { red: true } } : {}) });
    }
  }
  // Flowers and seasons: one of each, after the playing tiles (so HK ids stay 0..135).
  if (tileSet.includeFlowers) for (const number of FLOWER_NUMBERS) tiles.push({ id: tiles.length, face: { kind: "flower", number }, copy: 0 });
  if (tileSet.includeSeasons) for (const number of FLOWER_NUMBERS) tiles.push({ id: tiles.length, face: { kind: "season", number }, copy: 0 });
  return tiles;
}

/** Fisher-Yates shuffle with the given generator; returns a new array. */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/* ---------- Dealing the next hand ---------- */

/**
 * The next hand of a match: a fresh shuffled wall and deal for the same four players, with the
 * dealership and scores as `round` says. Names, bot levels and the rules (clocks included) carry
 * over; seat winds are re-cut so the dealer wears East and the seats after them South, West and
 * North. The result is the state BEFORE play starts (phase "setup", the dealer to act).
 */
export function dealNextHand(
  previous: GameState,
  round: GameState["round"],
  seed: string,
): GameState {
  const ids = previous.players.map((p) => p.id) as [string, string, string, string];
  const fresh = initializeGame(previous.rules, previous.id, ids, seed, undefined, round.dealerSeat);

  return {
    ...fresh,
    rules: previous.rules,
    round,
    currentTurn: round.dealerSeat,
    players: fresh.players.map((p, seat) => {
      const old = previous.players[seat] as Player;
      const { difficulty: _dealt, ...rest } = p;
      return {
        ...rest,
        ...(old.name !== undefined ? { name: old.name } : {}),
        ...(old.difficulty !== undefined ? { difficulty: old.difficulty } : {}),
        score: round.scores[seat] ?? 0,
        seatWind: SEAT_WINDS[(seat - round.dealerSeat + 4) % 4] as WindName,
        isDealer: seat === round.dealerSeat,
      };
    }),
  };
}

/* ---------- Public API ---------- */

/**
 * A pristine game: shuffled wall, 13-tile hands dealt to all four seats, a 16-tile dead wall,
 * East as dealer and prevailing wind, and no history. Seat 0 is the dealer and the human
 * player; seats 1-3 are bots.
 *
 * - `id`: the game's identifier.
 * - `playerIds`: one id per seat, in seat order (East, South, West, North).
 * - `seed`: any string; the same seed always produces the same wall and deal.
 * - `names`: optional display names, in seat order. A seat is a player's identity for the whole
 *   match (only the seat *winds* rotate), and the name stays with the seat through every deal.
 */
export function initializeHKOSGame(
  id: string,
  playerIds: readonly [string, string, string, string],
  seed: string,
  names?: readonly [string, string, string, string],
): GameState {
  return initializeGame(HKOS_RULES, id, playerIds, seed, names);
}

/**
 * A pristine game under any rule set: the HK one above, or Taiwanese 16-tile. With flowers in
 * the set, every flower dealt is set aside and replaced from the back of the wall before play,
 * dealer first and round the table (補花), so the hands start as `rules.handSize` playable tiles.
 * `dealerSeat` only sets that order; dealNextHand re-cuts the winds afterwards.
 */
export function initializeGame(
  rules: RuleSetConfig,
  id: string,
  playerIds: readonly [string, string, string, string],
  seed: string,
  names?: readonly [string, string, string, string],
  dealerSeat: SeatIndex = 0,
): GameState {
  const wall = shuffled(buildTileSet(rules), seededRandom(seed));

  const deadWall = wall.slice(0, rules.deadWallSize);
  let next = rules.deadWallSize;

  const players: Player[] = playerIds.map((playerId, index) => {
    const seat = index as SeatIndex;
    const hand = wall.slice(next, next + rules.handSize);
    next += rules.handSize;
    return {
      id: playerId,
      seat,
      // Who is who. A seat never changes hands: only the seat wind rotates, so `seat` (0-3) is the
      // player's stable identity for the whole match, and the name rides along with it.
      ...(names?.[index] ? { name: names[index] } : {}),
      ...(seat === 0 ? {} : { difficulty: "medium" as const }),
      hand,
      drawnTile: null,
      discards: [],
      melds: [],
      bonusTiles: [],
      score: 0,
      seatWind: SEAT_WINDS[seat],
      isDealer: seat === 0,
      status: {},
    };
  });

  let tiles: Wall = {
    liveTiles: wall.slice(next),
    deadWall,
    deadWallSize: rules.deadWallSize,
    drawCount: 0,
    deadDrawCount: 0,
  };
  // 補花: flowers dealt into a hand are set aside and replaced, dealer first.
  for (let k = 0; k < players.length; k++) {
    const player = players[(dealerSeat + k) % players.length]!;
    const keep: Tile[] = [];
    for (const tile of player.hand) {
      const r = replaceBonus(tile, tiles);
      tiles = r.wall;
      player.bonusTiles.push(...r.bonus);
      if (r.tile !== null) keep.push(r.tile);
    }
    player.hand = keep;
  }

  return {
    id,
    rules,
    round: { prevailingWind: "east", dealerSeat: 0, handNumber: 1, dealerRepeats: 0, scores: [0, 0, 0, 0] },
    phase: { type: "setup" },
    currentTurn: 0,
    players,
    wall: tiles,
    lastDiscard: null,
    history: [],
    random: { seed },
    extensions: isRiichi(rules) ? { riichi: newRiichiState(deadWall) } : {},
  };
}
