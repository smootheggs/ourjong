import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { RoomManager, decodeFrame, encodeFrame } from "@ourjong/rooms";
import type { WireGateway } from "@ourjong/rooms";
import { attachRoomSockets } from "./socket.ts";

// The real endpoint, over a real socket: what the client's webSocketLink talks to.
const http = createServer();
let gateway: WireGateway;
let base = "";

beforeAll(async () => {
  gateway = attachRoomSockets(http, new RoomManager({ botDelayMs: 0 }), { allowedOrigins: ["https://ok.example"] });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  base = `ws://127.0.0.1:${(http.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => http.close(() => resolve())));

function open(path: string, origin?: string): Promise<{ ws: WebSocket; next: (event: string) => Promise<unknown> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base + path, origin ? { origin } : {});
    const inbox: { e: string; d?: unknown }[] = [];
    const waiting: { event: string; done: (d: unknown) => void }[] = [];
    ws.on("message", (data) => {
      const f = decodeFrame(data.toString());
      if (!f) return;
      const i = waiting.findIndex((w) => w.event === f.e);
      if (i >= 0) waiting.splice(i, 1)[0]!.done(f.d);
      else inbox.push(f);
    });
    const next = (event: string) =>
      new Promise<unknown>((done) => {
        const i = inbox.findIndex((f) => f.e === event);
        if (i >= 0) done(inbox.splice(i, 1)[0]!.d);
        else waiting.push({ event, done });
      });
    ws.on("open", () => resolve({ ws, next }));
    ws.on("error", reject);
  });
}

describe("/room", () => {
  it("plays a room: pong, join, start with bots, a dealt hand", async () => {
    const { ws, next } = await open("/room", "https://ok.example");
    ws.send(encodeFrame("ping"));
    await next("pong");
    ws.send(encodeFrame("join_room", { code: "QRST", name: "Jorge" }));
    expect(await next("room_joined")).toMatchObject({ code: "QRST", seat: 0 });
    ws.send(encodeFrame("start_now", { level: 1 }));
    const state = (await next("game_state")) as { players: unknown[] };
    expect(state.players).toHaveLength(4);
    ws.close();
  });

  it("refuses other paths and pages that aren't allowed", async () => {
    await expect(open("/elsewhere")).rejects.toThrow();
    await expect(open("/room", "https://evil.example")).rejects.toThrow();
  });

  it("forgets a socket once it closes", async () => {
    const { ws } = await open("/room");
    const before = gateway.size;
    ws.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(gateway.size).toBe(before - 1);
  });
});
