import { describe, expect, it } from "vitest";
import { BOT_DELAY_MS, RoomError, RoomManager } from "./room.ts";
import { RoomHub } from "./hub.ts";
import { sanitizeStateForPlayer } from "./sanitize.ts";

function manager() {
  let clock = 1_000;
  let n = 0;
  const rooms = new RoomManager({ now: () => clock, makeSeed: () => `seed-${++n}`, makePlayerId: () => `p${++n}`, makeToken: () => `token-${++n}` });
  return { rooms, advance: (ms: number) => (clock += ms) };
}

const codeOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    return error instanceof RoomError ? error.code : "other";
  }
  return "no error";
};

describe("starting with bots", () => {
  it("the host fills the empty seats with bots and deals; nobody else may", () => {
    const { rooms } = manager();
    rooms.join("ABCD", { socketId: "host", name: "Mei" });
    rooms.join("ABCD", { socketId: "guest", name: "Kai" });
    expect(codeOf(() => rooms.startNow("guest"))).toBe("forbidden_action");
    const room = rooms.startNow("host", 3);
    expect(room.seats.map((s) => [s.name, s.bot === true])).toEqual([
      ["Mei", false],
      ["Kai", false],
      ["Bot 1", true],
      ["Bot 2", true],
    ]);
    expect(room.state).not.toBeNull();
    // People carry no difficulty; bots carry theirs.
    expect(room.state!.players.map((p) => p.difficulty)).toEqual([undefined, undefined, "hard", "hard"]);
    // Bots never get a token, so nobody can reclaim a bot's seat.
    expect(room.seats[2]!.token).toBe("");
    expect(codeOf(() => rooms.startNow("host"))).toBe("forbidden_action");
  });

  it("deals the rules the host picked", () => {
    const { rooms } = manager();
    rooms.join("TWTW", { socketId: "host" });
    rooms.updateSettings("host", { rules: "tw" });
    expect(rooms.startNow("host").state!.rules.handSize).toBe(16);

    rooms.join("JPJP", { socketId: "host2" });
    rooms.updateSettings("host2", { rules: "jp", turnTimeMs: 30_000 });
    const jp = rooms.startNow("host2").state!;
    expect(jp.rules.scoringSystem).toBe("riichi");
    expect(jp.rules.turnTimeMs).toBe(30_000);
    expect(codeOf(() => rooms.updateSettings("host2", { rules: "mcr" }))).toBe("forbidden_action");
  });

  it("bots play a beat apart, and only when it is their turn", () => {
    const { rooms, advance } = manager();
    rooms.join("BOTS", { socketId: "host" });
    rooms.updateSettings("host", 0); // no clocks: the person's turn waits for them
    const room = rooms.startNow("host");
    // Seat 0 (the person) deals: nothing for the bots to do yet.
    expect(rooms.tick()).toEqual([]);
    const before = room.state!.history.length;
    // East (the person) discards; then the bots take their turns, one move per beat.
    const me = room.state!.players[0]!;
    rooms.applyPlayerAction("host", { type: "discard", seq: room.state!.history.length, seat: 0, tile: { id: (me.drawnTile ?? me.hand[0])!.id } });
    expect(rooms.tick()).toEqual([]); // still within the pause
    let moves = 0;
    for (let i = 0; i < 400 && room.state!.phase.type !== "hand-end" && !(room.state!.phase.type === "action" && room.state!.phase.seat === 0) && !(room.state!.phase.type === "draw" && room.state!.phase.seat === 0); i++) {
      advance(BOT_DELAY_MS);
      if (rooms.tick().length > 0) moves++;
      // Claim windows that wait on the person: pass for them.
      const phase = room.state!.phase;
      if (phase.type === "claim-window" && phase.availableClaims.some((c) => c.seat === 0) && !phase.passed.includes(0)) {
        rooms.applyPlayerAction("host", { type: "pass", seq: room.state!.history.length, seat: 0 });
      }
    }
    expect(moves).toBeGreaterThan(2);
    expect(room.state!.history.length).toBeGreaterThan(before + 3);
  });

  it("a table of one person and three bots, on the clock, plays whole hands without a hitch", () => {
    const { rooms, advance } = manager();
    rooms.join("LONG", { socketId: "host" });
    rooms.updateSettings("host", 10_000);
    const room = rooms.startNow("host", 1);
    let hands = 0;
    for (let i = 0; i < 6_000 && hands < 2; i++) {
      advance(500);
      rooms.tick();
      const phase = room.state!.phase.type;
      if (phase === "hand-end" || phase === "game-end") {
        hands++;
        rooms.applyPlayerAction("host", { type: "system", seq: room.state!.history.length, event: "round-advance" });
      }
    }
    expect(hands).toBe(2);
  });
});

