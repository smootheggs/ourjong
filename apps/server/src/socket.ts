import type { IncomingMessage, Server as HttpServer } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer } from "ws";
import type { WebSocket } from "ws";
import { BUSY, MAX_FRAME_BYTES, WireGateway } from "@ourjong/rooms";
import type { RoomManager } from "@ourjong/rooms";
import { ALL_DUELS } from "@ourjong/duels";
import { ALL_SEATS } from "@ourjong/seats";

/**
 * Plain WebSockets at /room in front of the shared room host (@ourjong/rooms WireGateway): one
 * JSON frame per event, the same wire the Cloudflare deploy (apps/worker) and a tablet hosting on
 * the local network speak, so one client talks to all three.
 */

// The protocol lives in @ourjong/rooms; re-exported here for the server's tests and tools.
export { EMOJI_COOLDOWN_MS, LIMITS, QUICK_EMOJIS, RateLimiter, parseActionPayload, parseJoinPayload, parseSettingsPayload } from "@ourjong/rooms";
export type { ClientToServerEvents, GameStateMessage, RoomSummary, ServerToClientEvents } from "@ourjong/rooms";

export interface SocketOptions {
  /** Most simultaneous connections from one address; 0 turns the cap off. */
  maxConnectionsPerIp?: number;
  /** Read the address from X-Forwarded-For. Only turn this on behind a proxy you control. */
  trustProxy?: boolean;
  /**
   * Pages allowed to connect, as origins. Empty: any. Connections with no Origin header (native
   * tools, tests) are always allowed; a browser always sends one.
   */
  allowedOrigins?: readonly string[];
}

/**
 * The address a request came from. With `trustProxy` (TRUST_PROXY=1: one proxy in front, as
 * Express's "trust proxy" 1), the address is the one that proxy appended: the last entry of
 * X-Forwarded-For. Entries before it are whatever the client sent, so they can't be trusted.
 */
export function addressOf(req: IncomingMessage, trustProxy = false): string {
  if (trustProxy) {
    const forwarded = req.headers["x-forwarded-for"];
    const entries = (Array.isArray(forwarded) ? forwarded.join(",") : (forwarded ?? "")).split(",").map((e) => e.trim()).filter(Boolean);
    const last = entries[entries.length - 1];
    if (last) return last.slice(0, 64);
  }
  return req.socket.remoteAddress ?? "";
}

/** The room host and its WebSocket endpoint on `http`. Call `tick` a few times a second. */
export function attachRoomSockets(http: HttpServer, rooms: RoomManager, options: SocketOptions = {}): WireGateway {
  const gateway = new WireGateway(rooms, { maxPerAddress: options.maxConnectionsPerIp ?? 20, duels: ALL_DUELS, seats: ALL_SEATS });
  const allowed = options.allowedOrigins ?? [];
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });

  http.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    const origin = req.headers.origin;
    if (path !== "/room" || (origin !== undefined && allowed.length > 0 && !allowed.includes(origin))) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
      const id = gateway.open({ send: (text) => ws.send(text), close: (code, reason) => ws.close(code, reason) }, addressOf(req, options.trustProxy));
      if (id === null) {
        ws.close(BUSY.code, BUSY.reason);
        return;
      }
      // A connection that stops answering is dropped; its seat is kept for a return.
      let alive = true;
      ws.on("pong", () => (alive = true));
      const beat = setInterval(() => {
        if (!alive) return ws.terminate();
        alive = false;
        ws.ping();
      }, 15_000);
      ws.on("message", (data, isBinary) => {
        if (!isBinary) gateway.message(id, data.toString());
      });
      ws.on("close", () => {
        clearInterval(beat);
        gateway.closed(id);
      });
      ws.on("error", () => ws.terminate());
    });
  });
  return gateway;
}
