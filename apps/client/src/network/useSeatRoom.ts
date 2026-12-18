import { useCallback, useEffect, useRef, useState } from "react";
import type { SeatAdapter } from "@ourjong/seats";
import type { SeatStateMessage } from "@ourjong/rooms";
import { linkTo } from "./useMultiplayer";
import type { ConnectionStatus, NetTarget } from "./useMultiplayer";
import type { RoomLink } from "./links";
import { clearTable, loadSeat, markTable, saveSeat } from "./resume";
import type { SeatSession } from "./resume";

/**
 * Play Together for a table with hidden hands (card games, tiles, dice): one link to the room
 * host, the waiting room, and this seat's view of the game (@ourjong/seats: you at seat 0, the
 * others' hands face down). Nothing is replayed here: the host holds the game and sends each seat
 * its view after every move.
 */
export interface SeatNet<G> {
  readonly status: ConnectionStatus;
  readonly joining: boolean;
  readonly error: string | null;
  readonly room: SeatStateMessage | null;
  /** The game as this seat sees it (null before the start). */
  readonly view: G | null;
  /** The last move the host turned down during the game, and why (a new object each time). */
  readonly refused: { readonly code: string; readonly message: string; readonly at: number } | null;
  join(code: string, name: string): void;
  leave(): void;
  settle(patch: { options?: Record<string, number>; players?: number }): void;
  start(): void;
  act(action: string): void;
  /** The host deals a new game after the last one ended. */
  again(): void;
}

const keyOf = (kind: string, target: NetTarget) => `ourjong.seat.${kind}.${target.kind}`;

export function useSeatRoom<G>(adapter: SeatAdapter<G>, target: NetTarget | null): SeatNet<G> {
  const linkRef = useRef<RoomLink | null>(null);
  const sessionRef = useRef<SeatSession | null>(null);
  const keyRef = useRef("");
  const joiningRef = useRef(false);
  const targetKey = target === null ? "" : JSON.stringify(target);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<SeatStateMessage | null>(null);
  const [refused, setRefused] = useState<SeatNet<G>["refused"]>(null);
  joiningRef.current = joining;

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
    sessionRef.current = loadSeat(key);
    if (sessionRef.current) setJoining(true);
    const sendJoin = () => {
      const s = sessionRef.current;
      if (s) link.emit("seat_join", { code: s.code, game: adapter.kind, ...(s.name ? { name: s.name } : {}), ...(s.token ? { token: s.token } : {}) });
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
    link.on("seat_joined", (raw) => {
      const info = raw as { code: string; seat: number; token: string };
      const session = { code: info.code, name: sessionRef.current?.name ?? "", token: info.token };
      sessionRef.current = session;
      saveSeat(key, session);
      setJoining(false);
      setError(null);
    });
    link.on("seat_state", (raw) => {
      const state = raw as SeatStateMessage;
      setRoom(state);
      if (state.started) {
        markTable(adapter.kind, where);
        if (sessionRef.current) saveSeat(key, sessionRef.current);
      }
    });
    link.on("seat_error", (raw) => {
      const e = raw as { code: string; message: string };
      // A move the host turned down mid-game: the table says so, instead of the move vanishing.
      if (!joiningRef.current && e.code !== "replaced") {
        setRefused({ code: e.code, message: e.code === "stale_action" ? "The table moved on before your move arrived" : e.message, at: Date.now() });
        if (e.code === "stale_action" || e.code === "illegal_action" || e.code === "game_not_started") return;
      }
      if (joiningRef.current || e.code === "replaced") {
        sessionRef.current = null;
        saveSeat(key, null);
        clearTable(adapter.kind);
        setRoom(null);
        setJoining(false);
      }
      setError(e.message);
    });
    return () => {
      link.close();
      if (linkRef.current === link) linkRef.current = null;
      setRoom(null);
      setJoining(false);
    };
  }, [targetKey, adapter]);

  const emit = (event: string, data?: unknown) => linkRef.current?.emit(event, data);

  const join = useCallback(
    (code: string, name: string) => {
      const session = { code: code.trim().toUpperCase(), name: name.trim() };
      sessionRef.current = session;
      setError(null);
      setJoining(true);
      if (linkRef.current?.connected) linkRef.current.emit("seat_join", { code: session.code, game: adapter.kind, ...(session.name ? { name: session.name } : {}) });
    },
    [adapter],
  );

  const leave = useCallback(() => {
    linkRef.current?.emit("seat_leave", {});
    clearTable(adapter.kind);
    sessionRef.current = null;
    saveSeat(keyRef.current, null);
    setRoom(null);
    setError(null);
  }, [adapter]);

  return {
    status,
    joining,
    error,
    room,
    view: room && room.started ? (room.view as G) : null,
    refused,
    join,
    leave,
    settle: (patch) => emit("seat_settings", patch),
    start: () => emit("seat_start", {}),
    act: (action) => {
      if (room) emit("seat_act", { seq: room.seq, action });
    },
    again: () => emit("seat_again", {}),
  };
}
