import { serveBot } from "../ui/duel/botClient";
import { botMove, coach, estimateDead, seededRng } from "@ourjong/go";
import type { GoLevel, GoPosition } from "@ourjong/go";
import type { WirePosition } from "./wire";

/** The Go bot, off the main thread so the board stays smooth while it thinks. */

export type BotRequest =
  | { readonly id: number; readonly kind: "move"; readonly pos: WirePosition; readonly level: GoLevel; readonly seed: string; readonly komi: number; readonly moveNumber: number; readonly banned?: readonly number[] }
  | { readonly id: number; readonly kind: "coach"; readonly pos: WirePosition; readonly seed: string; readonly komi: number; readonly banned?: readonly number[] }
  | { readonly id: number; readonly kind: "dead"; readonly pos: WirePosition; readonly seed: string };

export type BotReply = {
  readonly id: number;
  /** move: "move" with a point, "pass" or "resign". */
  readonly decision?: "move" | "pass" | "resign";
  readonly point?: number;
  readonly winRate?: number;
  readonly reason?: string;
  readonly dead?: readonly number[];
};

const fromWire = (w: WirePosition): GoPosition => ({ ...w, board: Uint8Array.from(w.board) });
/** Superko's banned points, as points on this board (anything else is dropped). */
const cleanPoints = (points: unknown, pos: GoPosition): number[] =>
  Array.isArray(points) ? points.filter((p): p is number => Number.isInteger(p) && p >= 0 && p < pos.board.length) : [];

export function answer(req: BotRequest): BotReply {
  const pos = fromWire(req.pos);
  const rng = seededRng(req.seed);
  if (req.kind === "move") {
    const d = botMove(pos, req.level, rng, { komi: req.komi, moveNumber: req.moveNumber, banned: cleanPoints(req.banned, pos) });
    return { id: req.id, decision: d.kind, winRate: d.winRate, ...(d.kind === "move" ? { point: d.point } : {}) };
  }
  if (req.kind === "coach") {
    const tip = coach(pos, rng, 1200, req.komi, cleanPoints(req.banned, pos));
    return tip ? { id: req.id, point: tip.point, reason: tip.reason } : { id: req.id };
  }
  return { id: req.id, dead: [...estimateDead(pos, rng)] };
}

serveBot<BotRequest, BotReply>(answer);
