import { describe, expect, it } from "vitest";
import { ALL_DUELS, chessDuel } from "@ourjong/duels";
import { RoomManager } from "./room.ts";
import { DuelRooms } from "./duel.ts";
import { TableHub } from "./tables.ts";

// A tablet hosting on the Wi-Fi can be closed by Android in the background. Its page saves the
// rooms, and a fresh page takes them back: players return to their seats with their tokens.

describe("carrying rooms over a restart", () => {
  it("mahjong: the game, the seats and the tokens survive a JSON round trip", () => {
    let now = 1_000;
    const before = new RoomManager({ now: () => now, botDelayMs: 0 });
    const { seat } = before.join("ABCD", { socketId: "a", name: "Mei" });
    before.startNow("a", 1);
    for (let i = 0; i < 20; i++) {
      now += 1_000;
      before.tick();
    }
    const saved = JSON.parse(JSON.stringify(before.snapshot()));
    const after = new RoomManager({ now: () => now, botDelayMs: 0 });
    expect(after.restore(saved)).toBe(1);
    const room = after.getRoom("ABCD")!;
    expect(room.state).toEqual(before.getRoom("ABCD")!.state);
    expect(room.seats.every((s) => s.socketId === null)).toBe(true);
    const back = after.join("ABCD", { socketId: "a2", token: seat.token });
    expect(back.reconnected).toBe(true);
    expect(back.seatIndex).toBe(0);
  });

  it("board games: replayed from their moves, clocks restarted from now", () => {
    let now = 0;
    const before = new DuelRooms({ chess: chessDuel }, { now: () => now });
    before.join("CHES", "chess", { socketId: "h" });
    before.join("CHES", "chess", { socketId: "g" });
    before.settle("h", { clock: "5+0" });
    before.start("h");
    before.act("h", 0, "e2e4");
    now = 10_000;
    before.act("g", 1, "e7e5");
    const token = before.getRoom("CHES")!.seats[1]!.token;
    const saved = JSON.parse(JSON.stringify(before.snapshot()));
    now = 500_000; // the host was gone a long time
    const after = new DuelRooms({ chess: chessDuel }, { now: () => now });
    expect(after.restore(saved)).toBe(1);
    const room = after.getRoom("CHES")!;
    expect(chessDuel.toAct(room.game as never)).toBe("w");
    expect(room.clock!.since).toBe(500_000);
    expect(after.tick()).toEqual([]); // no flag falls for the time away
    expect(after.join("CHES", "chess", { socketId: "g2", token }).seat).toBe(1);
  });

  it("skips junk and rooms that are already open", () => {
    const hub = new TableHub(new RoomManager(), { send: () => {}, close: () => {} }, { duels: ALL_DUELS, idleBeforeJoinMs: 0 });
    expect(hub.restore(null)).toBe(0);
    expect(hub.restore({ mahjong: { rooms: [{ nope: 1 }] }, duels: { rooms: [{ kind: "chess" }, { kind: "nonsense", code: "ABCD" }] } })).toBe(0);
    const other = new TableHub(new RoomManager(), { send: () => {}, close: () => {} }, { duels: ALL_DUELS, idleBeforeJoinMs: 0 });
    other.open("x");
    other.message("x", "duel_join", { code: "GOGO", game: "go" });
    const saved = JSON.parse(JSON.stringify(other.snapshot()));
    expect(hub.restore(saved)).toBe(1);
    expect(hub.restore(saved)).toBe(0);
  });
});
