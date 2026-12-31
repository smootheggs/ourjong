import { describe, expect, it } from "vitest";
import { RoomManager } from "./room.ts";
import { WireGateway } from "./gateway.ts";
import { decodeFrame, encodeFrame } from "./frames.ts";

class FakeSocket {
  readonly sent: string[] = [];
  closedWith: number | null = null;
  send(text: string) {
    this.sent.push(text);
  }
  close(code?: number) {
    this.closedWith = code ?? 1000;
  }
  events(name: string) {
    return this.sent.map((t) => decodeFrame(t)).filter((f) => f?.e === name);
  }
}

const gateway = (options = {}) => new WireGateway(new RoomManager({ botDelayMs: 0 }), { idleBeforeJoinMs: 0, ...options });

describe("frames", () => {
  it("round-trips an event and its data", () => {
    expect(decodeFrame(encodeFrame("join_room", { code: "ABCD" }))).toEqual({ e: "join_room", d: { code: "ABCD" } });
    expect(decodeFrame(encodeFrame("ping"))).toEqual({ e: "ping" });
  });
  it("ignores anything that isn't a frame", () => {
    for (const bad of ["", "{", "[]", "null", '{"e":1}', 42, null, "x".repeat(300_000)]) expect(decodeFrame(bad)).toBeNull();
  });
});

describe("WireGateway", () => {
  it("answers a ping with a pong", () => {
    const g = gateway();
    const s = new FakeSocket();
    const id = g.open(s, "1.1.1.1")!;
    g.message(id, encodeFrame("ping"));
    expect(s.events("pong")).toHaveLength(1);
  });

  it("seats a player and starts a game with bots, sending frames", () => {
    const g = gateway();
    const s = new FakeSocket();
    const id = g.open(s, "1.1.1.1")!;
    g.message(id, encodeFrame("join_room", { code: "ABCD", name: "Jorge" }));
    const joined = s.events("room_joined")[0]!.d as { code: string; seat: number; token: string };
    expect(joined.code).toBe("ABCD");
    expect(joined.seat).toBe(0);
    expect(typeof joined.token).toBe("string");
    g.message(id, encodeFrame("start_now", { level: 1 }));
    expect(s.events("game_state").length).toBeGreaterThan(0);
    // The wire never carries the wall's real tiles.
    const view = s.events("game_state").at(-1)!.d as { wall: { liveTiles: unknown[] } };
    expect(view.wall.liveTiles.every((t) => t === "hidden")).toBe(true);
  });

  it("caps connections per address and in all", () => {
    const g = gateway({ maxPerAddress: 2, maxConnections: 3 });
    expect(g.open(new FakeSocket(), "a")).not.toBeNull();
    expect(g.open(new FakeSocket(), "a")).not.toBeNull();
    expect(g.open(new FakeSocket(), "a")).toBeNull();
    const id = g.open(new FakeSocket(), "b")!;
    expect(g.open(new FakeSocket(), "c")).toBeNull();
    g.closed(id);
    g.closed(id); // twice is harmless
    expect(g.size).toBe(2);
    expect(g.open(new FakeSocket(), "c")).not.toBeNull();
  });

  it("frees a lobby seat when the socket closes, and ignores junk", () => {
    const g = gateway();
    const a = new FakeSocket();
    const b = new FakeSocket();
    const ia = g.open(a, "a")!;
    const ib = g.open(b, "b")!;
    g.message(ia, encodeFrame("join_room", { code: "WXYZ", name: "A" }));
    g.message(ib, encodeFrame("join_room", { code: "WXYZ", name: "B" }));
    g.message(ib, "not json");
    g.message("w999", encodeFrame("ping"));
    g.closed(ia);
    const last = b.events("room_update").at(-1)!.d as { seats: { name: string }[] };
    expect(last.seats.map((seat) => seat.name)).toEqual(["B"]);
  });

  it("closes a socket that floods", () => {
    const g = gateway();
    const s = new FakeSocket();
    const id = g.open(s, "a")!;
    for (let i = 0; i < 500 && s.closedWith === null; i++) g.message(id, encodeFrame("chat_emoji", { emoji: "👍" }));
    expect(s.closedWith).toBe(1008);
    expect(g.size).toBe(0);
  });
});

describe("WireGateway limits", () => {
  const clocked = (options = {}) => {
    let t = 1_000_000;
    const g = new WireGateway(new RoomManager({ botDelayMs: 0, now: () => t }), { idleBeforeJoinMs: 0, now: () => t, ...options });
    return { g, advance: (ms: number) => (t += ms) };
  };

  it("counts pings against the same per-connection limit as every other frame", () => {
    const { g } = clocked();
    const s = new FakeSocket();
    const id = g.open(s, "1.1.1.1")!;
    for (let i = 0; i < 50; i++) g.message(id, encodeFrame("ping"));
    expect(s.events("pong").length).toBeLessThanOrEqual(5);
    expect(s.closedWith).not.toBeNull();
  });

  it("has one limit per connection, not one per kind of table", () => {
    const { g } = clocked();
    const s = new FakeSocket();
    const id = g.open(s, "1.1.1.1")!;
    for (let i = 0; i < 4; i++) {
      g.message(id, encodeFrame("ping"));
      g.message(id, encodeFrame("seat_leave", {}));
      g.message(id, encodeFrame("duel_leave", {}));
      g.message(id, encodeFrame("leave_room", {}));
    }
    // 16 frames in the same instant: only the burst got through to an answer.
    expect(s.events("pong").length).toBeLessThanOrEqual(2);
  });

  it("counts connections with no known address like any other address", () => {
    const { g } = clocked({ maxPerAddress: 2 });
    expect(g.open(new FakeSocket(), "")).not.toBeNull();
    expect(g.open(new FakeSocket(), "")).not.toBeNull();
    expect(g.open(new FakeSocket(), "")).toBeNull();
  });

  it("closes a connection that has sent nothing for a minute; one that pings stays", () => {
    const { g, advance } = clocked();
    const quiet = new FakeSocket();
    const chatty = new FakeSocket();
    g.open(quiet, "1.1.1.1");
    const c = g.open(chatty, "2.2.2.2")!;
    for (let i = 0; i < 5; i++) {
      advance(15_000);
      g.message(c, encodeFrame("ping"));
      g.tick();
    }
    expect(quiet.closedWith).not.toBeNull();
    expect(chatty.closedWith).toBeNull();
    expect(g.size).toBe(1);
  });
});
