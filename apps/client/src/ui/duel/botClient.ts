import type { BotAnswer, BotAsk } from "./DuelApp";

/**
 * Asking a game's bot: in a worker when the browser allows (so the board stays smooth while it
 * thinks), on the page otherwise or if the worker fails. Each game passes its own worker (Vite
 * needs the `new Worker(new URL(…))` written out in the game's file) and its answer function.
 *
 * Every question settles: with the answer, or (when the bot itself throws) with an error for
 * that question alone. A bot that throws in the worker says so for that question and the
 * worker carries on; a worker that crashes or can't start is terminated, and its questions and
 * every later one are answered on the page.
 */
export function botClient<A extends object = BotAsk, R extends object = BotAnswer>(spawn: () => Worker, load: () => Promise<{ answer: (ask: A) => R }>): (ask: A) => Promise<R> {
  type Request = A & { id: number };
  type Reply = (R & { id: number; error?: undefined }) | { id: number; error: string };
  type Waiting = { ask: A; resolve: (r: R) => void; reject: (e: Error) => void };
  let worker: Worker | null | undefined;
  let nextId = 1;
  const waiting = new Map<number, Waiting>();
  const inline = (ask: A): Promise<R> =>
    load().then(
      ({ answer }) =>
        new Promise<R>((resolve, reject) =>
          setTimeout(() => {
            try {
              resolve(answer(ask));
            } catch (error) {
              reject(error instanceof Error ? error : new Error(String(error)));
            }
          }, 30),
        ),
    );
  const onPage = (w: Waiting) => void inline(w.ask).then(w.resolve, w.reject);
  const getWorker = (): Worker | null => {
    if (worker !== undefined) return worker;
    try {
      const w = spawn();
      const failed = () => {
        if (worker !== w) return;
        worker = null;
        w.terminate();
        const left = [...waiting.values()];
        waiting.clear();
        left.forEach(onPage);
      };
      w.addEventListener("message", (e: MessageEvent<Reply>) => {
        const asked = waiting.get(e.data?.id);
        if (!asked) return;
        waiting.delete(e.data.id);
        if (typeof e.data.error === "string") asked.reject(new Error(e.data.error));
        else asked.resolve(e.data as R);
      });
      w.addEventListener("error", failed);
      w.addEventListener("messageerror", failed);
      worker = w;
    } catch {
      worker = null;
    }
    return worker;
  };
  return (ask) => {
    const w = getWorker();
    if (!w) return inline(ask);
    const id = nextId++;
    return new Promise<R>((resolve, reject) => {
      waiting.set(id, { ask, resolve, reject });
      w.postMessage({ ...ask, id } as Request);
    });
  };
}

/** Wires a worker's `message` events to `answer` (call from the worker file). */
export function serveBot<A extends object = BotAsk, R extends object = BotAnswer>(answer: (ask: A) => R): void {
  type Request = A & { id: number };
  const scope = globalThis as unknown as { addEventListener?: (t: string, f: (e: MessageEvent<Request>) => void) => void; postMessage: (d: (R & { id: number }) | { id: number; error: string }) => void; document?: unknown };
  if (scope.document === undefined && scope.addEventListener) {
    scope.addEventListener("message", (e) => {
      const id = e.data?.id;
      try {
        scope.postMessage({ ...answer(e.data), id });
      } catch (error) {
        // This question fails; the worker stays up for the next one.
        scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
      }
    });
  }
}
