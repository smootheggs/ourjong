import type { SeatAdapter, SeatKind } from "@ourjong/seats";
import { RoomError, normalizeRoomCode } from "./room.ts";
import { LIMITS, RateLimiter, parseJoinPayload } from "./protocol.ts";

/**
 * Tables with hidden hands over a network (card games, tiles, dice): rooms of up to N seats, the
 * host's choices, bots in the empty seats, and the one true game, of which each player only ever
 * receives their own view (@ourjong/seats: turned so they sit at 0, other hands face down).
 *
 * Seat 0 is the host, who starts the game when ready; every empty seat then gets a bot.
 */
export interface TableSeat {
  readonly playerId: string;
  readonly token: string;
  name: string;
  socketId: string | null;
  bot?: boolean;
  /**
   * When this seat's player dropped mid-game without leaving (a lost connection, a sleeping
   * tablet): a bot stands in once SEAT_GRACE_MS has passed, until they come back.
   */
  goneAt?: number;
}

export interface SeatRoom {
  readonly code: string;
  readonly kind: SeatKind;
  seats: TableSeat[];
  settings: { options: Readonly<Record<string, number>>; players: number };
  started: boolean;
  game: unknown;
  /** How many actions the game has taken (a client's action names the count it saw). */
  seq: number;
  botReadyAt: number;
  updatedAt: number;
}

export const SEAT_BOT_DELAY_MS = 750;
/** How long a dropped player's seat waits for them before a bot plays it (until they return). */
export const SEAT_GRACE_MS = 20_000;

/** A bot plays this seat now: it was handed over, or its player has been gone past the grace. */
export function standsIn(seat: TableSeat | undefined, now: number, graceMs = SEAT_GRACE_MS): boolean {
  if (!seat) return false;
  return !!seat.bot || (seat.socketId === null && seat.goneAt !== undefined && now - seat.goneAt >= graceMs);
}
const MAX_ROOMS = 500;
const ROOM_TTL_MS = 30 * 60 * 1000;
const ACTION = /^[a-z0-9~ ,;.+-]{1,800}$/i;

const randomHex = (bytes: number): string => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
const cleanName = (name: unknown, fallback: string): string => {
  if (typeof name !== "string") return fallback;
  const t = name.replace(/\s+/g, " ").trim().slice(0, 20);
  return t === "" ? fallback : t;
};
const BOT_NAMES = ["Ada", "Bo", "Cy", "Dee", "Eli", "Flo"];

export class SeatRooms {
  private readonly rooms = new Map<string, SeatRoom>();
  private readonly sessions = new Map<string, { code: string; playerId: string }>();
  private readonly adapters: Readonly<Partial<Record<SeatKind, SeatAdapter<unknown>>>>;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly botDelayMs: number;
  private readonly graceMs: number;

