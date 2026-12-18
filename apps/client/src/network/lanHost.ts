import { RoomManager, TableHub } from "@ourjong/rooms";
import type { DuelAdapter, DuelKind } from "@ourjong/duels";
import type { SeatAdapter, SeatKind } from "@ourjong/seats";

/** The game a hosting tablet runs besides mahjong: a board duel, or a hidden-hand table. */
export type HostedGame = DuelAdapter<unknown> | SeatAdapter<unknown>;
const isSeatGame = (g: HostedGame): g is SeatAdapter<unknown> => "seats" in g;
import { decodeFrame, encodeFrame } from "./links";
import type { LoopbackHost } from "./links";

/**
 * Hosting a table on the local network, from the SlothLynx app on Android.
 *
 * The app's small server (MainActivity's LanServer) does two things on the Wi-Fi: it serves this
 * game to any phone's browser (so guests need no app: they scan a code), and it carries those
 * guests' WebSocket messages to this page. The room itself runs here, in the same hub and room
 * rules as the online server (@ourjong/rooms); this tablet's own player joins it through a
 * loopback link. Nothing leaves the local network.
 *
 * The bridge (`window.SlothLynxLan`, from the app):
 *   start(): '{"ok":true,"addresses":["192.168.1.20"],"port":8765}' or '{"ok":false,"error":"…"}'
 *   stop(); send(id, text); close(id); announce(code, name) (so other SlothLynx apps find it)
 * and it calls `window.__slothLynxLan.event(kind, id, text)` with kind "open", "message" or "close".
 */

interface LanBridge {
  start(): string;
  stop(): void;
  send(id: number, text: string): void;
  close(id: number): void;
  /** From 2.10: let other SlothLynx apps on the Wi-Fi find the table. */
  announce?(code: string, name: string): void;
  /** From 2.11: the same, for a board game's table. */
  announceGame?(code: string, name: string, game: string): void;
}

export interface LanAddress {
  /** What guests open, e.g. http://192.168.1.20:8765 */
  readonly origin: string;
  readonly address: string;
  readonly port: number;
}

/** The app's bridge, when this page runs inside the SlothLynx app on Android. */
export function lanBridge(): LanBridge | null {
  const b = (globalThis as { SlothLynxLan?: LanBridge }).SlothLynxLan;
  return b && typeof b.start === "function" && typeof b.send === "function" ? b : null;
}

/** Whether this device can host a table on the Wi-Fi. */
export const canHostOnLan = (): boolean => lanBridge() !== null;

/** The page is the game inside the SlothLynx app (served from its own assets). */
export const insideApp = (): boolean => typeof window !== "undefined" && window.location.hostname === "appassets.androidplatform.net";

/**
 * Whether Play Together can work here: in a browser it always can (online, or as a guest); inside
 * the app only once the app has network access, which comes with its local-network bridge.
 */
export const playTogetherAvailable = (): boolean => !insideApp() || canHostOnLan();

/**
 * The best address for guests. The app lists the Wi-Fi's own address first (LanServer.addresses),
 * so the order is kept among private addresses; Wi-Fi Direct's 192.168.49.x and anything public
 * come last.
 */
export function pickAddress(addresses: readonly string[]): string | null {
  const rank = (a: string) => (a.startsWith("192.168.49.") ? 1 : /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) ? 0 : 2);
  const usable = addresses.filter((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a) && !a.startsWith("127."));
  return usable.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

const TICK_MS = 250;
/** Where a hosting tablet keeps its rooms, and for how long they can be resumed. */
const HOST_KEY = "ourjong.host.v1";
const RESUME_MS = 30 * 60 * 1000;

class LanHost implements LoopbackHost {
  private hub: TableHub | null = null;
  /** Which board game the table also runs, if any ("" for mahjong only). */
  private game = "";
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly local = new Map<string, (event: string, data?: unknown) => void>();
  private nextLocal = 1;
  private current: LanAddress | null = null;
  /** Something changed since the rooms were last saved. */
  private dirty = false;
  private savedAt = 0;
  private readonly onHide = () => {
    if (document.visibilityState === "hidden") this.save();
  };

  get address(): LanAddress | null {
    return this.current;
  }

