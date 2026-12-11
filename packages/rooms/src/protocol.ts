import { RoomError, TURN_TIME_OPTIONS_MS } from "./room.ts";
import type { RoomRules } from "./room.ts";
import type { SanitizedGameState } from "./sanitize.ts";

/**
 * The messages between a player's app and a room host, whichever carries them: Socket.io to the
 * online server (apps/server) or a WebSocket to a tablet hosting on the local network. Every
 * incoming payload is checked here, field by field, before the room ever sees it.
 */

/* ---------- The wire protocol ---------- */

export interface RoomSummary {
  code: string;
  started: boolean;
  /** The table's clocks (ms, 0 = no clock) and rules. The host picks them while the table is filling. */
  settings: { turnTimeMs: number; claimTimeMs: number; rules: RoomRules };
  /** Your own seat index; seat 0 is the host. Different for every recipient. */
  yourSeat: number;
  /** Public seating info only: no ids, no tokens. */
  seats: { seat: number; name: string; connected: boolean; bot: boolean }[];
}

/** A player's view of the game plus the server's clock, so clients can show deadlines correctly. */
export type GameStateMessage = SanitizedGameState & { serverTime: number };

export interface ClientToServerEvents {
  /** `{ code: "ABCD", name?: string, token?: string }`. A token reclaims your seat. */
  join_room: (payload: unknown) => void;
  /** Host only, before the game starts: fill the empty seats with bots and deal. `{ level?: 1|2|3 }` */
  start_now: (payload: unknown) => void;
  /** A game action (draw, discard, pass, claim, kong, win, or system round-advance). */
  player_action: (action: unknown) => void;
  /** Host only, before the game starts: `{ turnTimeMs?: 10000 | 15000 | 30000 | 0, rules?: "hk" | "tw" | "jp" }`. */
  update_settings: (payload: unknown) => void;
  leave_room: () => void;
  /** Quick chat: `{ emoji: "👋" }`, one of QUICK_EMOJIS. Sent on to the other players in the room. */
  chat_emoji: (payload: unknown) => void;
}

/** The only emoji the server relays. Anything else is refused, so chat can never carry text. */
export const QUICK_EMOJIS: readonly string[] = ["👋", "😅", "🀄", "😤", "🙏", "👏", "😂", "🤔"];

/** One emoji per sender in this window; extra taps are ignored. */
export const EMOJI_COOLDOWN_MS = 800;

export interface ServerToClientEvents {
  /** Sent to the joining socket only. `token` is a secret: keep it, never show it. */
  room_joined: (info: { code: string; playerId: string; token: string; seat: number }) => void;
  /** Sent to everyone in the room whenever seating changes. */
  room_update: (summary: RoomSummary) => void;
  /** This player's private view of the game; sent after every change. */
  game_state: (state: GameStateMessage) => void;
  join_error: (error: { code: string; message: string }) => void;
  /** Sent to the player whose action was rejected; nobody else hears about it. */
  action_error: (error: { code: string; message: string }) => void;
  /** Another tab or device took over this seat. */
  replaced: () => void;
  /** Someone else's quick-chat emoji. `seat` and `playerId` come from the server, never the sender. */
  chat_emoji: (message: { seat: number; playerId: string; emoji: string }) => void;
}

/** Every event a client may send: anything else is ignored before it is even parsed. */
export const CLIENT_EVENTS = ["join_room", "start_now", "player_action", "update_settings", "leave_room", "chat_emoji"] as const;
export type ClientEvent = (typeof CLIENT_EVENTS)[number];

/* ---------- Limits ---------- */

/** Hard caps on what a client may send. Anything over is rejected, not trimmed. */
export const LIMITS = {
  /** A room code is 4 letters; the slack allows stray spaces that normalizing removes. */
  codeChars: 8,
  /** Longer than this is refused outright; the room manager then shortens to 20. */
  nameChars: 64,
  tokenChars: 128,
  /** Tile ids are small and unique per game. */
  maxTileId: 1000,
  /** No game gets anywhere near this many actions. */
  maxSeq: 100_000,
  /** Most tiles any action names: a kong uses four. */
  maxTilesPerAction: 4,
  /** Messages per second per socket, with a burst of the same size. */
  messagesPerSecond: 5,
  /** Dropped messages in `abuseWindowMs` that get a socket disconnected. */
  maxDropsBeforeKick: 40,
  abuseWindowMs: 10_000,
  /** A socket that has not joined a room in this long is cut off. */
  idleBeforeJoinMs: 30_000,
} as const;

