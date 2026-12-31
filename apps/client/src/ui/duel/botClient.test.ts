import { describe, expect, it } from "vitest";
import { botClient } from "./botClient";

type Ask = { n: number };
type Answer = { doubled?: number };

/** A worker that answers on the next turn, as `reply` says (or crashes). */
class FakeWorker extends EventTarget {
  terminated = 0;
  private readonly reply: (req: Ask & { id: number }) => unknown;
  constructor(reply: (req: Ask & { id: number }) => unknown) {
    super();
    this.reply = reply;
  }
  postMessage(req: Ask & { id: number }) {
    setTimeout(() => {
      const out = this.reply(req);
      if (out === "crash") this.dispatchEvent(new Event("error"));
      else this.dispatchEvent(new MessageEvent("message", { data: out }));
    }, 0);
  }
  terminate() {
    this.terminated++;
  }
}

const answer = (a: Ask): Answer => {
  if (a.n < 0) throw new Error("no negatives");
  return { doubled: a.n * 2 };
};
const load = () => Promise.resolve({ answer });

describe("botClient", () => {
  it("answers through the worker", async () => {
    const w = new FakeWorker((r) => ({ id: r.id, doubled: r.n * 2 }));
    const ask = botClient<Ask, Answer>(() => w as unknown as Worker, load);
    await expect(ask({ n: 4 })).resolves.toMatchObject({ doubled: 8 });
  });

  it("a question the bot fails on rejects, and the worker keeps answering the next ones", async () => {
    const w = new FakeWorker((r) => (r.n < 0 ? { id: r.id, error: "no negatives" } : { id: r.id, doubled: r.n * 2 }));
    const ask = botClient<Ask, Answer>(() => w as unknown as Worker, load);
    await expect(ask({ n: -1 })).rejects.toThrow(/negatives/);
    await expect(ask({ n: 3 })).resolves.toMatchObject({ doubled: 6 });
    expect(w.terminated).toBe(0);
  });

  it("a crashed worker is terminated and its questions are answered on the page", async () => {
    const w = new FakeWorker(() => "crash");
    const ask = botClient<Ask, Answer>(() => w as unknown as Worker, load);
    await expect(ask({ n: 5 })).resolves.toMatchObject({ doubled: 10 });
    expect(w.terminated).toBe(1);
    // Later questions don't go back to the dead worker.
    await expect(ask({ n: 1 })).resolves.toMatchObject({ doubled: 2 });
  });

  it("on the page, a bot that throws rejects instead of leaving the question hanging", async () => {
    const ask = botClient<Ask, Answer>(() => {
      throw new Error("no workers here");
    }, load);
    await expect(ask({ n: -2 })).rejects.toThrow(/negatives/);
    await expect(ask({ n: 2 })).resolves.toMatchObject({ doubled: 4 });
  });
});
