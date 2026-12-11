import { io } from "socket.io-client";

/**
 * A link to a room host, whatever carries it. The game talks to the host through `emit` and
 * hears it through `on`, in the same events either way (see @ourjong/rooms protocol):
 *
 * - `socketIoLink`: the online server (Socket.io, over https in practice);
 * - `webSocketLink`: a tablet hosting on the local network (plain WebSocket, JSON frames);
 * - `loopbackLink`: the hosting tablet's own player, straight into the hub in this page.
 *
 * Besides the host's events a link raises "connect", "disconnect" and "connect_error".
 */
export interface RoomLink {
  readonly connected: boolean;
  on(event: string, listener: (data?: unknown) => void): void;
  emit(event: string, data?: unknown): void;
  close(): void;
}

type Listener = (data?: unknown) => void;

class Listeners {
  private readonly map = new Map<string, Set<Listener>>();
  on(event: string, listener: Listener): void {
    (this.map.get(event) ?? this.map.set(event, new Set()).get(event)!).add(listener);
  }
  fire(event: string, data?: unknown): void {
    for (const listener of this.map.get(event) ?? []) {
      try {
        listener(data);
      } catch (error) {
        console.error(`[link] ${event} listener failed:`, error);
      }
    }
  }
  clear(): void {
    this.map.clear();
  }
}

/** The online server. Socket.io reconnects by itself. */
export function socketIoLink(url: string): RoomLink {
  const socket = io(url, { transports: ["websocket"], reconnectionDelayMax: 5000 });
  return {
    get connected() {
      return socket.connected;
    },
    on: (event, listener) => {
      socket.on(event as never, listener as never);
    },
    emit: (event, data) => {
      if (data === undefined) socket.emit(event as never);
      else socket.emit(event as never, data as never);
    },
    close: () => {
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
}

/** Frames on the local-network WebSocket: one event and its data, as JSON. */
export interface Frame {
  readonly e: string;
  readonly d?: unknown;
}

export const encodeFrame = (event: string, data?: unknown): string => JSON.stringify(data === undefined ? { e: event } : { e: event, d: data });

/** A frame off the wire, or null for anything that isn't one (never throws). */
export function decodeFrame(text: unknown): Frame | null {
  if (typeof text !== "string" || text.length > 256 * 1024) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || typeof (value as { e?: unknown }).e !== "string") return null;
    return value as Frame;
  } catch {
    return null;
  }
}

/**
 * A tablet hosting on the local network. Reconnects on its own (1 s, 2 s, 4 s… up to 8 s) and
 * sends a small "ping" every 15 s so an idle connection is never dropped by the host or the
 * Wi-Fi. Messages sent while the link is down are dropped: the game resends what matters (the
 * join with its token on every reconnect).
 */
export function webSocketLink(url: string): RoomLink {
  const listeners = new Listeners();
  let socket: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  let everConnected = false;

  const connect = () => {
    if (closed) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      listeners.fire("connect_error");
      schedule();
      return;
    }
    socket = ws;
    ws.onopen = () => {
      attempt = 0;
      everConnected = true;
      listeners.fire("connect");
      ping = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(encodeFrame("ping"));
      }, 15_000);
    };
    ws.onmessage = (event) => {
      const frame = decodeFrame(event.data);
      if (frame && frame.e !== "pong") listeners.fire(frame.e, frame.d);
    };
    ws.onerror = () => {
      if (!everConnected) listeners.fire("connect_error");
    };
    ws.onclose = () => {
      if (ping) clearInterval(ping);
      ping = null;
      if (socket === ws) socket = null;
      if (closed) return;
      listeners.fire(everConnected ? "disconnect" : "connect_error");
      schedule();
    };
  };
  const schedule = () => {
    if (closed || retry) return;
    const delay = Math.min(8000, 1000 * 2 ** attempt++);
    retry = setTimeout(() => {
      retry = null;
      connect();
    }, delay);
  };
  connect();

  return {
    get connected() {
      return socket?.readyState === WebSocket.OPEN;
    },
    on: (event, listener) => listeners.on(event, listener),
    emit: (event, data) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(encodeFrame(event, data));
    },
    close: () => {
      closed = true;
      if (retry) clearTimeout(retry);
      if (ping) clearInterval(ping);
      listeners.clear();
      socket?.close();
      socket = null;
    },
  };
}

/** What a loopback link needs from the host in this page (see lanHost.ts). */
export interface LoopbackHost {
  /** A new connection, whose events the host delivers through `deliver`. Returns its id. */
  attach(deliver: (event: string, data?: unknown) => void): string;
  message(connId: string, event: string, data?: unknown): void;
  detach(connId: string): void;
}

/**
 * The hosting tablet's own player. Messages each way go through a fresh task (never inline), so
 * the host and the game never call into each other mid-update.
 */
export function loopbackLink(host: LoopbackHost): RoomLink {
  const listeners = new Listeners();
  let open = true;
  const id = host.attach((event, data) => {
    if (open) setTimeout(() => open && listeners.fire(event, data), 0);
  });
  setTimeout(() => open && listeners.fire("connect"), 0);
  return {
    get connected() {
      return open;
    },
    on: (event, listener) => listeners.on(event, listener),
    emit: (event, data) => {
      if (open) setTimeout(() => open && host.message(id, event, data), 0);
    },
    close: () => {
      open = false;
      listeners.clear();
      host.detach(id);
    },
  };
}