  constructor(
    adapters: Readonly<Partial<Record<SeatKind, SeatAdapter<unknown>>>>,
    options: { now?: () => number; random?: () => number; botDelayMs?: number; graceMs?: number } = {},
  ) {
    this.adapters = adapters;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? (() => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
    this.botDelayMs = options.botDelayMs ?? SEAT_BOT_DELAY_MS;
    this.graceMs = options.graceMs ?? SEAT_GRACE_MS;
  }

  nowMs(): number {
    return this.now();
  }

  sessionOf(socketId: string): { code: string; seat: number } | undefined {
    const s = this.sessions.get(socketId);
    const room = s ? this.rooms.get(s.code) : undefined;
    const seat = room ? room.seats.findIndex((x) => x.playerId === s!.playerId) : -1;
    return s && seat >= 0 ? { code: s.code, seat } : undefined;
  }

  getRoom(code: string): SeatRoom | undefined {
    return this.rooms.get(code);
  }

  adapterOf(room: SeatRoom): SeatAdapter<unknown> {
    return this.adapters[room.kind]!;
  }

  join(rawCode: unknown, kind: unknown, request: { socketId: string; name?: string; token?: string }): { room: SeatRoom; seat: number; replacedSocketId: string | null } {
    const code = normalizeRoomCode(rawCode);
    const adapter = typeof kind === "string" ? this.adapters[kind as SeatKind] : undefined;
    if (!adapter) throw new RoomError("bad_payload", "This host doesn't have that game");
    let room = this.rooms.get(code);
    if (room && room.kind !== adapter.kind) throw new RoomError("room_full", `Table ${code} is playing ${room.kind}`);
    if (!room) {
      if (this.rooms.size >= MAX_ROOMS) throw new RoomError("server_busy", "The server is full right now. Try again in a minute");
      room = {
        code,
        kind: adapter.kind,
        seats: [],
        settings: { options: adapter.options(undefined), players: adapter.seats.max },
        started: false,
        game: null,
        seq: 0,
        botReadyAt: 0,
        updatedAt: this.now(),
      };
      this.rooms.set(code, room);
    }
    const back = request.token ? room.seats.findIndex((s) => s.token === request.token) : -1;
    if (back >= 0) {
      const seat = room.seats[back]!;
      const replacedSocketId = seat.socketId !== null && seat.socketId !== request.socketId ? seat.socketId : null;
      if (replacedSocketId) this.sessions.delete(replacedSocketId);
      seat.socketId = request.socketId;
      // Back in their seat: whoever stood in (a bot after a drop, or after leaving) steps aside.
      seat.bot = false;
      delete seat.goneAt;
      if (request.name !== undefined) seat.name = cleanName(request.name, seat.name);
      this.sessions.set(request.socketId, { code, playerId: seat.playerId });
      room.updatedAt = this.now();
      return { room, seat: back, replacedSocketId };
    }
    if (room.started) throw new RoomError("room_full", "That table has started");
    if (room.seats.length >= room.settings.players) throw new RoomError("room_full", "That table is full");
    const seat: TableSeat = { playerId: randomHex(4), token: randomHex(24), name: cleanName(request.name, `Player ${room.seats.length + 1}`), socketId: request.socketId };
    room.seats.push(seat);
    this.sessions.set(request.socketId, { code, playerId: seat.playerId });
    room.updatedAt = this.now();
    return { room, seat: room.seats.length - 1, replacedSocketId: null };
  }

  /** A connection went: a seat before the start is freed; in a game a bot plays it until its player returns. */
  detach(socketId: string, leaving = false): SeatRoom | undefined {
    const at = this.sessionOf(socketId);
    this.sessions.delete(socketId);
    if (!at) return undefined;
    const room = this.rooms.get(at.code)!;
    room.updatedAt = this.now();
    if (!room.started) {
      room.seats.splice(at.seat, 1);
      if (room.seats.length === 0) this.rooms.delete(room.code);
      return room;
    }
    const seat = room.seats[at.seat]!;
    seat.socketId = null;
    // Leaving hands the seat to a bot at once; a dropped connection, after SEAT_GRACE_MS. Either
    // way the player takes it back by rejoining with their token. (A drop used to leave the seat
    // to no one, and every table waited on it for good.)
    if (leaving) seat.bot = true;
    else seat.goneAt = this.now();
    return room;
  }

  settle(socketId: string, patch: unknown): SeatRoom {
    const room = this.hostRoom(socketId);
    if (typeof patch !== "object" || patch === null) throw new RoomError("bad_payload", "Malformed settings");
    const p = patch as { options?: unknown; players?: unknown };
    const adapter = this.adapterOf(room);
    if (p.options !== undefined) room.settings = { ...room.settings, options: adapter.options(p.options) };
    if (p.players !== undefined) {
      if (
        typeof p.players !== "number" ||
        !Number.isInteger(p.players) ||
        p.players < adapter.seats.min ||
        p.players > adapter.seats.max ||
        p.players < room.seats.length ||
        (adapter.allowedPlayers && !adapter.allowedPlayers.includes(p.players))
      ) {
        throw new RoomError("bad_payload", "That many players doesn't fit this table");
      }
      room.settings = { ...room.settings, players: p.players };
    }
    room.updatedAt = this.now();
    return room;
  }

  /** The host starts: bots take the empty seats, and the game is dealt. */
  start(socketId: string): SeatRoom {
    const room = this.hostRoom(socketId);
    let n = 0;
    while (room.seats.length < room.settings.players) {
      room.seats.push({ playerId: randomHex(4), token: "", name: `${BOT_NAMES[n++ % BOT_NAMES.length]} (bot)`, socketId: null, bot: true });
    }
    this.deal(room);
    return room;
  }

  act(socketId: string, seq: unknown, action: unknown): SeatRoom {
    const at = this.sessionOf(socketId);
    const room = at ? this.rooms.get(at.code) : undefined;
    if (!at || !room) throw new RoomError("not_in_room", "Join a table first");
    if (!room.started) throw new RoomError("game_not_started", "The game hasn't started");
    if (typeof action !== "string" || !ACTION.test(action) || action.startsWith("~") || typeof seq !== "number" || !Number.isInteger(seq) || seq < 0 || seq > LIMITS.maxSeq) {
      throw new RoomError("bad_payload", "Malformed move");
    }
    if (seq !== room.seq) throw new RoomError("stale_action", "The table has moved on");
    if (!this.play(room, at.seat, action)) throw new RoomError("illegal_action", "That move isn't allowed here");
    return room;
  }

  /** After the game: the host deals a new one, same seats and choices. */
  again(socketId: string): SeatRoom {
    const at = this.sessionOf(socketId);
    const room = at ? this.rooms.get(at.code) : undefined;
    if (!at || !room) throw new RoomError("not_in_room", "Join a table first");
    if (at.seat !== 0) throw new RoomError("forbidden_action", "Only the host can do that");
    if (!room.started || !this.adapterOf(room).over(room.game)) throw new RoomError("forbidden_action", "The game isn't over yet");
    this.deal(room);
    return room;
  }

  /** The bots: one move per room per call, a beat apart. Returns the rooms that changed. */
  tick(): SeatRoom[] {
    const now = this.now();
    const changed: SeatRoom[] = [];
    for (const room of this.rooms.values()) {
      if (!room.started || now < room.botReadyAt) continue;
      // No one at the table: the bots wait too, so an empty table ages out (prune) instead of
      // playing itself, and keeping itself alive, for good.
      if (room.seats.every((s) => s.socketId === null)) continue;
      const adapter = this.adapterOf(room);
      const waiting = adapter.toAct(room.game);
      for (const seat of waiting) {
        if (!standsIn(room.seats[seat], now, this.graceMs)) continue;
        const level = (room.settings.options.level ?? 2) as 1 | 2 | 3;
        let action: string | null = null;
        try {
          action = adapter.bot(room.game, seat, level, this.random);
        } catch (error) {
          console.warn(`[seats ${room.code}] bot failed:`, error);
        }
        if (action && this.play(room, seat, action)) {
          changed.push(room);
          break;
        }
      }
    }
    return changed;
  }

  prune(ttlMs = ROOM_TTL_MS): number {
    const cutoff = this.now() - ttlMs;
    let n = 0;
    for (const room of [...this.rooms.values()]) {
      if (room.seats.every((s) => s.socketId === null) && room.updatedAt < cutoff) {
        this.rooms.delete(room.code);
        n++;
      }
    }
    return n;
  }

  snapshot(): { rooms: SeatRoom[] } {
    return { rooms: [...this.rooms.values()].map((r) => ({ ...r, seats: r.seats.map((s) => ({ ...s, socketId: null })) })) };
  }

  restore(snapshot: unknown): number {
    const rooms = (snapshot as { rooms?: unknown } | null)?.rooms;
    if (!Array.isArray(rooms)) return 0;
    let n = 0;
    for (const raw of rooms) {
      const room = raw as SeatRoom;
      if (typeof room?.code !== "string" || !this.adapters[room.kind] || this.rooms.has(room.code) || !Array.isArray(room.seats)) continue;
      // After a restart no one is connected: in a game, each player's grace starts now.
      const now = this.now();
      const seats = room.seats.map((s) => ({ ...s, socketId: null, ...(room.started && !s.bot && s.goneAt === undefined ? { goneAt: now } : {}) }));
      this.rooms.set(room.code, { ...room, seats, botReadyAt: now + this.botDelayMs, updatedAt: now });
      n++;
    }
    return n;
  }

  private hostRoom(socketId: string): SeatRoom {
    const at = this.sessionOf(socketId);
    const room = at ? this.rooms.get(at.code) : undefined;
    if (!at || !room) throw new RoomError("not_in_room", "Join a table first");
    if (at.seat !== 0) throw new RoomError("forbidden_action", "Only the host can do that");
    if (room.started) throw new RoomError("forbidden_action", "The game has started");
    return room;
  }

  private deal(room: SeatRoom): void {
    const adapter = this.adapterOf(room);
    room.game = adapter.newGame(room.settings.options, room.seats.length, this.random);
    room.started = true;
    room.seq++;
    room.botReadyAt = this.now() + this.botDelayMs;
    room.updatedAt = this.now();
  }

  private play(room: SeatRoom, seat: number, action: string): boolean {
    const adapter = this.adapterOf(room);
    if (!adapter.toAct(room.game).includes(seat)) return false;
    let next: unknown = null;
    try {
      next = adapter.act(room.game, seat, action, this.random);
    } catch {
      next = null;
    }
    if (next === null) return false;
    room.game = next;
    room.seq++;
    room.botReadyAt = Math.max(room.botReadyAt, this.now() + Math.max(this.botDelayMs, this.botDelayMs > 0 ? (adapter.pause?.(next) ?? 0) : 0));
    room.updatedAt = this.now();
    return true;
  }
}

/* ---------- What each player is sent ---------- */

export interface SeatStateMessage {
  readonly code: string;
  readonly kind: SeatKind;
  readonly yourSeat: number;
  /** Turned like the game: you first. */
  readonly seats: { name: string; connected: boolean; bot: boolean }[];
  readonly settings: SeatRoom["settings"];
  readonly started: boolean;
  /** The game as this seat may see it (null before the start). */
  readonly view: unknown;
  readonly seq: number;
  readonly over: boolean;
  readonly serverTime: number;
}

export function seatView(room: SeatRoom, adapter: SeatAdapter<unknown>, seat: number, serverTime: number): SeatStateMessage {
  const n = room.seats.length;
  const seats = room.seats.map((s) => {
    const bot = standsIn(s, serverTime);
    return { name: s.name, connected: s.socketId !== null || bot, bot };
  });
  return {
    code: room.code,
    kind: room.kind,
    yourSeat: seat,
    seats: room.started ? seats.map((_, i) => seats[(i + seat) % n]!) : seats,
    settings: room.settings,
    started: room.started,
    view: room.started ? adapter.view(room.game, seat) : null,
    seq: room.seq,
    over: room.started ? adapter.over(room.game) : false,
    serverTime,
  };
}

export const SEAT_EVENTS = ["seat_join", "seat_settings", "seat_start", "seat_act", "seat_again", "seat_leave"] as const;

export interface SeatTransport {
  send(connId: string, event: "seat_joined" | "seat_state" | "seat_error", data: unknown): void;
  close(connId: string): void;
}

const toError = (error: unknown) => (error instanceof RoomError ? { code: error.code, message: error.message } : { code: "server_error", message: "Something went wrong" });

export class SeatHub {
  readonly rooms: SeatRooms;
  private readonly transport: SeatTransport;
  private readonly limiters = new Map<string, RateLimiter>();

