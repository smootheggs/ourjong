import { describe, expect, it } from "vitest";
import { ALL_DUELS, chessDuel } from "@ourjong/duels";
import { DuelRooms } from "./duel.ts";
import { RoomError, RoomManager } from "./room.ts";
import { WireGateway } from "./gateway.ts";
import { decodeFrame, encodeFrame } from "./frames.ts";

const codeOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof RoomError ? e.code : "other";
  }
  return "ok";
};

function table(clock?: "5+0" | "10+5") {
  let now = 1_000_000;
  const rooms = new DuelRooms({ chess: chessDuel, go: ALL_DUELS.go }, { now: () => now, random: () => 0.9 });
  rooms.join("ABCD", "chess", { socketId: "h", name: "Ana" });
  rooms.join("ABCD", "chess", { socketId: "g", name: "Ben" });
  if (clock) rooms.settle("h", { clock });
  return { rooms, room: rooms.getRoom("ABCD")!, advance: (ms: number) => (now += ms) };
}

describe("DuelRooms", () => {
  it("seats two, refuses a third, and keeps codes to one game", () => {
    const { rooms } = table();
    expect(codeOf(() => rooms.join("ABCD", "chess", { socketId: "x" }))).toBe("room_full");
    expect(codeOf(() => rooms.join("ABCD", "go", { socketId: "y" }))).toBe("room_full");
    expect(codeOf(() => rooms.join("WXYZ", "backgammon", { socketId: "z" }))).toBe("bad_payload");
  });

  it("only the host chooses and starts; the host's side is honoured", () => {
    const { rooms, room } = table();
    expect(codeOf(() => rooms.settle("g", { clock: "5+0" }))).toBe("forbidden_action");
    expect(codeOf(() => rooms.settle("h", { clock: "1+0" }))).toBe("bad_payload");
    rooms.settle("h", { hostSide: "second" });
    expect(codeOf(() => rooms.start("g"))).toBe("forbidden_action");
    rooms.start("h");
    expect(room.sides).toEqual(["b", "w"]);
    expect(codeOf(() => rooms.settle("h", { clock: "5+0" }))).toBe("forbidden_action");
  });

  it("plays moves in turn, refusing the wrong side, stale and illegal moves", () => {
    const { rooms, room } = table();
    rooms.start("h"); // host is white
    expect(codeOf(() => rooms.act("g", 0, "e7e5"))).toBe("illegal_action");
    expect(codeOf(() => rooms.act("h", 0, "e2e5"))).toBe("illegal_action");
    expect(codeOf(() => rooms.act("h", 0, "e2e4; drop"))).toBe("bad_payload");
    rooms.act("h", 0, "e2e4");
    expect(codeOf(() => rooms.act("g", 0, "e7e5"))).toBe("stale_action");
    rooms.act("g", 1, "e7e5");
    expect(room.actions).toEqual([
      { side: "w", action: "e2e4" },
      { side: "b", action: "e7e5" },
    ]);
  });

  it("runs the clocks: increment, and a fallen flag ends the game", () => {
    const { rooms, room, advance } = table("10+5");
    rooms.start("h");
    rooms.act("h", 0, "e2e4"); // the clock starts with the first move
    expect(room.clock!.running).toBe("b");
    advance(3_000);
    rooms.act("g", 1, "e7e5");
    expect(room.clock!.remaining.b).toBe(600_000 - 3_000 + 5_000);
    advance(600_001);
    expect(rooms.tick()).toEqual([room]);
    expect(chessDuel.ending(room.game as never)).toEqual({ winner: "b", reason: "time" });
    expect(room.score).toEqual([0, 1]);
  });

  it("draw offers: a move declines, both asking agrees; rematch swaps sides", () => {
    const { rooms, room } = table();
    rooms.start("h");
    rooms.offer("h", "draw");
    expect(room.offer).toEqual({ kind: "draw", from: 0 });
    rooms.act("h", 0, "e2e4");
    expect(room.offer).toBeNull();
    rooms.offer("g", "draw");
    expect(codeOf(() => rooms.answer("g", true))).toBe("forbidden_action");
    rooms.answer("h", true);
    expect(chessDuel.ending(room.game as never)?.reason).toBe("agreement");
    expect(codeOf(() => rooms.offer("h", "draw"))).toBe("forbidden_action");
    rooms.offer("h", "rematch");
    rooms.offer("g", "rematch");
    expect(room.sides).toEqual(["b", "w"]);
    expect(room.actions).toEqual([]);
  });

  it("a dropped player keeps the seat and comes back with the token; leaving resigns", () => {
    const { rooms, room } = table();
    rooms.start("h");
    const token = room.seats[1]!.token;
    rooms.detach("g");
    expect(room.seats[1]!.socketId).toBeNull();
    const back = rooms.join("ABCD", "chess", { socketId: "g2", token });
    expect(back.seat).toBe(1);
    rooms.act("h", 0, "e2e4");
    rooms.act("g2", 1, "e7e5");
    rooms.detach("g2", true);
    expect(chessDuel.ending(room.game as never)).toEqual({ winner: "w", reason: "resignation" });
  });

  it("before the start, leaving frees the seat and an empty table closes", () => {
    const { rooms } = table();
    rooms.detach("h");
    expect(rooms.getRoom("ABCD")!.seats.map((s) => s.name)).toEqual(["Ben"]);
    expect(rooms.sessionOf("g")).toEqual({ code: "ABCD", seat: 0 });
    rooms.detach("g");
    expect(rooms.getRoom("ABCD")).toBeUndefined();
  });

  it("go: no draw offers; counting goes through both players", () => {
    let now = 0;
    const rooms = new DuelRooms(ALL_DUELS, { now: () => now++ });
    rooms.join("GOGO", "go", { socketId: "h" });
    rooms.join("GOGO", "go", { socketId: "g" });
    rooms.settle("h", { options: { size: 13 } });
    rooms.start("h");
    const room = rooms.getRoom("GOGO")!;
    expect(room.options).toEqual({ size: 13 });
    expect(codeOf(() => rooms.offer("h", "draw"))).toBe("forbidden_action");
    rooms.act("h", 0, "pass");
    rooms.act("g", 1, "pass");
    rooms.act("g", 2, "agree");
    rooms.act("h", 3, "agree");
    expect(ALL_DUELS.go.ending(room.game)?.reason).toBe("count");
  });
});

