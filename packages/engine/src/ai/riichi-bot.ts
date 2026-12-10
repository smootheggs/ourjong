import { canSelfDrawWin } from "../moves.ts";
import { doraOf, isRedFive, riichiFace, riichiWaits } from "../riichi.ts";
import { doraIndicatorsOf, riichiDiscards, riichiStateOf } from "../riichi-game.ts";
import type { ClaimOption, GameAction, GameState, Player, SeatIndex, Tile } from "../types.ts";
import { dangerOfFace, tableViewOf } from "./danger.ts";
import { evaluateDiscards, shantenAfterClaim } from "./evaluate.ts";
import { calcShanten } from "./shanten.ts";

/**
 * Bots for Japanese Riichi. Every level:
 *   - wins whenever the rules allow it (a yaku, no furiten);
 *   - plays a closed hand by tile efficiency and calls riichi as soon as it is ready, choosing the
 *     ready discard that leaves the most live winning tiles;
 *   - only calls a pung of a value tile (a dragon, its seat wind or the round wind), which
 *     always gives an open hand a yaku, and only calls more once it has one.
 * Intermediate and Expert also keep dora when a discard costs nothing. Against a riichi, Expert
 * folds a hand that is two or more steps from ready (Intermediate: three or more): it throws
 * tiles already safe against the riichi (現物), then the least dangerous ones.
 */
export type RiichiBotLevel = 1 | 2 | 3;

type Stamp = { seq: number; timestamp?: number };

const held = (p: Player): Tile[] => (p.drawnTile ? [...p.hand, p.drawnTile] : [...p.hand]);

const isValueFace = (state: GameState, seat: SeatIndex, face: number): boolean => {
  const p = state.players[seat] as Player;
  const winds = ["east", "south", "west", "north"];
  return face >= 31 || face === 27 + winds.indexOf(p.seatWind) || face === 27 + winds.indexOf(state.round.prevailingWind);
};

/** Has an open hand already got a yaku from a value pung? */
const hasValueMeld = (state: GameState, seat: SeatIndex): boolean =>
  (state.players[seat] as Player).melds.some((m) => m.type !== "chow" && isValueFace(state, seat, riichiFace(m.tiles[0]!)));

/** Unseen copies of a face from this seat's view. */
function unseen(state: GameState, seat: SeatIndex, face: number): number {
  let seen = 0;
  const count = (t: Tile) => {
    if (riichiFace(t) === face) seen++;
  };
  for (const p of state.players) {
    p.discards.forEach((d) => count(d.tile));
    p.melds.forEach((m) => m.tiles.forEach(count));
  }
  held(state.players[seat] as Player).forEach(count);
  doraIndicatorsOf(state).forEach(count);
  return Math.max(0, 4 - seen);
}

/** Danger of a face against the seats in riichi: 0 if it is in their river (or thrown since). */
function riichiDanger(state: GameState, seat: SeatIndex, face: number, view: ReturnType<typeof tableViewOf>): number {
  const r = riichiStateOf(state);
  let worst = 0;
  for (const o of state.players) {
    if (o.seat === seat || !r.riichi[o.seat]) continue;
    const declared = r.declaredAt[o.seat] ?? 0;
    const safe =
      o.discards.some((d) => riichiFace(d.tile) === face) ||
      state.players.some((p) => p.discards.some((d) => d.order > declared && riichiFace(d.tile) === face));
    if (!safe) worst = Math.max(worst, dangerOfFace(face, view));
  }
  return worst;
}

function stampOf(state: GameState, timestamp?: number): Stamp {
  return { seq: state.history.length, ...(timestamp !== undefined ? { timestamp } : {}) };
}

