import { RoomError } from "./room.ts";
import type { Room, RoomManager } from "./room.ts";
import { sanitizeStateForPlayer } from "./sanitize.ts";
import { CLIENT_EVENTS, EMOJI_COOLDOWN_MS, LIMITS, QUICK_EMOJIS, RateLimiter, parseActionPayload, parseJoinPayload, parseSettingsPayload, parseStartPayload } from "./protocol.ts";
import type { RoomSummary, ServerToClientEvents } from "./protocol.ts";

/**
 * The room host's message handling, with no idea how messages travel. The online server plugs
 * Socket.io into it (apps/server/src/socket.ts); a tablet hosting on the local network plugs in
 * the Android app's WebSocket bridge, and its own player through a loopback. Either way every
 * message goes through the same rate limit, the same payload checks and the same room rules.
 *
 * A connection is just an id. `open` it, hand each incoming message to `message`, call `closed`
 * when it goes, and call `tick` a few times a second (clocks and bots).
 */
export type ServerEvent = keyof ServerToClientEvents;

export interface HubTransport {
  /** Sends one event to one connection. Must not throw. */
  send(connId: string, event: ServerEvent, data: unknown): void;
  /** Cuts a connection off (a flood, or nobody joined in time). */
  close(connId: string): void;
}

interface Connection {
  readonly limiter: RateLimiter;
  lastWarning: number;
  lastEmojiAt: number;
  idle: ReturnType<typeof setTimeout> | null;
}

const toError = (error: unknown): { code: string; message: string } =>
  error instanceof RoomError ? { code: error.code, message: error.message } : { code: "server_error", message: "Something went wrong" };

/** A seat-by-seat summary of the room for one recipient (seat 0 is the host). */
export function summarize(room: Room, yourSeat: number): RoomSummary {
  return {
    code: room.code,
    started: room.state !== null,
    settings: { ...room.settings },
    yourSeat,
    seats: room.seats.map((seat, index) => ({ seat: index, name: seat.name, connected: seat.socketId !== null, bot: seat.bot === true })),
  };
}

export class RoomHub {
  private readonly connections = new Map<string, Connection>();

  private readonly rooms: RoomManager;
  private readonly transport: HubTransport;
  private readonly options: { idleBeforeJoinMs?: number; now?: () => number };

