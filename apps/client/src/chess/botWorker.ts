import { acceptsDraw, botMove, coach, fromFen, seededRng, toUci } from "@ourjong/chess";
import type { ChessLevel } from "@ourjong/chess";

/** The chess bot, off the main thread so the board stays smooth while it thinks. */
export type BotRequest =
  | { readonly id: number; readonly kind: "move"; readonly fen: string; readonly level: ChessLevel; readonly seed: string }
  | { readonly id: number; readonly kind: "coach"; readonly fen: string }
  | { readonly id: number; readonly kind: "draw"; readonly fen: string; readonly side: "w" | "b" };

export type BotReply = { readonly id: number; readonly uci?: string | null; readonly reason?: string; readonly accept?: boolean };

export function answer(req: BotRequest): BotReply {
  const pos = fromFen(req.fen);
  if (req.kind === "move") {
    const m = botMove(pos, req.level, seededRng(req.seed));
    return { id: req.id, uci: m ? toUci(m) : null };
  }
  if (req.kind === "coach") {
    const tip = coach(pos);
    return { id: req.id, uci: tip ? toUci(tip.move) : null, reason: tip?.reason };
  }
  return { id: req.id, accept: acceptsDraw(pos, req.side) };
}

const scope = globalThis as unknown as { addEventListener?: (t: string, f: (e: MessageEvent<BotRequest>) => void) => void; postMessage: (d: BotReply) => void; document?: unknown };
if (scope.document === undefined && scope.addEventListener) {
  scope.addEventListener("message", (e) => scope.postMessage(answer(e.data)));
}