/** A discard (or riichi) for the seat on its turn. */
export function riichiBotTurn(state: GameState, seat: SeatIndex, level: RiichiBotLevel, timestamp?: number): GameAction {
  const base = stampOf(state, timestamp);
  const player = state.players[seat] as Player;
  const r = riichiStateOf(state);
  if (player.drawnTile !== null && canSelfDrawWin(state, seat)) {
    return { type: "win", ...base, seat, method: "self-draw", winningTile: player.drawnTile };
  }
  const discard = (tile: Tile): GameAction => ({ type: "discard", ...base, seat, tile, fromDraw: player.drawnTile?.id === tile.id });
  if (r.riichi[seat] && player.drawnTile !== null) return discard(player.drawnTile);

  const tiles = held(player);
  const ranked = evaluateDiscards(tiles, player.melds, 4);
  const best = ranked[0]!;

  // Fold against a riichi when far from ready.
  const someoneInRiichi = state.players.some((p) => p.seat !== seat && r.riichi[p.seat]);
  const foldAt = level === 3 ? 2 : level === 2 ? 3 : 99;
  if (someoneInRiichi && best.shantenAfter >= foldAt) {
    const view = tableViewOf(state, seat);
    const safest = [...tiles].sort((a, b) => riichiDanger(state, seat, riichiFace(a), view) - riichiDanger(state, seat, riichiFace(b), view))[0]!;
    return discard(safest);
  }

  // Ready: riichi on the discard that leaves the most live winning tiles.
  if (best.shantenAfter === 0) {
    const allowed = new Set(riichiDiscards(state, seat).map((t) => t.id));
    let pick: { tile: Tile; live: number } | null = null;
    for (const tile of tiles) {
      const rest = tiles.filter((t) => t.id !== tile.id);
      const waits = riichiWaits(rest, player.melds.length);
      if (waits.length === 0) continue;
      const live = waits.reduce((n, f) => n + unseen(state, seat, f), 0);
      const better = pick === null || live > pick.live || (live === pick.live && !allowed.has(pick.tile.id) && allowed.has(tile.id));
      if (better) pick = { tile, live };
    }
    if (pick !== null) {
      if (allowed.has(pick.tile.id) && pick.live > 0) {
        return { type: "declare", ...base, seat, declaration: "riichi", payload: { tileId: pick.tile.id } };
      }
      return discard(pick.tile);
    }
  }

  // Otherwise the most efficient discard; Intermediate and Expert keep dora when it costs nothing.
  if (level >= 2) {
    const dora = new Set(doraIndicatorsOf(state).map((t) => doraOf(riichiFace(t))));
    const isDora = (t: Tile) => dora.has(riichiFace(t)) || isRedFive(t);
    const top = ranked.filter((d) => d.shantenAfter === best.shantenAfter && d.ukeire >= best.ukeire - 2);
    const keep = top.find((d) => !isDora(d.tile));
    if (keep) return discard(keep.tile);
  }
  return discard(best.tile);
}

/** The bot's answer in a claim window: a win, a value-tile pung, or pass. */
export function riichiBotClaim(state: GameState, seat: SeatIndex, options: readonly ClaimOption[], level: RiichiBotLevel): ClaimOption | "pass" {
  const phase = state.phase;
  if (phase.type !== "claim-window") return "pass";
  const win = options.find((o) => o.kind === "win");
  if (win) return win;
  const r = riichiStateOf(state);
  if (r.riichi[seat] || phase.isRobbingKong) return "pass";
  const player = state.players[seat] as Player;
  const someoneInRiichi = state.players.some((p) => p.seat !== seat && r.riichi[p.seat]);
  const current = calcShanten(player.hand, player.melds.length, false, 4);
  if (level === 3 && someoneInRiichi && current >= 2) return "pass";

  const face = riichiFace(phase.tile);
  const valued = hasValueMeld(state, seat);
  let best: { option: ClaimOption; after: number } | null = null;
  for (const option of options) {
    if (option.kind === "kong") continue;
    const yakuSafe = valued || (option.kind === "pung" && isValueFace(state, seat, face));
    if (!yakuSafe) continue;
    const after = shantenAfterClaim(player.hand, player.melds, option, 4);
    if (after > current) continue;
    if (best === null || after < best.after) best = { option, after };
  }
  return best ? best.option : "pass";
}
