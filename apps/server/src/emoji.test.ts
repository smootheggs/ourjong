import { describe, expect, it } from "vitest";
import { RoomManager, WireGateway, decodeFrame, encodeFrame } from "@ourjong/rooms";
import { EMOJI_COOLDOWN_MS, QUICK_EMOJIS } from "./socket.ts";

/** A player's socket on the room host: sends frames in, keeps every frame that came back. */
function connect(gateway: WireGateway) {
  const received: { event: string; data: unknown }[] = [];
  const id = gateway.open({
    send: (text) => {
      const f = decodeFrame(text);
      if (f) received.push({ event: f.e, data: f.d });
    },
    close: () => {},
  })!;
  return {
    send: (event: string, payload?: unknown) => gateway.message(id, encodeFrame(event, payload)),
    heard: (event: string) => received.filter((r) => r.event === event).map((r) => r.data),
  };
}

function table() {
  let now = 1_000_000;
  const gateway = new WireGateway(new RoomManager({ now: () => now }), { maxPerAddress: 0, now: () => now, idleBeforeJoinMs: 0 });
  const players = ["a", "b", "c", "d"].map((name) => {
    const s = connect(gateway);
    s.send("join_room", { code: "ABCD", name });
    return s;
  });
  return {
    players,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("chat_emoji", () => {
  it("reaches the other three players with the sender's seat, and not the sender", () => {
    const { players } = table();
    players[2]!.send("chat_emoji", { emoji: "👏" });
    const got = players.map((p) => p.heard("chat_emoji"));
    expect(got[2]).toEqual([]);
    for (const i of [0, 1, 3]) {
      expect(got[i]).toHaveLength(1);
      expect(got[i]![0]).toMatchObject({ seat: 2, emoji: "👏" });
    }
  });

  it("refuses anything that is not on the list", () => {
    const { players } = table();
    for (const bad of ["hello", "<b>x</b>", "👏👏", 7, null, {}, { emoji: 5 }, { emoji: "😈" }]) {
      players[0]!.send("chat_emoji", bad);
    }
    expect(players[1]!.heard("chat_emoji")).toEqual([]);
    expect(players[0]!.heard("action_error").length).toBeGreaterThan(0);
  });

  it("ignores a second emoji from the same player inside the cooldown", () => {
    const { players } = table();
    players[0]!.send("chat_emoji", { emoji: QUICK_EMOJIS[0] });
    players[0]!.send("chat_emoji", { emoji: QUICK_EMOJIS[1] });
    expect(players[1]!.heard("chat_emoji")).toHaveLength(1);
  });

  it("does nothing for a socket that has not joined a room", () => {
    const lone = connect(new WireGateway(new RoomManager(), { idleBeforeJoinMs: 0 }));
    lone.send("chat_emoji", { emoji: "👋" });
    expect(lone.heard("action_error")).toHaveLength(1);
  });

  it("exports a cooldown", () => {
    expect(EMOJI_COOLDOWN_MS).toBeGreaterThan(0);
  });
});
