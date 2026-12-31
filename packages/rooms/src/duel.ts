import { applyAction, otherSide } from "@ourjong/duels";
import type { DuelAction, DuelAdapter, DuelEnding, DuelKind, DuelOptions, Side } from "@ourjong/duels";
import { RoomError, normalizeRoomCode } from "./room.ts";
import { LIMITS, RateLimiter, parseJoinPayload } from "./protocol.ts";

/**
 * Two-player board games over a network (chess, go, xiangqi, shogi, othello, checkers): rooms of
 * two seats, the host's choices, the list of moves, the clocks and the offers between the
 * players. Each game's rules come from its adapter (@ourjong/duels), so a move is accepted only
 * if that game allows it; both players replay the same list with the same adapter.
 *
 * Seat 0 is the host. The game starts when the host presses Start with both seats taken. A seat
 * comes back with its secret token after a dropped connection, even mid-game.
 */

export type DuelClockChoice = "none" | "5+0" | "10+5" | "15+10";
export const DUEL_CLOCKS: Readonly<Record<DuelClockChoice, { minutes: number; increment: number }>> = {
  none: { minutes: 0, increment: 0 },
  "5+0": { minutes: 5, increment: 0 },
  "10+5": { minutes: 10, increment: 5 },
  "15+10": { minutes: 15, increment: 10 },
};

export interface DuelSettings {
  /** The host plays the side that moves first, second, or one picked at random at the start. */
  readonly hostSide: "first" | "second" | "random";
  readonly clock: DuelClockChoice;
  readonly options: DuelOptions;
}

export interface DuelSeat {
  readonly playerId: string;
  readonly token: string;
  name: string;
  socketId: string | null;
}

/** Remaining time as of `since` (server ms); the side on `running` is losing time since then. */
export interface DuelClock {
  remaining: Record<Side, number>;
  running: Side | null;
  since: number;
  readonly increment: number;
}

export type DuelOfferKind = "draw" | "rematch";

export interface DuelRoom {
  readonly code: string;
  readonly kind: DuelKind;
  seats: DuelSeat[];
  settings: DuelSettings;
  started: boolean;
  /** The side each seat plays, once started. */
  sides: [Side, Side] | null;
  /** The options this game was started with. */
  options: DuelOptions;
  actions: DuelAction[];
  /** The adapter's state after `actions`. */
  game: unknown;
  clock: DuelClock | null;
  offer: { kind: DuelOfferKind; from: number } | null;
  /** Games finished in this room: each seat's wins. */
  score: [number, number];
  updatedAt: number;
}

const MAX_ROOMS = 500;
const ROOM_TTL_MS = 30 * 60 * 1000;
const ACTION = /^[A-Za-z0-9*+ x-]{1,24}$/;

const randomHex = (bytes: number): string => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
const cleanName = (name: unknown, fallback: string): string => {
  if (typeof name !== "string") return fallback;
  const t = name.replace(/\s+/g, " ").trim().slice(0, 20);
  return t === "" ? fallback : t;
};