/* ---------- Rate limiting ---------- */

export type RateVerdict = "ok" | "drop" | "kick";

/**
 * A token bucket per socket: `rate` messages per second, with a burst of `burst`. A message that
 * finds the bucket empty is dropped; a socket that keeps hammering gets kicked. Cheap enough to
 * run on every message, and it never allocates.
 */
export class RateLimiter {
  private tokens: number;
  private last: number;
  private drops = 0;
  private windowStart: number;

  private readonly rate: number;
  private readonly burst: number;
  private readonly kickAfter: number;
  private readonly windowMs: number;

  constructor(
    rate: number = LIMITS.messagesPerSecond,
    burst: number = LIMITS.messagesPerSecond,
    kickAfter: number = LIMITS.maxDropsBeforeKick,
    windowMs: number = LIMITS.abuseWindowMs,
    now: number = Date.now(),
  ) {
    this.rate = rate;
    this.burst = burst;
    this.kickAfter = kickAfter;
    this.windowMs = windowMs;
    this.tokens = burst;
    this.last = now;
    this.windowStart = now;
  }

  take(now: number = Date.now()): RateVerdict {
    const elapsed = Math.max(0, now - this.last);
    this.last = now;
    this.tokens = Math.min(this.burst, this.tokens + (elapsed * this.rate) / 1000);

    if (this.tokens >= 1) {
      this.tokens -= 1;
      return "ok";
    }

    if (now - this.windowStart > this.windowMs) {
      this.windowStart = now;
      this.drops = 0;
    }
    this.drops += 1;
    return this.drops >= this.kickAfter ? "kick" : "drop";
  }
}

/* ---------- Payload validation ---------- */

const bad = (message: string): RoomError => new RoomError("bad_payload", message);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

const TOKEN = /^[A-Za-z0-9_-]+$/;
const CODE = /^[A-Za-z ]+$/;

export interface JoinPayload {
  code: string;
  name?: string;
  token?: string;
}

/** `join_room`: a code, and optionally a name and a reconnect token. Nothing else gets through. */
export function parseJoinPayload(payload: unknown): JoinPayload {
  if (!isPlainObject(payload)) throw bad("Malformed join request");
  for (const key of Object.keys(payload)) {
    if (key !== "code" && key !== "name" && key !== "token") throw bad("Malformed join request");
  }

  const { code, name, token } = payload;
  if (typeof code !== "string" || code.length > LIMITS.codeChars || !CODE.test(code)) {
    throw bad("A room code is four letters, like ABCD");
  }

  const out: JoinPayload = { code };

  if (name !== undefined) {
    if (typeof name !== "string" || name.length > LIMITS.nameChars) throw bad("That name is too long");
    // Drop control, zero-width and bidi-override characters: they can spoof other players' names.
    out.name = name.normalize("NFC").replace(/\p{C}/gu, "");
  }

  if (token !== undefined) {
    if (typeof token !== "string" || token.length > LIMITS.tokenChars || !TOKEN.test(token)) {
      throw bad("Malformed token");
    }
    out.token = token;
  }
  return out;
}

export interface SettingsPayload {
  turnTimeMs?: number;
  rules?: RoomRules;
}

const RULES: readonly RoomRules[] = ["hk", "tw", "jp"];

/**
 * `update_settings`: the turn time (one of the menu's) and/or the rules. The claim time is not
 * the client's to choose; the host derives it from the turn time.
 */
