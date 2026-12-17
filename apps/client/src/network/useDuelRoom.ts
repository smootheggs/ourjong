import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { replay } from "@ourjong/duels";
import type { DuelAction, DuelAdapter, Side } from "@ourjong/duels";
import type { DuelStateMessage } from "@ourjong/rooms";
import { linkTo } from "./useMultiplayer";
import type { ConnectionStatus, NetTarget } from "./useMultiplayer";
import type { RoomLink } from "./links";

/**
 * Play Together for a two-player board game: one link to the room host (online, a tablet on this
 * Wi-Fi, or hosting here), the waiting room it feeds, and the game, replayed from the host's list
 * of moves with the same rules the host checks them with (@ourjong/duels).
 *
 * A move shows at once (it is played here too) and is sent; the host's answer replaces it, so a
 * refused move simply disappears. The seat's secret token is kept per tab, like mahjong's.
 */
export interface DuelNet<G> {
  readonly status: ConnectionStatus;
  readonly joining: boolean;
  readonly error: string | null;
  /** The last word from the host about this table, once seated. */
  readonly room: DuelStateMessage | null;
  /** The game as both players see it (null before the start). */
  readonly game: G | null;
  /** The side this device plays, once started. */
  readonly mySide: Side | null;
  /** Host time minus this device's time. */
  readonly clockOffsetMs: number;
  join(code: string, name: string): void;
  leave(): void;
  settle(patch: { hostSide?: "first" | "second" | "random"; clock?: string; options?: Record<string, number> }): void;
  start(): void;
  act(action: string): void;
  resign(): void;
  offer(kind: "draw" | "rematch"): void;
  answer(accept: boolean): void;
}

const keyOf = (kind: string, target: NetTarget) => `ourjong.duel.${kind}.${target.kind}`;

function loadSession(key: string): { code: string; name: string; token?: string } | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(key) ?? "null") as unknown;
    if (typeof v !== "object" || v === null) return null;
    const { code, name, token } = v as Record<string, unknown>;
    if (typeof code !== "string" || typeof name !== "string") return null;
    return typeof token === "string" ? { code, name, token } : { code, name };
  } catch {
    return null;
  }
}
function saveSession(key: string, session: { code: string; name: string; token?: string } | null): void {
  try {
    if (session) window.sessionStorage.setItem(key, JSON.stringify(session));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* no resuming after a refresh, then */
  }
}

/** Remaining clock time for `side` now, from the host's figures. */
export function remainingOnline(clock: NonNullable<DuelStateMessage["clock"]>, side: Side, hostNow: number): number {
  return Math.max(0, clock.remaining[side] - (clock.running === side ? hostNow - clock.since : 0));
}

export function useDuelRoom<G>(adapter: DuelAdapter<G>, target: NetTarget | null): DuelNet<G> {
  const linkRef = useRef<RoomLink | null>(null);
  const sessionRef = useRef<{ code: string; name: string; token?: string } | null>(null);
  const keyRef = useRef("");
  const targetKey = target === null ? "" : JSON.stringify(target);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<DuelStateMessage | null>(null);
  const [pending, setPending] = useState<DuelAction | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const cache = useRef<{ game: G; count: number; start: string } | null>(null);

  useEffect(() => {
    if (targetKey === "") return undefined;
    const where = JSON.parse(targetKey) as NetTarget;
    const key = keyOf(adapter.kind, where);
    keyRef.current = key;
    let link: RoomLink;
    try {
      link = linkTo(where);
    } catch {
      setStatus("disconnected");
      setError("Can't open a connection.");
      return undefined;
    }
    linkRef.current = link;
    setStatus("connecting");
    sessionRef.current = loadSession(key);
    if (sessionRef.current) setJoining(true);
    const sendJoin = () => {
      const s = sessionRef.current;
      if (s) link.emit("duel_join", { code: s.code, game: adapter.kind, ...(s.name ? { name: s.name } : {}), ...(s.token ? { token: s.token } : {}) });
    };
    link.on("connect", () => {
      setStatus("connected");
      setError(null);
      sendJoin();
    });
    link.on("disconnect", () => setStatus("disconnected"));
    link.on("connect_error", () => {
      setStatus("disconnected");
      setError(where.kind === "online" ? "Can't reach the game server. Retrying…" : "Can't reach the host tablet. Is it on the same Wi-Fi? Retrying…");
    });
    link.on("duel_joined", (raw) => {
      const info = raw as { code: string; seat: number; token: string };
      const session = { code: info.code, name: sessionRef.current?.name ?? "", token: info.token };
      sessionRef.current = session;
      saveSession(key, session);
      setJoining(false);
      setError(null);
    });
    link.on("duel_state", (raw) => {
      const state = raw as DuelStateMessage;
      setRoom(state);
      setPending(null);
      if (typeof state.serverTime === "number") setClockOffsetMs(state.serverTime - Date.now());
    });
    link.on("duel_error", (raw) => {
      const e = raw as { code: string; message: string };
      if (e.code === "stale_action") return;
      if (joiningRef.current || e.code === "replaced") {
        sessionRef.current = null;
        saveSession(key, null);
        setRoom(null);
        setJoining(false);
      }
      setError(e.message);
    });
    return () => {
      link.close();
      if (linkRef.current === link) linkRef.current = null;
      setRoom(null);
      setPending(null);
      setJoining(false);
    };
  }, [targetKey, adapter]);

  const joiningRef = useRef(joining);
  joiningRef.current = joining;

  const mySide: Side | null = room && room.sides ? (room.sides[room.yourSeat] ?? null) : null;

  const game = useMemo(() => {
    if (!room || !room.started) return null;
    const startKey = `${room.code}|${JSON.stringify(room.options)}|${room.sides?.join("")}`;
    const c = cache.current;
    // Replays only what's new, when the list grew from the one replayed last time.
    const from = c && c.start === startKey && c.count <= room.actions.length ? { game: c.game, count: c.count } : undefined;
    const confirmed = replay(adapter, room.options, room.actions, from);
    cache.current = { game: confirmed, count: room.actions.length, start: startKey };
    if (!pending) return confirmed;
    return replay(adapter, room.options, [...room.actions, pending], { game: confirmed, count: room.actions.length });
  }, [room, pending, adapter]);

  const emit = (event: string, data?: unknown) => linkRef.current?.emit(event, data);

  const join = useCallback(
    (code: string, name: string) => {
      const session = { code: code.trim().toUpperCase(), name: name.trim() };
      sessionRef.current = session;
      setError(null);
      setJoining(true);
      if (linkRef.current?.connected) linkRef.current.emit("duel_join", { code: session.code, game: adapter.kind, ...(session.name ? { name: session.name } : {}) });
    },
    [adapter],
  );

  const leave = useCallback(() => {
    linkRef.current?.emit("duel_leave", {});
    sessionRef.current = null;
    saveSession(keyRef.current, null);
    setRoom(null);
    setPending(null);
    setError(null);
  }, []);

  const act = (action: string) => {
    if (!room || !mySide) return;
    setPending({ side: mySide, action });
    emit("duel_act", { seq: room.actions.length, action });
  };

  return {
    status,
    joining,
    error,
    room,
    game,
    mySide,
    clockOffsetMs,
    join,
    leave,
    settle: (patch) => emit("duel_settings", patch),
    start: () => emit("duel_start", {}),
    act,
    resign: () => emit("duel_resign", {}),
    offer: (kind) => emit("duel_offer", { kind }),
    answer: (accept) => emit("duel_answer", { accept }),
  };
}
