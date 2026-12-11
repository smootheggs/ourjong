import type { BotAnswer, BotAsk } from "./DuelApp";

/**
 * Asking a game's bot: in a worker when the browser allows (so the board stays smooth while it
 * thinks), on the page otherwise or if the worker fails. Each game passes its own worker (Vite
 * needs the `new Worker(new URL(…))` written out in the game's file) and its answer function.
 */
export function botClient<A extends object = BotAsk, R extends object = BotAnswer>(spawn: () => Worker, load: () => Promise<{ answer: (ask: A) => R }>): (ask: A) => Promise<R> {
  type Request = A & { id: number };
  type Reply = R & { id: number };
  let worker: Worker | null | undefined;
  let nextId = 1;
  const waiting = new Map<number, { ask: A; resolve: (r: R) => void }>();
  const inline = (ask: A): Promise<R> => load().then(({ answer }) => new Promise((resolve) => setTimeout(() => resolve(answer(ask)), 30)));
  const getWorker = (): Worker | null => {
    if (worker !== undefined) return worker;
    try {
      worker = spawn();
      worker.addEventListener("message", (e: MessageEvent<Reply>) => {
        waiting.get(e.data.id)?.resolve(e.data);
        waiting.delete(e.data.id);
      });
      worker.addEventListener("error", () => {
        worker = null;
        for (const w of waiting.values()) void inline(w.ask).then(w.resolve);
        waiting.clear();
      });
    } catch {
      worker = null;
    }
    return worker;
  };
  return (ask) => {
    const w = getWorker();
    if (!w) return inline(ask);
    const id = nextId++;
    return new Promise((resolve) => {
      waiting.set(id, { ask, resolve });
      w.postMessage({ ...ask, id } as Request);
    });
  };
}

/** Wires a worker's `message` events to `answer` (call from the worker file). */
export function serveBot<A extends object = BotAsk, R extends object = BotAnswer>(answer: (ask: A) => R): void {
  type Request = A & { id: number };
  const scope = globalThis as unknown as { addEventListener?: (t: string, f: (e: MessageEvent<Request>) => void) => void; postMessage: (d: R & { id: number }) => void; document?: unknown };
  if (scope.document === undefined && scope.addEventListener) {
    scope.addEventListener("message", (e) => scope.postMessage({ ...answer(e.data), id: e.data.id }));
  }
}