  /**
   * Opens the table to the Wi-Fi. Throws an Error with a message for the player on failure.
   * `duel`: a board game's adapter, to host that game (otherwise the table is mahjong).
   */
  start(hosted?: HostedGame, restore?: unknown): LanAddress {
    const game = hosted?.kind ?? "";
    if (this.current && this.hub && this.game === game) return this.current;
    if (this.current) this.stop();
    const bridge = lanBridge();
    if (!bridge) throw new Error("Hosting needs the SlothLynx app on Android.");
    let reply: { ok?: boolean; addresses?: unknown; port?: unknown; error?: unknown };
    // Coming back after a restart: whatever the app's server still holds belongs to the old page,
    // so start it afresh and let every guest reconnect.
    if (restore !== undefined) {
      try {
        bridge.stop();
      } catch {
        /* it wasn't running */
      }
    }
    try {
      reply = JSON.parse(bridge.start()) as typeof reply;
    } catch {
      throw new Error("The app couldn't open its local server.");
    }
    if (!reply.ok) throw new Error(typeof reply.error === "string" ? reply.error : "The app couldn't open its local server.");
    const address = pickAddress(Array.isArray(reply.addresses) ? reply.addresses.filter((a): a is string => typeof a === "string") : []);
    const port = typeof reply.port === "number" ? reply.port : 0;
    if (!address || port <= 0) {
      bridge.stop();
      throw new Error("Connect this tablet to a Wi-Fi network first.");
    }

    const rooms = new RoomManager({ maxRooms: 4 });
    const duels: Partial<Record<DuelKind, DuelAdapter<unknown>>> | undefined = hosted && !isSeatGame(hosted) ? { [hosted.kind]: hosted } : undefined;
    const seats: Partial<Record<SeatKind, SeatAdapter<unknown>>> | undefined = hosted && isSeatGame(hosted) ? { [hosted.kind]: hosted } : undefined;
    const hub = new TableHub(
      rooms,
      {
        send: (id, event, data) => {
          this.dirty = true;
          const deliver = this.local.get(id);
          if (deliver) deliver(event, data);
          else if (id.startsWith("g")) bridge.send(Number(id.slice(1)), encodeFrame(event, data));
        },
        close: (id) => {
          if (id.startsWith("g")) bridge.close(Number(id.slice(1)));
        },
      },
      { ...(duels ? { duels } : {}), ...(seats ? { seats } : {}) },
    );
    this.hub = hub;
    this.game = game;
    if (restore !== undefined) hub.restore(restore);
    this.timer = setInterval(() => {
      hub.tick();
      // Saved often, so a restart in the background loses at most a moment.
      const now = Date.now();
      if ((this.dirty && now - this.savedAt > 1_000) || now - this.savedAt > 15_000) this.save();
    }, TICK_MS);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onHide);
    // The app calls this for every guest connection, message and goodbye.
    (globalThis as { __slothLynxLan?: unknown }).__slothLynxLan = {
      event: (kind: string, id: number, text?: string) => {
        const connId = `g${id}`;
        if (kind === "open") hub.open(connId);
        else if (kind === "close") hub.closed(connId);
        else if (kind === "message") {
          const frame = decodeFrame(text);
          if (frame) hub.message(connId, frame.e, frame.d);
        }
      },
    };
    this.current = { origin: `http://${address}:${port}`, address, port };
    return this.current;
  }

  /** Tells other SlothLynx apps on the Wi-Fi about the table, once it has a code. */
  announce(code: string, name: string): void {
    if (!this.current) return;
    try {
      const bridge = lanBridge();
      if (this.game && bridge?.announceGame) bridge.announceGame(code, name, this.game);
      else bridge?.announce?.(code, name);
    } catch {
      /* they can still scan the code */
    }
  }

  /** Keeps the rooms where a restarted page can find them (see resume). */
  private save(): void {
    if (!this.hub) return;
    this.dirty = false;
    this.savedAt = Date.now();
    try {
      window.localStorage.setItem(HOST_KEY, JSON.stringify({ game: this.game, savedAt: this.savedAt, snapshot: this.hub.snapshot() }));
    } catch {
      /* full or blocked: no coming back after a restart */
    }
  }

  /**
   * After Android closed the app in the background: opens the table again with the rooms as they
   * were, so the host and the guests take their seats back. False if there is nothing to resume.
   */
  resume(hosted?: HostedGame): boolean {
    if (this.current && this.hub) return this.game === (hosted?.kind ?? "");
    try {
      const saved = JSON.parse(window.localStorage.getItem(HOST_KEY) ?? "null") as { game?: unknown; savedAt?: unknown; snapshot?: unknown } | null;
      if (!saved || saved.game !== (hosted?.kind ?? "") || typeof saved.savedAt !== "number" || Date.now() - saved.savedAt > RESUME_MS) return false;
      this.start(hosted, saved.snapshot);
      return true;
    } catch {
      return false;
    }
  }

  /** Closes the table: every guest is disconnected and the app stops its server. */
  stop(): void {
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onHide);
    try {
      window.localStorage.removeItem(HOST_KEY);
    } catch {
      /* nothing saved */
    }
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.hub = null;
    this.game = "";
    this.current = null;
    this.local.clear();
    delete (globalThis as { __slothLynxLan?: unknown }).__slothLynxLan;
    try {
      lanBridge()?.stop();
    } catch {
      /* already stopped */
    }
  }

  attach(deliver: (event: string, data?: unknown) => void): string {
    const id = `l${this.nextLocal++}`;
    this.local.set(id, deliver);
    this.hub?.open(id);
    return id;
  }

  message(connId: string, event: string, data?: unknown): void {
    this.hub?.message(connId, event, data);
  }

  detach(connId: string): void {
    this.local.delete(connId);
    this.hub?.closed(connId);
  }
}

/** The one host per page. */
export const lanHost = new LanHost();

/**
 * The table this page was opened for, when a guest scanned a host's code: the page is served by
 * the host itself, at http://<host>:<port>/?table=ABCD. Null otherwise.
 */
export function lanInvite(): { code: string; url: string; game: string | null } | null {
  if (typeof window === "undefined") return null;
  try {
    const code = new URLSearchParams(window.location.search).get("table");
    if (!code || !/^[A-Za-z]{4}$/.test(code) || !/^https?:$/.test(window.location.protocol)) return null;
    const scheme = window.location.protocol === "https:" ? "wss" : "ws";
    const game = new URLSearchParams(window.location.search).get("game");
    return { code: code.toUpperCase(), url: `${scheme}://${window.location.host}/room`, game: game && /^[a-z0-9]{2,12}$/.test(game) ? game : null };
  } catch {
    return null;
  }
}