  constructor(rooms: RoomManager, transport: HubTransport, options: { idleBeforeJoinMs?: number; now?: () => number } = {}) {
    this.rooms = rooms;
    this.transport = transport;
    this.options = options;
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  /** A new connection. It has `idleBeforeJoinMs` to join a room before it is cut off. */
  open(connId: string): void {
    if (this.connections.has(connId)) return;
    const idleMs = this.options.idleBeforeJoinMs ?? LIMITS.idleBeforeJoinMs;
    const idle =
      idleMs > 0
        ? setTimeout(() => {
            if (this.rooms.sessionOf(connId) === undefined) this.transport.close(connId);
          }, idleMs)
        : null;
    (idle as { unref?: () => void } | null)?.unref?.();
    this.connections.set(connId, { limiter: new RateLimiter(), lastWarning: 0, lastEmojiAt: 0, idle });
  }

  /** The connection went away: a seat in a lobby is freed, a seat in a game kept for a return. */
  closed(connId: string): void {
    const conn = this.connections.get(connId);
    if (conn?.idle) clearTimeout(conn.idle);
    this.connections.delete(connId);
    try {
      this.leave(connId);
    } catch (error) {
      console.error("[hub] error while leaving:", error);
    }
  }

  /** One incoming event. Unknown events are ignored; nothing here ever throws. */
  message(connId: string, event: string, payload: unknown): void {
    const conn = this.connections.get(connId);
    if (conn === undefined || !(CLIENT_EVENTS as readonly string[]).includes(event)) return;

    // Rate limit first, before any parsing.
    const verdict = conn.limiter.take(this.now());
    if (verdict === "kick") {
      this.transport.close(connId);
      return;
    }
    if (verdict === "drop") {
      const now = this.now();
      if (now - conn.lastWarning > 1000) {
        conn.lastWarning = now;
        this.transport.send(connId, "action_error", { code: "rate_limited", message: "Slow down" });
      }
      return;
    }

    try {
      switch (event) {
        case "join_room":
          return this.join(connId, payload);
        case "start_now": {
          const { level } = parseStartPayload(payload);
          const room = this.rooms.startNow(connId, level);
          this.broadcastRoom(room);
          this.broadcastState(room);
          return;
        }
        case "player_action": {
          const { room } = this.rooms.applyPlayerAction(connId, parseActionPayload(payload));
          this.broadcastState(room);
          return;
        }
        case "update_settings":
          this.broadcastRoom(this.rooms.updateSettings(connId, parseSettingsPayload(payload)));
          return;
        case "leave_room":
          this.leave(connId);
          return;
        case "chat_emoji":
          this.emoji(connId, conn, payload);
          return;
      }
    } catch (error) {
      if (!(error instanceof RoomError)) console.error("[hub] unexpected error:", error);
      this.transport.send(connId, event === "join_room" ? "join_error" : "action_error", toError(error));
    }
  }

  /** The clocks and the bots: plays what is due and tells each table. Call a few times a second. */
  tick(): void {
    try {
      for (const room of this.rooms.tick()) this.broadcastState(room);
    } catch (error) {
      console.error("[hub] tick failed:", error);
    }
  }

  /** Sends every connected player in the room their own, freshly sanitized copy of the state. */
  broadcastState(room: Room): void {
    const state = room.state;
    if (state === null) return;
    const serverTime = this.rooms.nowMs();
    for (const seat of room.seats) {
      if (seat.socketId === null) continue;
      this.transport.send(seat.socketId, "game_state", { ...sanitizeStateForPlayer(state, seat.playerId), serverTime });
    }
  }

  /** Each player gets their own copy, because it says which seat is theirs. */
  broadcastRoom(room: Room): void {
    room.seats.forEach((seat, index) => {
      if (seat.socketId !== null) this.transport.send(seat.socketId, "room_update", summarize(room, index));
    });
  }

  private join(connId: string, payload: unknown): void {
    if (this.rooms.sessionOf(connId) !== undefined) {
      throw new RoomError("forbidden_action", "You are already in a room");
    }
    const body = parseJoinPayload(payload);
    const result = this.rooms.join(body.code, {
      socketId: connId,
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.token !== undefined ? { token: body.token } : {}),
    });
    // A second tab reclaiming the seat pushes the first one out.
    if (result.replacedSocketId !== null) this.transport.send(result.replacedSocketId, "replaced", undefined);
    this.transport.send(connId, "room_joined", { code: result.room.code, playerId: result.seat.playerId, token: result.seat.token, seat: result.seatIndex });
    this.broadcastRoom(result.room);
    this.broadcastState(result.room);
  }

  private leave(connId: string): void {
    const result = this.rooms.detach(connId);
    if (result === undefined) return;
    // An emptied lobby no longer exists; otherwise tell the others who is still here.
    if (this.rooms.getRoom(result.room.code) !== undefined) this.broadcastRoom(result.room);
  }

  private emoji(connId: string, conn: Connection, payload: unknown): void {
    const session = this.rooms.sessionOf(connId);
    if (session === undefined) throw new RoomError("forbidden_action", "You are not in a room");
    const emoji = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>)["emoji"] : undefined;
    if (typeof emoji !== "string" || !QUICK_EMOJIS.includes(emoji)) throw new RoomError("bad_payload", "Unknown emoji");
    const now = this.now();
    if (now - conn.lastEmojiAt < EMOJI_COOLDOWN_MS) return; // too soon: dropped quietly
    conn.lastEmojiAt = now;
    const room = this.rooms.getRoom(session.code);
    const seat = room?.seats.findIndex((s) => s.playerId === session.playerId) ?? -1;
    if (room === undefined || seat < 0) return;
    // Everyone but the sender, who already shows it locally.
    for (const other of room.seats) {
      if (other.socketId !== null && other.socketId !== connId) this.transport.send(other.socketId, "chat_emoji", { seat, playerId: session.playerId, emoji });
    }
  }
}
