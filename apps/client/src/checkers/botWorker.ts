import { checkers as ck, seededRng } from "@ourjong/boardgames";
import type { BotAnswer, BotAsk } from "../ui/duel/DuelApp";
import { serveBot } from "../ui/duel/botClient";

/** The checkers bot, off the main thread. Moves travel as scoresheet text ("11-15", "22x15x8"). */
export function answer(ask: BotAsk): BotAnswer {
  const pos = ck.fromText(ask.fen);
  if (ask.kind === "move") {
    const m = ck.botMove(pos, ask.level, seededRng(ask.seed));
    return { move: m ? ck.moveText(m) : null };
  }
  if (ask.kind === "coach") {
    const best = ck.rankMoves(pos, 12, 800)[0]?.move;
    return { move: best ? ck.moveText(best) : null, reason: best ? ck.explainCheckers(pos, best) : undefined };
  }
  return { accept: ck.evaluate(pos, ask.side) < -60 };
}

serveBot(answer);
