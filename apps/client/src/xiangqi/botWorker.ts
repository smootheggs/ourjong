import { acceptsDraw, botMove, coach, fromFen, seededRng, toIccs } from "@ourjong/xiangqi";
import type { BotAnswer, BotAsk } from "../ui/duel/DuelApp";
import { serveBot } from "../ui/duel/botClient";

/** The xiangqi bot, off the main thread. Moves travel as ICCS coordinates ("h2e2"). */
export function answer(ask: BotAsk): BotAnswer {
  const pos = fromFen(ask.fen);
  if (ask.kind === "move") {
    const m = botMove(pos, ask.level, seededRng(ask.seed));
    return { move: m ? toIccs(m) : null };
  }
  if (ask.kind === "coach") {
    const tip = coach(pos);
    return { move: tip ? toIccs(tip.move) : null, reason: tip?.reason };
  }
  return { accept: acceptsDraw(pos, ask.side) };
}

serveBot(answer);
