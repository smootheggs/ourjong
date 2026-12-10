import type { BotReply, BotRequest } from "./botWorker";

type Ask = BotRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, { req: BotRequest; resolve: (r: BotReply) => void }>();

/** Answers on the page itself, a moment later so the board can redraw first. */
function inline(req: BotRequest): Promise<BotReply> {
  return import("./botWorker").then(({ answer }) => new Promise((resolve) => setTimeout(() => resolve(answer(req)), 30)));
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", (e: MessageEvent<BotReply>) => {
      waiting.get(e.data.id)?.resolve(e.data);
      waiting.delete(e.data.id);
    });
    worker.addEventListener("error", () => {
      // The worker couldn't start or crashed: think on the page instead, for anything asked.
      worker = null;
      for (const w of waiting.values()) void inline(w.req).then(w.resolve);
      waiting.clear();
    });
  } catch {
    worker = null;
  }
  return worker;
}

/** Asks the bot (in a worker when the browser allows, on the page otherwise). */
export function askBot(ask: Ask): Promise<BotReply> {
  const id = nextId++;
  const req = { ...ask, id } as BotRequest;
  const w = getWorker();
  if (w) {
    return new Promise((resolve) => {
      waiting.set(id, { req, resolve });
      w.postMessage(req);
    });
  }
  return inline(req);
}