export class DuelRooms {
  private readonly rooms = new Map<string, DuelRoom>();
  private readonly sessions = new Map<string, { code: string; seat: number }>();
  private readonly adapters: Readonly<Partial<Record<DuelKind, DuelAdapter<unknown>>>>;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(adapters: Readonly<Partial<Record<DuelKind, DuelAdapter<unknown>>>>, options: { now?: () => number; random?: () => number } = {}) {
    this.adapters = adapters;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? (() => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
  }

  nowMs(): number {
    return this.now();
  }

  sessionOf(socketId: string): { code: string; seat: number } | undefined {
    return this.sessions.get(socketId);
  }

  getRoom(code: string): DuelRoom | undefined {
    return this.rooms.get(code);
  }

  adapterOf(room: DuelRoom): DuelAdapter<unknown> {
    return this.adapters[room.kind]!;
  }

  /** Joins (opening the room if the code is new) or takes a seat back with its token. */
  join(rawCode: unknown, kind: unknown, request: { socketId: string; name?: string; token?: string }): { room: DuelRoom; seat: number; replacedSocketId: string | null } {
    const code = normalizeRoomCode(rawCode);
    const adapter = typeof kind === "string" ? this.adapters[kind as DuelKind] : undefined;
    if (!adapter) throw new RoomError("bad_payload", "This host doesn't have that game");
    let room = this.rooms.get(code);
    if (room && room.kind !== adapter.kind) throw new RoomError("room_full", `Table ${code} is playing ${room.kind}`);
    if (room === undefined) {
      if (this.rooms.size >= MAX_ROOMS) throw new RoomError("server_busy", "The server is full right now. Try again in a minute");
      room = {
        code,
        kind: adapter.kind,
        seats: [],
        settings: { hostSide: "first", clock: "none", options: adapter.options(undefined) },
        started: false,
        sides: null,
        options: adapter.options(undefined),
        actions: [],
        game: adapter.newGame(adapter.options(undefined)),
        clock: null,
        offer: null,
        score: [0, 0],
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
      if (request.name !== undefined) seat.name = cleanName(request.name, seat.name);
      this.sessions.set(request.socketId, { code, seat: back });
      room.updatedAt = this.now();
      return { room, seat: back, replacedSocketId };
    }
    if (room.seats.length >= 2) throw new RoomError("room_full", "That table already has two players");
    const index = room.seats.length;
    room.seats.push({ playerId: randomHex(4), token: randomHex(24), name: cleanName(request.name, index === 0 ? "Host" : "Guest"), socketId: request.socketId });
    this.sessions.set(request.socketId, { code, seat: index });
    room.updatedAt = this.now();
    return { room, seat: index, replacedSocketId: null };
  }

  /** A connection went: a seat before the start is freed, a seat in a game kept for a return. */
  detach(socketId: string, leaving = false): DuelRoom | undefined {
    const session = this.sessions.get(socketId);
    if (!session) return undefined;
    this.sessions.delete(socketId);
    const room = this.rooms.get(session.code);
    if (!room) return undefined;
    room.updatedAt = this.now();
    if (!room.started || leaving) {
      if (!room.started) {
        room.seats.splice(session.seat, 1);
        // Seats move up: tell the sessions.
        room.seats.forEach((seat, i) => {
          if (seat.socketId) this.sessions.set(seat.socketId, { code: room.code, seat: i });
        });
        if (room.seats.length === 0) this.rooms.delete(room.code);
        return room;
      }
      // Leaving a game for good resigns it.
      if (room.sides && room.seats[session.seat]) this.play(room, room.sides[session.seat]!, "!resign");
    }
    const seat = room.seats[session.seat];
    if (seat) seat.socketId = null;
    return room;
  }

  /** The host's choices, before the start. */
  settle(socketId: string, patch: unknown): DuelRoom {
    const room = this.hostRoom(socketId);
    if (typeof patch !== "object" || patch === null) throw new RoomError("bad_payload", "Malformed settings");
    const p = patch as Record<string, unknown>;
    let settings = room.settings;
    if (p.hostSide !== undefined) {
      if (p.hostSide !== "first" && p.hostSide !== "second" && p.hostSide !== "random") throw new RoomError("bad_payload", "Pick first, second or random");
      settings = { ...settings, hostSide: p.hostSide };
    }
    if (p.clock !== undefined) {
      if (typeof p.clock !== "string" || !(p.clock in DUEL_CLOCKS)) throw new RoomError("bad_payload", "That clock is not one of the options");
      settings = { ...settings, clock: p.clock as DuelClockChoice };
    }
    if (p.options !== undefined) settings = { ...settings, options: this.adapterOf(room).options(p.options) };
    room.settings = settings;
    room.updatedAt = this.now();
    return room;
  }

  /** The host starts once both seats are taken. */
  start(socketId: string): DuelRoom {
    const room = this.hostRoom(socketId);
    if (room.seats.length < 2) throw new RoomError("game_not_started", "Waiting for a second player");
    const adapter = this.adapterOf(room);
    const hostFirst = room.settings.hostSide === "first" || (room.settings.hostSide === "random" && this.random() < 0.5);
    this.deal(room, hostFirst ? adapter.first : otherSide(adapter.first));
    return room;
  }

  /** A move (or Go's counting marks), checked against the game's rules. */
  act(socketId: string, seq: unknown, action: unknown): DuelRoom {
    const { room, seat } = this.seated(socketId);
    if (typeof action !== "string" || !ACTION.test(action) || typeof seq !== "number" || !Number.isInteger(seq) || seq < 0 || seq > LIMITS.maxSeq) {
      throw new RoomError("bad_payload", "Malformed move");
    }
    if (seq !== room.actions.length) throw new RoomError("stale_action", "The board has moved on");
    if (!this.play(room, room.sides![seat]!, action)) throw new RoomError("illegal_action", "That move isn't allowed here");
    return room;
  }

  resign(socketId: string): DuelRoom {
    const { room, seat } = this.seated(socketId);
    if (!this.play(room, room.sides![seat]!, "!resign")) throw new RoomError("illegal_action", "The game is already over");
    return room;
  }

  /** Offer a draw (during the game) or a rematch (after it). */
  offer(socketId: string, kind: unknown): DuelRoom {
    const { room, seat } = this.seated(socketId);
    const adapter = this.adapterOf(room);
    const over = adapter.ending(room.game) !== null;
    if (kind === "draw") {
      if (over || adapter.noDraws) throw new RoomError("forbidden_action", "No draw offers here");
    } else if (kind === "rematch") {
      if (!over) throw new RoomError("forbidden_action", "The game isn't over yet");
    } else throw new RoomError("bad_payload", "Malformed offer");
    // Two players asking for the same thing is a yes.
    if (room.offer && room.offer.kind === kind && room.offer.from !== seat) return this.accept(room);
    room.offer = { kind, from: seat };
    room.updatedAt = this.now();
    return room;
  }

  answer(socketId: string, accept: unknown): DuelRoom {
    const { room, seat } = this.seated(socketId);
    if (!room.offer || room.offer.from === seat) throw new RoomError("forbidden_action", "There is nothing to answer");
    if (accept === true) return this.accept(room);
    room.offer = null;
    room.updatedAt = this.now();
    return room;
  }

  /** Flags that fell. Returns the rooms whose game changed. */
  tick(): DuelRoom[] {
    const now = this.now();
    const changed: DuelRoom[] = [];
    for (const room of this.rooms.values()) {
      const c = room.clock;
      if (!room.started || !c || !c.running) continue;
      if (c.remaining[c.running] - (now - c.since) <= 0) {
        const side = c.running;
        c.remaining[side] = 0;
        c.since = now;
        this.play(room, side, "!time");
        changed.push(room);
      }
    }
    return changed;
  }

  /** The rooms as plain JSON, for carrying on after the host's page restarts (see RoomManager). */
  snapshot(): { rooms: Omit<DuelRoom, "game">[] } {
    return {
      rooms: [...this.rooms.values()].map(({ game: _game, ...room }) => ({ ...room, seats: room.seats.map((s) => ({ ...s, socketId: null })) })),
    };
  }

  /**
   * Takes back a snapshot: each game is replayed from its moves. A clock that was running starts
   * again from now, so the time the host was away isn't charged to anyone.
   */
  restore(snapshot: unknown): number {
    const rooms = (snapshot as { rooms?: unknown } | null)?.rooms;
    if (!Array.isArray(rooms)) return 0;
    let n = 0;
    for (const raw of rooms) {
      const room = raw as DuelRoom;
      const adapter = typeof room?.kind === "string" ? this.adapters[room.kind] : undefined;
      if (!adapter || typeof room.code !== "string" || this.rooms.has(room.code) || !Array.isArray(room.seats) || !Array.isArray(room.actions)) continue;
      let game = adapter.newGame(room.options ?? {});
      const actions: DuelAction[] = [];
      for (const a of room.actions) {
        const next = a && (a.side === "w" || a.side === "b") && typeof a.action === "string" ? applyAction(adapter, game, a.side, a.action) : null;
        if (next === null) break;
        game = next;
        actions.push({ side: a.side, action: a.action });
      }
      const clock = room.clock ? { ...room.clock, remaining: { ...room.clock.remaining }, since: this.now() } : null;
      this.rooms.set(room.code, { ...room, seats: room.seats.map((s) => ({ ...s, socketId: null })), actions, game, clock, updatedAt: this.now() });
      n++;
    }
    return n;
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

  /* ---------- internals ---------- */

  private hostRoom(socketId: string): DuelRoom {
    const session = this.sessions.get(socketId);
    const room = session ? this.rooms.get(session.code) : undefined;
    if (!session || !room) throw new RoomError("not_in_room", "Join a table first");
    if (session.seat !== 0) throw new RoomError("forbidden_action", "Only the host can do that");
    if (room.started) throw new RoomError("forbidden_action", "The game has started");
    return room;
  }

  private seated(socketId: string): { room: DuelRoom; seat: number } {
    const session = this.sessions.get(socketId);
    const room = session ? this.rooms.get(session.code) : undefined;
    if (!session || !room) throw new RoomError("not_in_room", "Join a table first");
    if (!room.started || !room.sides) throw new RoomError("game_not_started", "The game hasn't started");
    return { room, seat: session.seat };
  }

  private deal(room: DuelRoom, hostSide: Side): void {
    const adapter = this.adapterOf(room);
    const clock = DUEL_CLOCKS[room.settings.clock];
    room.started = true;
    room.sides = [hostSide, otherSide(hostSide)];
    room.options = room.settings.options;
    room.actions = [];
    room.game = adapter.newGame(room.options);
    room.clock = clock.minutes > 0 ? { remaining: { w: clock.minutes * 60_000, b: clock.minutes * 60_000 }, running: null, since: this.now(), increment: clock.increment * 1000 } : null;
    room.offer = null;
    room.updatedAt = this.now();
    this.autoPlay(room);
  }

  /** The steps the host takes by itself (backgammon's dice), until none is due. */
  private autoPlay(room: DuelRoom): void {
    const adapter = this.adapterOf(room);
    if (!adapter.auto) return;
    for (let i = 0; i < 16; i++) {
      const next = adapter.auto(room.game, this.random);
      if (!next || !this.play(room, next.side, next.action, true)) return;
    }
  }

  private accept(room: DuelRoom): DuelRoom {
    const offer = room.offer!;
    room.offer = null;
    if (offer.kind === "draw") this.play(room, room.sides![offer.from]!, "!draw");
    // A rematch swaps sides.
    else this.deal(room, otherSide(room.sides![0]));
    room.updatedAt = this.now();
    return room;
  }

  /** Runs one action through the rules, the clock and the score. False if it doesn't apply. */
  private play(room: DuelRoom, side: Side, action: string, auto = false): boolean {
    const adapter = this.adapterOf(room);
    const next = applyAction(adapter, room.game, side, action);
    if (next === null) return false;
    const now = this.now();
    room.game = next;
    room.actions.push({ side, action });
    // Any move answers an open draw offer with a no.
    if (room.offer?.kind === "draw" && !action.startsWith("!")) room.offer = null;
    const c = room.clock;
    if (c) {
      const toAct = adapter.toAct(next);
      const running = toAct === "w" || toAct === "b" ? toAct : null;
      if (c.running) {
        c.remaining[c.running] = Math.max(0, c.remaining[c.running] - (now - c.since));
        // The increment comes when a turn ends (not for a roll of the dice, or a resignation).
        if (c.running === side && running !== side && !action.startsWith("!")) c.remaining[side] += c.increment;
      }
      c.running = running;
      c.since = now;
    }
    const ending: DuelEnding | null = adapter.ending(next);
    if (ending && ending.winner !== null && room.sides) {
      const winnerSeat = room.sides.indexOf(ending.winner);
      if (winnerSeat >= 0) room.score[winnerSeat] = (room.score[winnerSeat] ?? 0) + 1;
    }
    room.updatedAt = now;
    if (!auto) this.autoPlay(room);
    return true;
  }
}

/* ---------- What each player is sent ---------- */

export interface DuelStateMessage {
  readonly code: string;
  readonly kind: DuelKind;
  readonly yourSeat: number;
  readonly seats: { name: string; connected: boolean }[];
  readonly settings: DuelSettings;
  readonly started: boolean;
  readonly sides: [Side, Side] | null;
  readonly options: DuelOptions;
  readonly actions: DuelAction[];
  readonly clock: { remaining: Record<Side, number>; running: Side | null; since: number } | null;
  readonly offer: { kind: DuelOfferKind; from: number } | null;
  readonly score: [number, number];
  /** The host's clock when this was sent (clock times are on it). */
  readonly serverTime: number;
}

export function duelView(room: DuelRoom, seat: number, serverTime: number): DuelStateMessage {
  return {
    code: room.code,
    kind: room.kind,
    yourSeat: seat,
    seats: room.seats.map((s) => ({ name: s.name, connected: s.socketId !== null })),
    settings: room.settings,
    started: room.started,
    sides: room.sides,
    options: room.options,
    actions: room.actions,
    clock: room.clock ? { remaining: { ...room.clock.remaining }, running: room.clock.running, since: room.clock.since } : null,
    offer: room.offer,
    score: room.score,
    serverTime,
  };
}

/* ---------- The duel side of a room host ---------- */

/** Client events of duel rooms; everything a duel client sends starts with "duel_". */
export const DUEL_EVENTS = ["duel_join", "duel_settings", "duel_start", "duel_act", "duel_offer", "duel_answer", "duel_resign", "duel_leave"] as const;

export interface DuelTransport {
  send(connId: string, event: "duel_joined" | "duel_state" | "duel_error", data: unknown): void;
  close(connId: string): void;
}

const toError = (error: unknown) => (error instanceof RoomError ? { code: error.code, message: error.message } : { code: "server_error", message: "Something went wrong" });

export class DuelHub {
  readonly rooms: DuelRooms;
  private readonly transport: DuelTransport;
  private readonly limiters = new Map<string, RateLimiter>();

  constructor(rooms: DuelRooms, transport: DuelTransport) {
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
    if (!limiter || !(DUEL_EVENTS as readonly string[]).includes(event)) return;
    const verdict = limiter.take(this.rooms.nowMs());
    if (verdict === "kick") return this.transport.close(connId);
    if (verdict === "drop") return;
    const body = typeof payload === "object" && payload !== null && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
    try {
      switch (event) {
        case "duel_join": {
          if (this.rooms.sessionOf(connId)) throw new RoomError("forbidden_action", "You are already at a table");
          const { game, ...rest } = body;
          const join = parseJoinPayload(rest);
          const result = this.rooms.join(join.code, game, { socketId: connId, ...(join.name !== undefined ? { name: join.name } : {}), ...(join.token !== undefined ? { token: join.token } : {}) });
          if (result.replacedSocketId) this.transport.send(result.replacedSocketId, "duel_error", { code: "replaced", message: "Another tab or device took over this seat." });
          const seat = result.room.seats[result.seat]!;
          this.transport.send(connId, "duel_joined", { code: result.room.code, seat: result.seat, token: seat.token });
          return this.broadcast(result.room);
        }
        case "duel_settings":
          return this.broadcast(this.rooms.settle(connId, body));
        case "duel_start":
          return this.broadcast(this.rooms.start(connId));
        case "duel_act":
          return this.broadcast(this.rooms.act(connId, body.seq, body.action));
        case "duel_offer":
          return this.broadcast(this.rooms.offer(connId, body.kind));
        case "duel_answer":
          return this.broadcast(this.rooms.answer(connId, body.accept));
        case "duel_resign":
          return this.broadcast(this.rooms.resign(connId));
        case "duel_leave": {
          const room = this.rooms.detach(connId, true);
          if (room && this.rooms.getRoom(room.code)) this.broadcast(room);
          return;
        }
      }
    } catch (error) {
      if (!(error instanceof RoomError)) console.error("[duel] unexpected error:", error);
      this.transport.send(connId, "duel_error", toError(error));
      // A refused move: send the true state back, so the board undoes it.
      const session = this.rooms.sessionOf(connId);
      const room = session ? this.rooms.getRoom(session.code) : undefined;
      if (room && event !== "duel_join") this.transport.send(connId, "duel_state", duelView(room, session!.seat, this.rooms.nowMs()));
    }
  }

  tick(): void {
    try {
      for (const room of this.rooms.tick()) this.broadcast(room);
    } catch (error) {
      console.error("[duel] tick failed:", error);
    }
  }

  broadcast(room: DuelRoom): void {
    const now = this.rooms.nowMs();
    room.seats.forEach((seat, i) => {
      if (seat.socketId) this.transport.send(seat.socketId, "duel_state", duelView(room, i, now));
    });
  }
}
