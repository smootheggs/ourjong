import { botClient } from "../ui/duel/botClient";
import type { BotReply, BotRequest } from "./botWorker";

type Ask = BotRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/** Asks the bot: in a worker when the browser allows, on the page otherwise (see ui/duel/botClient). */
export const askBot: (ask: Ask) => Promise<BotReply> = botClient<Ask, BotReply>(
  () => new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
  () => import("./botWorker").then(({ answer }) => ({ answer: (ask: Ask) => answer({ ...ask, id: 0 } as BotRequest) })),
);