describe("riichi's dora in what players see", () => {
  it("shows the face-up indicators only, and the ura dora only at the end", () => {
    const { rooms } = manager();
    rooms.join("DORA", { socketId: "host" });
    rooms.updateSettings("host", { rules: "jp" });
    const state = rooms.startNow("host").state!;
    const riichi = (sanitizeStateForPlayer(state, state.players[0]!.id).extensions as { riichi: { doraIndicators: unknown[]; uraIndicators: unknown[] } }).riichi;
    expect(riichi.doraIndicators).toHaveLength(1);
    expect(riichi.uraIndicators).toHaveLength(0);
    const ended = { ...state, phase: { type: "hand-end" as const, reason: "exhaustive-draw" as const } };
    const shown = (sanitizeStateForPlayer(ended, state.players[0]!.id).extensions as { riichi: { uraIndicators: unknown[] } }).riichi;
    expect(shown.uraIndicators).toHaveLength(5);
  });
});

describe("the hub", () => {
  function hub() {
    const { rooms, advance } = manager();
    const sent: { to: string; event: string; data: unknown }[] = [];
    const closed: string[] = [];
    let t = 0;
    const h = new RoomHub(rooms, { send: (to, event, data) => sent.push({ to, event, data }), close: (id) => closed.push(id) }, { idleBeforeJoinMs: 0, now: () => (t += 1000) });
    return { h, sent, closed, rooms, advance };
  }

  it("seats a player, starts with bots, and sends each player their own view", () => {
    const { h, sent } = hub();
    h.open("a");
    h.message("a", "join_room", { code: "ABCD", name: "Mei" });
    expect(sent.map((s) => s.event)).toEqual(["room_joined", "room_update"]);
    h.message("a", "start_now", { level: 2 });
    const update = sent.filter((s) => s.event === "room_update").at(-1)!.data as { started: boolean; seats: { bot: boolean }[] };
    expect(update.started).toBe(true);
    expect(update.seats.map((s) => s.bot)).toEqual([false, true, true, true]);
    const view = sent.filter((s) => s.event === "game_state").at(-1)!.data as { viewer: { seat: number }; players: { hand: unknown[] }[] };
    expect(view.viewer.seat).toBe(0);
    expect(view.players[1]!.hand.every((t) => t === "hidden")).toBe(true);
  });

  it("answers bad input with an error and ignores unknown events", () => {
    const { h, sent } = hub();
    h.open("a");
    h.message("a", "join_room", { code: "12" });
    expect(sent.at(-1)).toMatchObject({ event: "join_error", data: { code: "bad_payload" } });
    h.message("a", "drop_tables", {});
    expect(sent).toHaveLength(1);
    h.message("a", "start_now", {});
    expect(sent.at(-1)).toMatchObject({ event: "action_error", data: { code: "not_in_room" } });
  });

  it("a guest who leaves a lobby frees the seat and the host hears of it", () => {
    const { h, sent } = hub();
    h.open("host");
    h.open("guest");
    h.message("host", "join_room", { code: "ABCD" });
    h.message("guest", "join_room", { code: "ABCD", name: "Kai" });
    h.closed("guest");
    const last = sent.filter((s) => s.to === "host" && s.event === "room_update").at(-1)!.data as { seats: unknown[] };
    expect(last.seats).toHaveLength(1);
  });
});

describe("a mahjong room nobody is connected to", () => {
  it("doesn't play on by itself, and is pruned once it has been empty a while", () => {
    const { rooms, advance } = manager();
    rooms.join("GONE", { socketId: "host", name: "Mei" });
    const room = rooms.startNow("host");
    const token = room.seats[0]!.token;
    rooms.detach("host");
    const updated = room.updatedAt;
    for (let i = 0; i < 20; i++) {
      advance(BOT_DELAY_MS * 4 + 60_000);
      expect(rooms.tick()).toEqual([]);
    }
    expect(room.updatedAt).toBe(updated);
    // Coming back with the token picks the game up again.
    rooms.join("GONE", { socketId: "back", token });
    advance(BOT_DELAY_MS * 4 + 60_000);
    rooms.tick();
    rooms.detach("back");
    advance(31 * 60 * 1000);
    expect(rooms.prune()).toBe(1);
  });
});
