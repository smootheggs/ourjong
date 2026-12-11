import { botDoubles, botPlay, botTakes, coach, seededRng } from "@ourjong/backgammon";
import type { BackgammonLevel, Position, Step } from "@ourjong/backgammon";
import { serveBot } from "../ui/duel/botClient";

/** The backgammon bot, off the main thread. */
export type BgAsk =
  | { kind: "play"; pos: Position; dice: [number, number]; level: BackgammonLevel; seed: string }
  | { kind: "double"; pos: Position; level: BackgammonLevel }
  | { kind: "take"; pos: Position; level: BackgammonLevel }
  | { kind: "coach"; pos: Position; dice: [number, number] };
export type BgAnswer = { steps?: Step[]; yes?: boolean; reason?: string };

export function answer(ask: BgAsk): BgAnswer {
  if (ask.kind === "play") return { steps: [...(botPlay(ask.pos, ask.dice, ask.level, seededRng(ask.seed))?.steps ?? [])] };
  if (ask.kind === "double") return { yes: botDoubles(ask.pos, ask.level) };
  if (ask.kind === "take") return { yes: botTakes(ask.pos, ask.level) };
  const tip = coach(ask.pos, ask.dice);
  return { steps: tip ? [...tip.play.steps] : [], reason: tip?.reason };
}

serveBot<BgAsk, BgAnswer>(answer);