export function parseSettingsPayload(payload: unknown): SettingsPayload {
  if (!isPlainObject(payload)) throw bad("Malformed settings");
  const keys = Object.keys(payload);
  if (keys.length === 0 || keys.some((key) => key !== "turnTimeMs" && key !== "rules")) throw bad("Malformed settings");
  const out: SettingsPayload = {};
  if ("turnTimeMs" in payload) {
    const { turnTimeMs } = payload;
    if (typeof turnTimeMs !== "number" || !TURN_TIME_OPTIONS_MS.includes(turnTimeMs)) {
      throw bad("That turn time is not one of the options");
    }
    out.turnTimeMs = turnTimeMs;
  }
  if ("rules" in payload) {
    const rules = RULES.find((r) => r === payload.rules);
    if (rules === undefined) throw bad("Those rules are not one of the options");
    out.rules = rules;
  }
  return out;
}

/** `start_now`: how strong the bots in the empty seats play (Novice 1 to Expert 3, default 2). */
export function parseStartPayload(payload: unknown): { level: 1 | 2 | 3 } {
  if (payload === undefined || payload === null) return { level: 2 };
  if (!isPlainObject(payload) || Object.keys(payload).some((key) => key !== "level")) throw bad("Malformed start");
  if (payload.level === undefined) return { level: 2 };
  if (payload.level !== 1 && payload.level !== 2 && payload.level !== 3) throw bad("Malformed start");
  return { level: payload.level };
}

const tileRef = (value: unknown): { id: number } => {
  if (!isPlainObject(value) || !isInt(value.id, 0, LIMITS.maxTileId)) throw bad("Malformed tile");
  return { id: value.id };
};

const tileRefs = (value: unknown, min: number): { id: number }[] => {
  if (!Array.isArray(value) || value.length < min || value.length > LIMITS.maxTilesPerAction) {
    throw bad("Malformed tile list");
  }
  return value.map(tileRef);
};

const CLAIM_KINDS = ["chow", "pung", "kong", "win"] as const;

/**
 * `player_action`: checks every field a client may send and returns a brand-new object holding
 * only those fields (tiles reduced to their ids). Whatever else the client attached is gone
 * before the room manager ever sees it, and the room manager still checks the move against the
 * real game.
 */
export function parseActionPayload(raw: unknown): Record<string, unknown> {
  if (!isPlainObject(raw) || typeof raw.type !== "string") throw bad("Malformed action");
  const { type } = raw;
  if (!isInt(raw.seq, 0, LIMITS.maxSeq)) throw bad("Malformed action");
  const seq = raw.seq;

  if (type === "system") {
    if (raw.event !== "round-advance") throw bad("That system event is not allowed");
    return { type, seq, event: "round-advance" };
  }

  if (!isInt(raw.seat, 0, 3)) throw bad("Malformed action");
  const base = { type, seq, seat: raw.seat };

  switch (type) {
    case "draw":
    case "pass":
      return base;

    case "discard":
      return { ...base, tile: tileRef(raw.tile) };

    case "claim": {
      const payload = raw.payload;
      if (!isPlainObject(payload)) throw bad("Malformed claim");
      const kind = CLAIM_KINDS.find((k) => k === payload.kind);
      if (kind === undefined) throw bad("Malformed claim");
      // A win claim names no tiles; the others name the ones from your hand.
      const usingTiles = payload.usingTiles === undefined ? [] : tileRefs(payload.usingTiles, 0);
      return { ...base, payload: { kind, usingTiles } };
    }

    case "kong": {
      if (raw.variant !== "concealed" && raw.variant !== "added") throw bad("Malformed kong");
      return { ...base, variant: raw.variant, tiles: tileRefs(raw.tiles, 1) };
    }

    case "win":
      if (raw.method !== "self-draw") throw bad("Malformed win");
      return { ...base, method: "self-draw" };

    case "declare": {
      // Riichi only: the tile it is declared on.
      if (raw.declaration !== "riichi") throw bad("That declaration is not allowed");
      const payload = raw.payload;
      if (!isPlainObject(payload) || !isInt(payload.tileId, 0, LIMITS.maxTileId)) throw bad("Malformed riichi");
      return { ...base, declaration: "riichi", payload: { tileId: payload.tileId } };
    }

    default:
      throw bad("That action is not allowed");
  }
}

