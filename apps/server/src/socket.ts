import type { Server, Socket } from "socket.io";
import { CLIENT_EVENTS, RoomHub } from "@ourjong/rooms";
import type { ClientToServerEvents, Room, RoomManager, ServerToClientEvents } from "@ourjong/rooms";

/**
 * Socket.io in front of the shared room hub (@ourjong/rooms): every event a client sends goes to
 * the hub, which checks it, runs it and answers each player with their own view. The same hub
 * runs on a tablet hosting on the local network; only the transport differs.
 */

// The protocol lives in @ourjong/rooms; re-exported here for the server's tests and tools.
export {
  EMOJI_COOLDOWN_MS,
  LIMITS,
  QUICK_EMOJIS,
  RateLimiter,
  parseActionPayload,
  parseJoinPayload,
  parseSettingsPayload,
} from "@ourjong/rooms";
export type { ClientToServerEvents, GameStateMessage, RoomSummary, ServerToClientEvents } from "@ourjong/rooms";

export type OurjongServer = Server<ClientToServerEvents, ServerToClientEvents>;
type OurjongSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export interface SocketOptions {
  /** Most simultaneous connections from one address; 0 turns the cap off. */
  maxConnectionsPerIp?: number;
  /** Read the address from X-Forwarded-For. Only turn this on behind a proxy you control. */
  trustProxy?: boolean;
}

export interface SocketHandlers {
  /** Sends every connected player in the room their own, freshly sanitized copy of the state. */
  broadcastState: (room: Room) => void;
  /** Plays what the clocks and the bots have due, and tells each table. */
  tick: () => void;
}

/** Wires the room manager to Socket.io through the hub: join, play, leave, disconnect. */
export function registerSocketHandlers(io: OurjongServer, rooms: RoomManager, options: SocketOptions = {}): SocketHandlers {
  const maxPerIp = options.maxConnectionsPerIp ?? 20;
  const hub = new RoomHub(rooms, {
    send: (id, event, data) => {
      (io.to(id) as unknown as { emit: (e: string, d?: unknown) => void }).emit(event, data);
    },
    close: (id) => io.sockets.sockets.get(id)?.disconnect(true),
  });

  /* Connection cap per address. */
  const perIp = new Map<string, number>();
  const addressOf = (socket: OurjongSocket): string => {
    if (options.trustProxy) {
      const forwarded = socket.handshake.headers["x-forwarded-for"];
      const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
      if (first) return first.slice(0, 64);
    }
    return socket.handshake.address;
  };

  io.use((socket, next) => {
    if (maxPerIp <= 0) return next();
    const ip = addressOf(socket);
    const open = perIp.get(ip) ?? 0;
    if (open >= maxPerIp) return next(new Error("too_many_connections"));
    perIp.set(ip, open + 1);
    socket.once("disconnect", () => {
      const left = (perIp.get(ip) ?? 1) - 1;
      if (left <= 0) perIp.delete(ip);
      else perIp.set(ip, left);
    });
    return next();
  });

  io.on("connection", (socket) => {
    hub.open(socket.id);
    for (const event of CLIENT_EVENTS) {
      (socket as unknown as { on: (e: string, fn: (payload?: unknown) => void) => void }).on(event, (payload?: unknown) => hub.message(socket.id, event, payload));
    }
    // Cleanup is never rate limited or skipped.
    socket.on("disconnect", () => hub.closed(socket.id));
  });

  return { broadcastState: (room) => hub.broadcastState(room), tick: () => hub.tick() };
}
