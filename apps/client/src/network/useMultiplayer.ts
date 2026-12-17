import { useCallback, useEffect, useRef, useState } from "react";
import { loopbackLink, webSocketLink } from "./links";
import { roomSocketUrl } from "./server";
import { appCanJoin, appSocket } from "./appSocket";
import type { RoomLink } from "./links";
import { lanHost } from "./lanHost";
import type { DrawAction, GameAction, GameState, KongAction, Meld, Player, SeatIndex, Tile, Wall } from "@ourjong/engine";

/**
 * Play together: one link to a room host, the lobby it feeds, and the game it plays. The host is
 * the online game server, or a tablet on the same Wi-Fi (see links.ts and lanHost.ts); the room
 * protocol is the same either way (@ourjong/rooms).
 *
 * The server never sends hidden information. Where a tile is secret (opponents' hands, the
 * wall, other players' concealed kongs) it sends the string "hidden". This hook turns the
 * server's view back into a normal engine `GameState`, filling each hidden slot with a
 * placeholder tile whose id is NEGATIVE. Real tiles always have ids >= 0, so the table can tell
 * them apart and draw a back. Everything else in the state is the real thing.
 *
 * Identity: after joining, the host gives this tab a secret token. It is kept in
 * sessionStorage (one per browser tab, so two tabs make two players) and replayed on every
 * reconnect, which hands the same seat back, even in the middle of a game.
 */

/** Where to play: the online server, a tablet on this Wi-Fi (as a guest), or hosting here. */
export type NetTarget = { readonly kind: "online"; readonly url: string } | { readonly kind: "lan-guest"; readonly url: string } | { readonly kind: "lan-host" };

const SESSION_KEY = "ourjong.session";
const sessionKeyOf = (target: NetTarget) => `${SESSION_KEY}.${target.kind}`;

/** A link to wherever `target` is (used by every Play Together table). */
export function linkTo(target: NetTarget): RoomLink {
  if (target.kind === "online") return webSocketLink(roomSocketUrl(target.url));
  // Inside the app the page can't open ws:// itself (its pages are https): the app carries it.
  if (target.kind === "lan-guest") return appCanJoin() ? webSocketLink(target.url, appSocket) : webSocketLink(target.url);
  return loopbackLink(lanHost);
}

/* ---------- What the server sends (mirrors apps/server/src/socket.ts) ---------- */

export interface RoomSummary {
  code: string;
  /** True once the fourth player has joined and the game is running. */
  started: boolean;
  /** Public seating only. */
  seats: { seat: number; name: string; connected: boolean; bot?: boolean }[];
  /** Clocks and rules the host picked. 0 means no limit. The host derives the claim time. */
  settings: { turnTimeMs: number; claimTimeMs: number; rules?: "hk" | "tw" | "jp" };
  /** The seat of the tab this was sent to. Seat 0 is the host. Null for a spectator. */
  yourSeat: number | null;
}

/** The turn times the host can choose from (0 = Infinite). Mirrors the server's menu. */
export const TURN_TIME_OPTIONS_MS = [10_000, 15_000, 30_000, 0] as const;

type WireTile = Tile | "hidden";
type WireMeld = Omit<Meld, "tiles"> & { tiles: WireTile[] };
type WirePlayer = Omit<Player, "hand" | "drawnTile" | "melds"> & {
  hand: WireTile[];
  drawnTile: WireTile | null;
  melds: WireMeld[];
};
type WireWall = Omit<Wall, "liveTiles" | "deadWall"> & {
  liveTiles: "hidden"[];
  deadWall: "hidden"[];
};
type WireAction = GameAction | (Omit<DrawAction, "tile"> & { tile: WireTile }) | (Omit<KongAction, "tiles"> & { tiles: WireTile[] });

export type WireGameState = Omit<GameState, "players" | "wall" | "history" | "random"> & {
  /** The server's clock (epoch ms) when it sent this; deadlines are on that clock. */
  serverTime?: number;
  viewer: { playerId: string; seat: SeatIndex | null };
  players: WirePlayer[];
  wall: WireWall;
  history: WireAction[];
};

/* ---------- Hidden tiles -> placeholders ---------- */

const placeholder = (id: number): Tile => ({
  id,
  face: { kind: "wind", wind: "east" },
  copy: 0,
});

/** Stable negative ids, so React keys don't change from one update to the next. */
const handSlotId = (seat: number, index: number) => -(1 + seat * 1000 + index);
const drawnSlotId = (seat: number) => -(1 + seat * 1000 + 900);
const meldSlotId = (seat: number, meld: number, index: number) => -(1 + seat * 1000 + 400 + meld * 10 + index);
const wallSlotId = (index: number) => -(10_000 + index);
const historySlotId = (action: number, index: number) => -(20_000 + action * 10 + index);

const unhide = (tile: WireTile, id: number): Tile => (tile === "hidden" ? placeholder(id) : tile);