describe("duel rooms through the wire", () => {
  it("a host and a guest play a move over frames", () => {
    const gw = new WireGateway(new RoomManager(), { duels: ALL_DUELS, idleBeforeJoinMs: 0 });
    const inbox = (sent: string[], e: string) =>
      sent
        .map((t) => decodeFrame(t))
        .filter((f) => f?.e === e)
        .map((f) => f!.d as Record<string, unknown>);
    const hostSent: string[] = [];
    const guestSent: string[] = [];
    const h = gw.open({ send: (t) => hostSent.push(t), close: () => {} }, "a")!;
    const g = gw.open({ send: (t) => guestSent.push(t), close: () => {} }, "b")!;
    gw.message(h, encodeFrame("duel_join", { code: "CHES", game: "chess", name: "Ana" }));
    gw.message(g, encodeFrame("duel_join", { code: "CHES", game: "chess", name: "Ben" }));
    expect(inbox(guestSent, "duel_joined")[0]).toMatchObject({ code: "CHES", seat: 1 });
    gw.message(h, encodeFrame("duel_start", {}));
    gw.message(h, encodeFrame("duel_act", { seq: 0, action: "e2e4" }));
    const last = inbox(guestSent, "duel_state").at(-1)!;
    expect(last.actions).toEqual([{ side: "w", action: "e2e4" }]);
    expect(last.seats).toEqual([
      { name: "Ana", connected: true },
      { name: "Ben", connected: true },
    ]);
    // A refused move: an error, and the true state again.
    const before = guestSent.length;
    gw.message(g, encodeFrame("duel_act", { seq: 1, action: "e7e1" }));
    expect(inbox(guestSent.slice(before), "duel_error")[0]).toMatchObject({ code: "illegal_action" });
    expect(inbox(guestSent.slice(before), "duel_state")).toHaveLength(1);
  });

  it("without adapters, a host ignores duel messages", () => {
    const gw = new WireGateway(new RoomManager(), { idleBeforeJoinMs: 0 });
    const sent: string[] = [];
    const id = gw.open({ send: (t) => sent.push(t), close: () => {} }, "a")!;
    gw.message(id, encodeFrame("duel_join", { code: "CHES", game: "chess" }));
    expect(sent).toEqual([]);
  });
});

describe("backgammon rooms", () => {
  it("the host rolls the dice itself; players can't send rolls", () => {
    let r = 0;
    const dice = [3, 1, 6, 6, 2, 4, 5, 5];
    const rooms = new DuelRooms(ALL_DUELS, { random: () => (dice[r++ % dice.length]! - 1) / 6 + 1e-6 });
    rooms.join("BKGM", "backgammon", { socketId: "h" });
    rooms.join("BKGM", "backgammon", { socketId: "g" });
    rooms.settle("h", { options: { length: 1 } });
    rooms.start("h");
    const room = rooms.getRoom("BKGM")!;
    expect(room.actions[0]).toEqual({ side: "w", action: "~open 3 1" });
    expect(codeOf(() => rooms.act("h", 1, "~dice 6 6"))).toBe("bad_payload");
    rooms.act("h", 1, "mi3g1");
    // Black can't double in a one-point match: the host rolls for black at once.
    expect(room.actions.at(-1)!.action).toMatch(/^~dice [1-6] [1-6]$/);
  });
});

describe("draw offers where a game has no draws", () => {
  it("backgammon: no draw offers (an accepted one would change nothing)", () => {
    let now = 0;
    const rooms = new DuelRooms(ALL_DUELS, { now: () => now++ });
    rooms.join("BGBG", "backgammon", { socketId: "h" });
    rooms.join("BGBG", "backgammon", { socketId: "g" });
    rooms.start("h");
    expect(codeOf(() => rooms.offer("h", "draw"))).toBe("forbidden_action");
  });
});
