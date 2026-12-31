import { describe, expect, it } from "vitest";
import { ALL_SEATS, big2Seats } from "@ourjong/seats";
import type { Big2Game } from "@ourjong/seats";
import { RoomError, RoomManager } from "./room.ts";
import { SEAT_GRACE_MS, SeatRooms, seatView } from "./seats.ts";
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

describe("SeatRooms", () => {
  it("seats people, fills the rest with bots on Start, and only the host starts", () => {
    let now = 0;
    const rooms = new SeatRooms(ALL_SEATS, { now: () => now, botDelayMs: 0 });
    rooms.join("CARD", "big2", { socketId: "h", name: "Ana" });
    rooms.join("CARD", "big2", { socketId: "g", name: "Ben" });
    expect(codeOf(() => rooms.start("g"))).toBe("forbidden_action");
    rooms.settle("h", { options: { deals: 4, level: 1 } });
    rooms.start("h");
    const room = rooms.getRoom("CARD")!;
    expect(room.seats.map((s) => !!s.bot)).toEqual([false, false, true, true]);
    expect(codeOf(() => rooms.join("CARD", "big2", { socketId: "x" }))).toBe("room_full");
    // Each player's view: own hand first, the others face down.
    const g = room.game as Big2Game;
    const v = seatView(room, big2Seats as never, 1, now);
    expect((v.view as Big2Game).deal.hands[0]).toEqual(g.deal.hands[1]);
    expect(v.seats[0]!.name).toBe("Ben");
  });

  it("people and bots play a whole deal; moves out of turn and stale moves are refused", () => {
    let now = 0;
    const rooms = new SeatRooms(ALL_SEATS, { now: () => now, botDelayMs: 0 });
    rooms.join("CARD", "big2", { socketId: "h" });
    rooms.settle("h", { options: { deals: 4, level: 1 } });
    rooms.start("h");
    const room = rooms.getRoom("CARD")!;
    expect(codeOf(() => rooms.act("h", room.seq + 1, "pass"))).toBe("stale_action");
    expect(codeOf(() => rooms.act("h", room.seq, "~next"))).toBe("bad_payload");
    for (let i = 0; i < 500 && (room.game as Big2Game).deal.winner === null; i++) {
      const g = room.game as Big2Game;
      if (g.deal.turn === 0) {
        const action = big2Seats.bot(g, 0, 1, Math.random)!;
        rooms.act("h", room.seq, action);
      } else {
        now += 1;
        rooms.tick();
      }
    }
    expect((room.game as Big2Game).deal.winner).not.toBeNull();
    rooms.act("h", room.seq, "next");
    expect((room.game as Big2Game).dealNo).toBe(2);
  });

  it("leaving mid-game hands the seat to a bot; snapshots carry the game over", () => {
    const rooms = new SeatRooms(ALL_SEATS, { botDelayMs: 0 });
    rooms.join("CARD", "big2", { socketId: "h" });
    rooms.join("CARD", "big2", { socketId: "g" });
    rooms.start("h");
    rooms.detach("g", true);
    expect(rooms.getRoom("CARD")!.seats[1]!.bot).toBe(true);
    const saved = JSON.parse(JSON.stringify(rooms.snapshot()));
    const again = new SeatRooms(ALL_SEATS);
    expect(again.restore(saved)).toBe(1);
    expect(again.getRoom("CARD")!.game).toEqual(rooms.getRoom("CARD")!.game);
  });

  /** Play on (people with their bot moves, bots by ticking) until it's [seat]'s turn. */
  const untilTurnOf = (rooms: SeatRooms, seat: number, play: (s: number) => void) => {
    const room = rooms.getRoom("CARD")!;
    for (let i = 0; i < 300 && !big2Seats.toAct(room.game as Big2Game).includes(seat); i++) {
      const turn = big2Seats.toAct(room.game as Big2Game)[0]!;
      play(turn);
    }
    expect(big2Seats.toAct(room.game as Big2Game)).toContain(seat);
  };

  it("a dropped player's seat waits, then a bot plays it until they come back", () => {
    let now = 0;
    const rooms = new SeatRooms(ALL_SEATS, { now: () => now, botDelayMs: 0 });
    rooms.join("CARD", "big2", { socketId: "h" });
    rooms.join("CARD", "big2", { socketId: "g" });
    rooms.settle("h", { options: { deals: 4, level: 1 } });
    rooms.start("h");
    const room = rooms.getRoom("CARD")!;
    const token = room.seats[1]!.token;
    rooms.detach("g"); // the connection dropped: not a leave
    expect(room.seats[1]!.bot).toBeFalsy();
    const humanOrTick = (turn: number) => {
      if (turn === 0) rooms.act("h", room.seq, big2Seats.bot(room.game as Big2Game, 0, 1, Math.random)!);
      else {
        now += 1;
        rooms.tick();
      }
    };
    untilTurnOf(rooms, 1, humanOrTick);
    // Within the grace the seat waits for its player.
    const seq = room.seq;
    rooms.tick();
    expect(room.seq).toBe(seq);
    expect(seatView(room, big2Seats as never, 0, now).seats[1]!.bot).toBe(false);
    // Past it, a bot plays for them, and says so.
    now += SEAT_GRACE_MS;
    rooms.tick();
    expect(room.seq).toBeGreaterThan(seq);
    expect(seatView(room, big2Seats as never, 0, now).seats[1]!.bot).toBe(true);
    // Back with their token: the seat is theirs again.
    rooms.join("CARD", "big2", { socketId: "g2", token });
    expect(room.seats[1]!.socketId).toBe("g2");
    expect(room.seats[1]!.goneAt).toBeUndefined();
    expect(seatView(room, big2Seats as never, 0, now).seats[1]!.bot).toBe(false);
  });

  it("a player who left and comes back takes the seat back from the bot", () => {
    const rooms = new SeatRooms(ALL_SEATS, { botDelayMs: 0 });
    rooms.join("CARD", "big2", { socketId: "h" });
    rooms.join("CARD", "big2", { socketId: "g" });
    rooms.start("h");
    const room = rooms.getRoom("CARD")!;
    const token = room.seats[1]!.token;
    rooms.detach("g", true);
    expect(room.seats[1]!.bot).toBe(true);
    rooms.join("CARD", "big2", { socketId: "g2", token });
    expect(room.seats[1]!.bot).toBe(false);
  });

  it("a table with no one connected doesn't play itself", () => {
    let now = 0;
    const rooms = new SeatRooms(ALL_SEATS, { now: () => now, botDelayMs: 0 });
    rooms.join("CARD", "big2", { socketId: "h" });
    rooms.start("h");
    const room = rooms.getRoom("CARD")!;
    rooms.detach("h");
    now += SEAT_GRACE_MS * 10;
    const seq = room.seq;
    for (let i = 0; i < 20; i++) rooms.tick();
    expect(room.seq).toBe(seq);
  });

  it("after a restart, the players get their grace before bots take their seats", () => {
    let now = 1_000;
    const rooms = new SeatRooms(ALL_SEATS, { now: () => now, botDelayMs: 0 });
    rooms.join("CARD", "big2", { socketId: "h" });
    rooms.join("CARD", "big2", { socketId: "g" });
    rooms.start("h");
    const again = new SeatRooms(ALL_SEATS, { now: () => now, botDelayMs: 0 });
    again.restore(JSON.parse(JSON.stringify(rooms.snapshot())));
    const seats = again.getRoom("CARD")!.seats;
    expect(seats[0]!.goneAt).toBe(now);
    expect(seats[1]!.goneAt).toBe(now);
    expect(seats[2]!.goneAt).toBeUndefined(); // a bot from the start
  });
});

describe("seat rooms through the wire", () => {
  it("a player joins and starts with three bots over frames", () => {
    const gw = new WireGateway(new RoomManager(), { seats: ALL_SEATS, idleBeforeJoinMs: 0 });
    const sent: string[] = [];
    const id = gw.open({ send: (t) => sent.push(t), close: () => {} }, "a")!;
    gw.message(id, encodeFrame("seat_join", { code: "BIGT", game: "big2", name: "Ana" }));
    gw.message(id, encodeFrame("seat_start", {}));
    const states = sent.map((t) => decodeFrame(t)).filter((f) => f?.e === "seat_state");
    const last = states.at(-1)!.d as { started: boolean; seats: { bot: boolean }[]; view: Big2Game };
    expect(last.started).toBe(true);
    expect(last.seats.filter((s) => s.bot)).toHaveLength(3);
    expect(last.view.deal.hands[0]!.every((c) => c.id >= 0)).toBe(true);
    expect(last.view.deal.hands[1]!.every((c) => c.id < 0)).toBe(true);
  });
});
