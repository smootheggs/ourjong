import { acceptsDraw, botMove, coach, fromSfen, seededRng, toUsi } from "@ourjong/shogi";
import type { BotAnswer, BotAsk } from "../ui/duel/DuelApp";
import { serveBot } from "../ui/duel/botClient";

/** The shogi bot, off the main thread. Moves travel as USI ("7g7f", "P*5e", "8h2b+"). */
export function answer(ask: BotAsk): BotAnswer {
  const pos = fromSfen(ask.fen);
  if (ask.kind === "move") {
    const m = botMove(pos, ask.level, seededRng(ask.seed));
    return { move: m ? toUsi(m) : null };
  }
  if (ask.kind === "coach") {
    const tip = coach(pos);
    return { move: tip ? toUsi(tip.move) : null, reason: tip?.reason };
  }
  return { accept: acceptsDraw(pos, ask.side) };
}

serveBot(answer);
