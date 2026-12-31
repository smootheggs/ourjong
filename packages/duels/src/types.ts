/**
 * One two-player board game over a network. The room host keeps the list of actions (moves, as
 * text) and checks each one by running it here; every player replays the same list with the same
 * code, so all devices always show the same game. Nothing is hidden in these games, so the whole
 * list goes to both players.
 */
export type Side = "w" | "b";
export const otherSide = (s: Side): Side => (s === "w" ? "b" : "w");

export type DuelKind = "chess" | "go" | "xiangqi" | "shogi" | "othello" | "checkers" | "backgammon";
export const DUEL_KINDS: readonly DuelKind[] = ["chess", "go", "xiangqi", "shogi", "othello", "checkers", "backgammon"];

export interface DuelEnding {
  readonly winner: Side | null;
  readonly reason: string;
}

/** The host's choices that change the game itself (only Go has any: the board size). */
export type DuelOptions = Readonly<Record<string, number>>;

export interface DuelAdapter<G = unknown> {
  readonly kind: DuelKind;
  /** The side that moves first ("w" in chess and xiangqi, "b" elsewhere). */
  readonly first: Side;
  readonly sideNames: Readonly<Record<Side, string>>;
  /** The game has no draw by agreement (go is counted, backgammon always has a winner). */
  readonly noDraws?: boolean;
  /** Cleans the host's options: anything unknown takes its default. */
  options(raw: unknown): DuelOptions;
  newGame(options: DuelOptions): G;
  /** Who must act now: one side, both (Go's counting), or null when the game is over. */
  toAct(game: G): Side | "both" | null;
  /** One action by `side`, or null when it isn't allowed (an illegal move, not their turn). */
  act(game: G, side: Side, action: string): G | null;
  ending(game: G): DuelEnding | null;
  resign(game: G, side: Side): G;
  agreeDraw(game: G): G;
  timeOut(game: G, side: Side): G;
  /**
   * A step the host takes by itself, with its own randomness (backgammon's dice), or null. Such
   * actions start with "~", which no player may send; they go in the move list like any other.
   */
  auto?(game: G, rng: () => number): DuelAction | null;
}

/** One entry in a room's list: who did it, and what (a move as text, or "!resign", "!draw", "!time"). */
export interface DuelAction {
  readonly side: Side;
  readonly action: string;
}

/**
 * Any action, the room's own included: "!resign" (side resigns), "!draw" (agreed), "!time" (side's
 * flag fell). Null when it doesn't apply.
 */
export function applyAction<G>(adapter: DuelAdapter<G>, game: G, side: Side, action: string): G | null {
  if (action.startsWith("!")) {
    if (adapter.ending(game)) return null;
    if (action === "!resign") return adapter.resign(game, side);
    if (action === "!draw") return adapter.agreeDraw(game);
    if (action === "!time") return adapter.timeOut(game, side);
    return null;
  }
  if (adapter.ending(game)) return null;
  return adapter.act(game, side, action);
}

/**
 * Replays a room's actions. `from` (an earlier replay of a prefix of the same list) saves
 * replaying from the start. Stops at the first action that doesn't apply.
 */
export function replay<G>(adapter: DuelAdapter<G>, options: DuelOptions, actions: readonly DuelAction[], from?: { game: G; count: number }): G {
  const resume = from !== undefined && from.count <= actions.length;
  let game = resume ? from.game : adapter.newGame(options);
  for (let i = resume ? from.count : 0; i < actions.length; i++) {
    const a = actions[i]!;
    const next = applyAction(adapter, game, a.side, a.action);
    if (next === null) break;
    game = next;
  }
  return game;
}