function unwireAction(action: WireAction, index: number): GameAction {
  if (action.type === "draw") {
    return { ...action, tile: unhide(action.tile, historySlotId(index, 0)) } as GameAction;
  }
  if (action.type === "kong") {
    return {
      ...action,
      tiles: action.tiles.map((tile, i) => unhide(tile, historySlotId(index, i))),
    } as GameAction;
  }
  return action;
}

/** The server's view as an engine GameState the table can draw. */
export function unwireState(view: WireGameState): GameState {
  return {
    id: view.id,
    rules: view.rules,
    round: view.round,
    phase: view.phase,
    currentTurn: view.currentTurn,
    lastDiscard: view.lastDiscard,
    extensions: view.extensions,
    // The shuffle seed never leaves the server.
    random: { seed: "" },
    players: view.players.map((p): Player => ({
      ...p,
      hand: p.hand.map((tile, i) => unhide(tile, handSlotId(p.seat, i))),
      drawnTile: p.drawnTile === null ? null : unhide(p.drawnTile, drawnSlotId(p.seat)),
      melds: p.melds.map((meld, mi) => ({
        ...meld,
        tiles: meld.tiles.map((tile, ti) => unhide(tile, meldSlotId(p.seat, mi, ti))),
      })),
    })),
    wall: {
      ...view.wall,
      liveTiles: view.wall.liveTiles.map((_, i) => placeholder(wallSlotId(i))),
      deadWall: view.wall.deadWall.map((_, i) => placeholder(wallSlotId(1000 + i))),
    },
    history: view.history.map(unwireAction),
  };
}

/* ---------- Saved seat (per tab) ---------- */

interface Session {
  code: string;
  name: string;
  /** Secret. Absent until the server has accepted the first join. */
  token?: string;
}

function loadSession(key: string): Session | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { code, name, token } = parsed as Record<string, unknown>;
    if (typeof code !== "string" || typeof name !== "string") return null;
    return typeof token === "string" ? { code, name, token } : { code, name };
  } catch {
    return null;
  }
}

function saveSession(key: string, session: Session | null): void {
  try {
    if (session) window.sessionStorage.setItem(key, JSON.stringify(session));
    else window.sessionStorage.removeItem(key);
  } catch {
    // Storage blocked: online play still works, you just can't resume after a refresh.
  }
}

/* ---------- The hook ---------- */

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface Multiplayer {
  status: ConnectionStatus;
  /** A join has been sent and the server has not answered yet (also true while resuming). */
  joining: boolean;
  /** The room this tab sits in, once the server has seated it. */
  roomCode: string | null;
  /** Who is in the room (for the lobby). */
  room: RoomSummary | null;
  /** The game, as this player may see it. Null until the fourth player joins. */
  gameState: GameState | null;
  /** The seat this tab plays (0 = East). Null until the game starts. */
  mySeat: SeatIndex | null;
  /** Why joining or connecting failed. */
  error: string | null;
  /** Why the last move was rejected; cleared by the next update from the server. */
  actionError: string | null;
  /** Server time minus this device's time (ms), for counting down to the server's deadlines. */
  clockOffsetMs: number;
  join: (code: string, name: string) => void;
  leave: () => void;
  sendAction: (action: GameAction) => void;
  /** Host only, before the game starts: pick the turn time (the claim time follows) and the rules. */
  updateSettings: (change: { turnTimeMs?: number; rules?: "hk" | "tw" | "jp" }) => void;
  /** Host only, before the game starts: bots take the empty seats and the game deals. */
  startNow: (level: 1 | 2 | 3) => void;
  /** Quick chat: tell the other players you sent this emoji. */
  sendEmoji: (emoji: string) => void;
}

/**
 * @param target  Where to connect, or null for no link at all (local play never opens one).
 *                Changing it drops the old link; coming back resumes the same seat with the
 *                saved token.
 */