  constructor(rooms: SeatRooms, transport: SeatTransport) {
    this.rooms = rooms;
    this.transport = transport;
  }

  open(connId: string): void {
    this.limiters.set(connId, new RateLimiter());
  }

  closed(connId: string): void {
    this.limiters.delete(connId);
    const room = this.rooms.detach(connId);
    if (room && this.rooms.getRoom(room.code)) this.broadcast(room);
  }

  message(connId: string, event: string, payload: unknown): void {
    const limiter = this.limiters.get(connId);
    if (!limiter || !(SEAT_EVENTS as readonly string[]).includes(event)) return;
    const verdict = limiter.take(this.rooms.nowMs());
    if (verdict === "kick") return this.transport.close(connId);
    if (verdict === "drop") return;
    const body = typeof payload === "object" && payload !== null && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
    try {
      switch (event) {
        case "seat_join": {
          if (this.rooms.sessionOf(connId)) throw new RoomError("forbidden_action", "You are already at a table");
          const { game, ...rest } = body;
          const join = parseJoinPayload(rest);
          const result = this.rooms.join(join.code, game, { socketId: connId, ...(join.name !== undefined ? { name: join.name } : {}), ...(join.token !== undefined ? { token: join.token } : {}) });
          if (result.replacedSocketId) this.transport.send(result.replacedSocketId, "seat_error", { code: "replaced", message: "Another tab or device took over this seat." });
          this.transport.send(connId, "seat_joined", { code: result.room.code, seat: result.seat, token: result.room.seats[result.seat]!.token });
          return this.broadcast(result.room);
        }
        case "seat_settings":
          return this.broadcast(this.rooms.settle(connId, body));
        case "seat_start":
          return this.broadcast(this.rooms.start(connId));
        case "seat_act":
          return this.broadcast(this.rooms.act(connId, body.seq, body.action));
        case "seat_again":
          return this.broadcast(this.rooms.again(connId));
        case "seat_leave": {
          const room = this.rooms.detach(connId, true);
          if (room && this.rooms.getRoom(room.code)) this.broadcast(room);
          return;
        }
      }
    } catch (error) {
      if (!(error instanceof RoomError)) console.error("[seats] unexpected error:", error);
      this.transport.send(connId, "seat_error", toError(error));
      const at = this.rooms.sessionOf(connId);
      const room = at ? this.rooms.getRoom(at.code) : undefined;
      if (room && event !== "seat_join") this.transport.send(connId, "seat_state", seatView(room, this.rooms.adapterOf(room), at!.seat, this.rooms.nowMs()));
    }
  }

  tick(): void {
    try {
      for (const room of this.rooms.tick()) this.broadcast(room);
    } catch (error) {
      console.error("[seats] tick failed:", error);
    }
  }

  broadcast(room: SeatRoom): void {
    const now = this.rooms.nowMs();
    const adapter = this.rooms.adapterOf(room);
    room.seats.forEach((seat, i) => {
      if (seat.socketId) this.transport.send(seat.socketId, "seat_state", seatView(room, adapter, i, now));
    });
  }
}
