import type { SocketLike } from "./links";

/**
 * Joining another tablet's Wi-Fi table from inside the SlothLynx app. The app's pages are https,
 * and a secure page may not open a plain ws:// socket, so the app opens it (LanClient.kt) and
 * carries the frames through its bridge:
 *
 *   window.SlothLynxLink: open(host, port) → id; send(id, text); close(id)
 *   and back: window.__slothLynxLink.event(kind, id, text), kind "open" | "message" | "close"
 *
 * Only private-network addresses are accepted (the app checks too).
 */
interface LinkBridge {
  open(host: string, port: number): number;
  send(id: number, text: string): void;
  close(id: number): void;
}

const bridge = (): LinkBridge | null => {
  const b = (globalThis as { SlothLynxLink?: LinkBridge }).SlothLynxLink;
  return b && typeof b.open === "function" && typeof b.send === "function" ? b : null;
};

/** Whether this page can join Wi-Fi tables through the app (it runs inside SlothLynx). */
export const appCanJoin = (): boolean => bridge() !== null;

/** A private IPv4 address: 10/8, 172.16/12, 192.168/16 (127/8 for tests). */
export function privateAddress(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return false;
  const [a, b] = parts.map(Number) as [number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127;
}

const sockets = new Map<number, BridgeSocket>();

function listen(): void {
  (globalThis as { __slothLynxLink?: unknown }).__slothLynxLink = {
    event: (kind: string, id: number, text?: string | null) => {
      const socket = sockets.get(id);
      if (!socket) return;
      if (kind === "open") socket.opened();
      else if (kind === "message") socket.onmessage?.({ data: text ?? "" });
      else if (kind === "close") socket.closed();
    },
  };
}

class BridgeSocket implements SocketLike {
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private readonly id: number;
  private readonly link: LinkBridge;

  constructor(link: LinkBridge, host: string, port: number) {
    this.link = link;
    listen();
    this.id = link.open(host, port);
    sockets.set(this.id, this);
  }

  opened(): void {
    if (this.readyState !== 0) return;
    this.readyState = 1;
    this.onopen?.();
  }

  closed(): void {
    if (this.readyState === 3) return;
    const wasOpen = this.readyState === 1;
    this.readyState = 3;
    sockets.delete(this.id);
    if (!wasOpen) this.onerror?.();
    this.onclose?.();
  }

  send(text: string): void {
    if (this.readyState === 1) this.link.send(this.id, text);
  }

  close(): void {
    if (this.readyState === 3) return;
    this.link.close(this.id);
  }
}

/** A socket to ws://host:port/… through the app, for webSocketLink. Throws for anything else. */
export function appSocket(url: string): SocketLike {
  const link = bridge();
  if (!link) throw new Error("Not inside the app");
  const parsed = new URL(url);
  const port = Number(parsed.port || 80);
  if (parsed.protocol !== "ws:" || !privateAddress(parsed.hostname) || !(port > 0 && port < 65536)) throw new Error("Not a table on this Wi-Fi");
  return new BridgeSocket(link, parsed.hostname, port);
}

/**
 * What a guest types to join by hand: the text under the host's code ("192.168.1.20:8765/?table=ABCD"),
 * with or without http://. Returns the room socket and the code, or null.
 */
export function parseTableAddress(text: string): { url: string; code: string } | null {
  const raw = text.trim();
  if (raw === "") return null;
  try {
    const parsed = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`);
    const code = (parsed.searchParams.get("table") ?? "").toUpperCase();
    if (!/^[A-Z]{4}$/.test(code) || !privateAddress(parsed.hostname)) return null;
    const port = parsed.port || "8765";
    return { url: `ws://${parsed.hostname}:${port}/room`, code };
  } catch {
    return null;
  }
}
