import { othello as ot, seededRng } from "@ourjong/boardgames";
import type { BotAnswer, BotAsk } from "../ui/duel/DuelApp";
import { serveBot } from "../ui/duel/botClient";

/** The Othello bot, off the main thread. Moves travel as square names ("d3", or "pass"). */
export function answer(ask: BotAsk): BotAnswer {
  const pos = ot.fromText(ask.fen);
  if (ask.kind === "move") return { move: ot.squareName(ot.botMove(pos, ask.level, seededRng(ask.seed))) };
  if (ask.kind === "coach") {
    const best = ot.rankMoves(pos, 6, 800)[0]!.move;
    return { move: ot.squareName(best), reason: ot.explainOthello(pos, best) };
  }
  // A draw offer: accepted only by a bot that is behind.
  const side = ask.side;
  return { accept: ot.evaluate(pos, side) < -40 };
}

serveBot(answer);
