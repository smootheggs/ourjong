import type { HubTransport, ServerEvent } from "./hub.ts";
import { TableHub } from "./tables.ts";
import type { DuelAdapter, DuelKind } from "@ourjong/duels";
import type { SeatAdapter, SeatKind } from "@ourjong/seats";
import type { Room, RoomManager } from "./room.ts";
import { decodeFrame, encodeFrame } from "./frames.ts";
import { RateLimiter } from "./protocol.ts";

/**
 * A room host for plain WebSockets: what the online server runs (the Cloudflare Worker's Durable
 * Object, or the Node server's /room endpoint). It sits between sockets and the hub: it numbers
 * the connections, caps how many there are (in all, and from one address), turns text frames
 * into hub messages and hub events into text frames, and answers each "ping" with a "pong".
 *
 * Every frame from a connection, pings included, passes one rate limit here first, so a
 * connection gets the same budget whichever tables it talks to. A connection that sends nothing
 * for SILENT_MS is closed: every client pings every 15 s, so only a dead one goes quiet that long
 * (the Cloudflare Worker can't send WebSocket pings of its own). The payload checks and the room
 * rules are the hub's.
 */
export interface WireSocket {
  send(text: string): void;
  close(code?: number, reason?: string): void;
}

export interface GatewayOptions {
  /** Most connections open at once (default 2000). */
  maxConnections?: number;
  /** Most connections from one address (default 20); 0 turns the cap off. */
  maxPerAddress?: number;
  /** Passed to the hub: how long a connection may stay without joining a room (ms). */
  idleBeforeJoinMs?: number;
  /** The board games this host runs (all of them online: ALL_DUELS from @ourjong/duels). */
  duels?: Readonly<Partial<Record<DuelKind, DuelAdapter<unknown>>>>;
  /** The hidden-hand tables this host runs (all of them online: ALL_SEATS from @ourjong/seats). */
  seats?: Readonly<Partial<Record<SeatKind, SeatAdapter<unknown>>>>;
  now?: () => number;
}

/** Why `open` refused a connection: the WebSocket close code and reason to send. */
export const BUSY = { code: 1013, reason: "busy" } as const;

/** A connection silent this long is closed (clients ping every 15 s). */
export const SILENT_MS = 60_000;

export class WireGateway {
  private readonly sockets = new Map<string, { socket: WireSocket; address: string; limiter: RateLimiter; heardAt: number }>();
  private readonly perAddress = new Map<string, number>();
  private readonly hub: TableHub;
  private readonly maxConnections: number;
  private readonly maxPerAddress: number;
  private next = 1;
  private readonly now: () => number;

  constructor(rooms: RoomManager, options: GatewayOptions = {}) {
    this.maxConnections = options.maxConnections ?? 2000;
    this.maxPerAddress = options.maxPerAddress ?? 20;
    this.now = options.now ?? Date.now;
    const transport: HubTransport = {
      send: (id: string, event: ServerEvent, data: unknown) => this.send(id, encodeFrame(event, data)),
      close: (id: string) => this.kick(id),
    };
    this.hub = new TableHub(rooms, transport, {
      ...(options.idleBeforeJoinMs !== undefined ? { idleBeforeJoinMs: options.idleBeforeJoinMs } : {}),
      ...(options.now ? { now: options.now } : {}),
      ...(options.duels ? { duels: options.duels } : {}),
      ...(options.seats ? { seats: options.seats } : {}),
    });
  }

  get size(): number {
    return this.sockets.size;
  }

  /**
   * A new socket. Returns its id, or null when the server is full or this address has too many
   * connections already: then close the socket with BUSY and forget it.
   */
  open(socket: WireSocket, address = ""): string | null {
    if (this.sockets.size >= this.maxConnections) return null;
    const open = this.perAddress.get(address) ?? 0;
    // An unknown address ("") is one more address: it gets no way round the cap.
    if (this.maxPerAddress > 0 && open >= this.maxPerAddress) return null;
    const id = `w${this.next++}`;
    const now = this.now();
    this.sockets.set(id, { socket, address, limiter: new RateLimiter(undefined, undefined, undefined, undefined, now), heardAt: now });
    this.perAddress.set(address, open + 1);
    this.hub.open(id);
    return id;
  }

  /** One text frame from the socket. Anything that isn't a frame is ignored. */
  message(id: string, text: unknown): void {
    const entry = this.sockets.get(id);
    if (entry === undefined) return;
    const now = this.now();
    entry.heardAt = now;
    const verdict = entry.limiter.take(now);
    if (verdict === "kick") return this.kick(id);
    if (verdict === "drop") return;
    const frame = decodeFrame(text);
    if (frame === null) return;
    if (frame.e === "ping") {
      this.send(id, encodeFrame("pong"));
      return;
    }
    this.hub.message(id, frame.e, frame.d);
  }

  /** The socket closed (from either end). Safe to call more than once. */
  closed(id: string): void {
    const entry = this.sockets.get(id);
    if (entry === undefined) return;
    this.sockets.delete(id);
    const left = (this.perAddress.get(entry.address) ?? 1) - 1;
    if (left <= 0) this.perAddress.delete(entry.address);
    else this.perAddress.set(entry.address, left);
    this.hub.closed(id);
  }

  /** Clocks and bots: call a few times a second while anyone is connected. */
  tick(): void {
    const cutoff = this.now() - SILENT_MS;
    for (const [id, entry] of [...this.sockets]) if (entry.heardAt < cutoff) this.kick(id);
    this.hub.tick();
  }

  /** Clears board-game rooms everyone has left (mahjong rooms: RoomManager.prune). */
  prune(): void {
    this.hub.prune();
  }

  broadcastState(room: Room): void {
    this.hub.broadcastState(room);
  }

  private send(id: string, text: string): void {
    const entry = this.sockets.get(id);
    if (entry === undefined) return;
    try {
      entry.socket.send(text);
    } catch {
      // A socket that is going away; its close event cleans up.
    }
  }

  /** The hub cut a connection off (a flood, or nobody joined in time). */
  private kick(id: string): void {
    const entry = this.sockets.get(id);
    if (entry === undefined) return;
    try {
      entry.socket.close(1008, "closed by server");
    } catch {
      /* already closed */
    }
    this.closed(id);
  }
}