export function useMultiplayer(
  target: NetTarget | null,
  /** Called when another player's emoji arrives, with the seat that sent it. */
  onEmoji?: (seat: SeatIndex, emoji: string) => void,
): Multiplayer {
  // Kept in a ref so a new callback each render never reconnects the socket.
  const onEmojiRef = useRef(onEmoji);
  onEmojiRef.current = onEmoji;
  const socketRef = useRef<RoomLink | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const keyRef = useRef(SESSION_KEY);
  // One key per destination, so the effect below only reconnects when the destination changes.
  const targetKey = target === null ? "" : JSON.stringify(target);

  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [joining, setJoining] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [mySeat, setMySeat] = useState<SeatIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const resetTable = useCallback(() => {
    setJoining(false);
    setRoomCode(null);
    setRoom(null);
    setGameState(null);
    setMySeat(null);
    setActionError(null);
  }, []);

  useEffect(() => {
    if (targetKey === "") return undefined;
    const where = JSON.parse(targetKey) as NetTarget;
    keyRef.current = sessionKeyOf(where);
    const key = keyRef.current;

    let socket: RoomLink;
    try {
      socket = linkTo(where);
    } catch {
      setStatus("disconnected");
      setError(where.kind === "lan-host" ? "This tablet can't host right now." : "Can't open a connection.");
      return undefined;
    }
    socketRef.current = socket;
    setStatus("connecting");

    // Came back after a refresh or a mode switch: take the old seat back.
    sessionRef.current = loadSession(key);
    if (sessionRef.current) setJoining(true);

    // Runs on the first connect AND on every automatic reconnect. The server forgets which
    // socket was yours when it drops, so the token has to be shown again each time.
    const sendJoin = () => {
      const session = sessionRef.current;
      if (!session) return;
      socket.emit("join_room", {
        code: session.code,
        name: session.name,
        ...(session.token ? { token: session.token } : {}),
      });
    };

    socket.on("connect", () => {
      setStatus("connected");
      setError(null);
      sendJoin();
    });
    socket.on("disconnect", () => setStatus("disconnected"));
    socket.on("connect_error", () => {
      setStatus("disconnected");
      setError(where.kind === "online" ? "Can't reach the game server. Retrying…" : "Can't reach the host tablet. Is it on the same Wi-Fi? Retrying…");
    });

    socket.on("room_joined", (raw) => {
      const info = raw as { code: string; playerId: string; token: string; seat: number };
      const session: Session = {
        code: info.code,
        name: sessionRef.current?.name ?? "",
        token: info.token,
      };
      sessionRef.current = session;
      saveSession(key, session);
      setRoomCode(info.code);
      setMySeat(info.seat as SeatIndex);
      setJoining(false);
      setError(null);
    });

    socket.on("room_update", (summary) => setRoom(summary as RoomSummary));

    socket.on("game_state", (raw) => {
      const view = raw as WireGameState;
      setGameState(unwireState(view));
      // Half the trip time is lost in transit, but that is far smaller than a skewed clock.
      if (typeof view.serverTime === "number") setClockOffsetMs(view.serverTime - Date.now());
      // The authoritative seat: it can differ from the join-time seat if someone left the lobby.
      if (view.viewer.seat !== null) setMySeat(view.viewer.seat);
      setActionError(null);
    });

    socket.on("join_error", (raw) => {
      const e = raw as { code: string; message: string };
      // A bad or stale seat should not be retried on every reconnect.
      sessionRef.current = null;
      saveSession(key, null);
      resetTable();
      setError(e.message);
    });

    socket.on("action_error", (raw) => {
      const e = raw as { code: string; message: string };
      // "stale_action" just means two clicks crossed with an update; nothing to tell the player.
      if (e.code !== "stale_action") setActionError(e.message);
    });

    socket.on("chat_emoji", (raw) => {
      const message = raw as { seat: number; playerId: string; emoji: string };
      if (message.seat >= 0 && message.seat <= 3) {
        onEmojiRef.current?.(message.seat as SeatIndex, message.emoji);
      }
    });

    socket.on("replaced", () => {
      sessionRef.current = null;
      saveSession(key, null);
      resetTable();
      setError("Another tab or device took over this seat.");
    });

    return () => {
      socket.close();
      if (socketRef.current === socket) socketRef.current = null;
      resetTable();
    };
  }, [targetKey, resetTable]);

  const join = useCallback((code: string, name: string) => {
    const socket = socketRef.current;
    if (!socket) return;
    const session: Session = { code: code.trim().toUpperCase(), name: name.trim() };
    sessionRef.current = session;
    setError(null);
    setJoining(true);
    // Not connected yet? The "connect" handler sends the join as soon as it is.
    if (socket.connected) {
      socket.emit("join_room", { code: session.code, ...(session.name ? { name: session.name } : {}) });
    }
  }, []);

  const leave = useCallback(() => {
    socketRef.current?.emit("leave_room");
    sessionRef.current = null;
    saveSession(keyRef.current, null);
    resetTable();
    setError(null);
  }, [resetTable]);

  const sendAction = useCallback((action: GameAction) => {
    socketRef.current?.emit("player_action", action);
  }, []);

  const sendEmoji = useCallback((emoji: string) => {
    socketRef.current?.emit("chat_emoji", { emoji });
  }, []);

  const updateSettings = useCallback((change: { turnTimeMs?: number; rules?: "hk" | "tw" | "jp" }) => {
    socketRef.current?.emit("update_settings", change);
  }, []);

  const startNow = useCallback((level: 1 | 2 | 3) => {
    socketRef.current?.emit("start_now", { level });
  }, []);

  return {
    status,
    joining,
    roomCode,
    room,
    gameState,
    mySeat,
    error,
    actionError,
    clockOffsetMs,
    join,
    leave,
    sendAction,
    updateSettings,
    startNow,
    sendEmoji,
  };
}
