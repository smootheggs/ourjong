import { BUSY, RoomManager, WireGateway } from "@ourjong/rooms";
import { ALL_DUELS } from "@ourjong/duels";
import { ALL_SEATS } from "@ourjong/seats";

/** Pages that may always open a room socket: the Android app's own pages. */
const APP_ORIGIN = "https://appassets.androidplatform.net";
const TICK_MS = 250;
const PRUNE_MS = 60_000;

/** Who may connect: no Origin (native tools), the app, this site itself, or ALLOWED_ORIGINS. */
export function originAllowed(origin: string | null, site: string, extra: string | undefined): boolean {
  if (origin === null) return true;
  if (origin === APP_ORIGIN || origin === site) return true;
  const list = (extra ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return list.includes(origin) || list.includes("*");
}

/**
 * Every online table, in one Durable Object: the same room host as the Node server and a tablet
 * on the Wi-Fi (@ourjong/rooms WireGateway), behind Cloudflare's WebSockets. The rooms live in
 * memory: the object stays up while anyone is connected, and a room everyone has left for half
 * an hour is pruned anyway.
 */
export class Tables {
  private readonly env: Env;
  private readonly gateway: WireGateway;
  private readonly rooms: RoomManager;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private lastPrune = 0;

  constructor(_state: DurableObjectState, env: Env) {
    this.env = env;
    this.rooms = new RoomManager({ maxRooms: 300 });
    this.gateway = new WireGateway(this.rooms, { maxConnections: 1200, maxPerAddress: 20, duels: ALL_DUELS, seats: ALL_SEATS });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return new Response("This is the SlothLynx room socket.", { status: 426, headers: { upgrade: "websocket" } });
    }
    const site = new URL(request.url).origin;
    if (!originAllowed(request.headers.get("origin"), site, this.env.ALLOWED_ORIGINS)) {
      return new Response("Forbidden", { status: 403 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    const address = request.headers.get("cf-connecting-ip") ?? "";
    const id = this.gateway.open({ send: (text) => server.send(text), close: (code, reason) => server.close(code, reason) }, address);
    if (id === null) {
      server.close(BUSY.code, BUSY.reason);
      return new Response(null, { status: 101, webSocket: client });
    }
    server.addEventListener("message", (event) => {
      if (typeof event.data === "string") this.gateway.message(id, event.data);
    });
    const gone = () => {
      this.gateway.closed(id);
      if (this.gateway.size === 0) this.stopClock();
    };
    server.addEventListener("close", gone);
    server.addEventListener("error", gone);
    this.startClock();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Clocks and bots, while anyone is connected. */
  private startClock(): void {
    if (this.ticker) return;
    this.ticker = setInterval(() => {
      this.gateway.tick();
      const now = Date.now();
      if (now - this.lastPrune > PRUNE_MS) {
        this.lastPrune = now;
        this.rooms.prune();
        this.gateway.prune();
      }
    }, TICK_MS);
  }

  private stopClock(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }
}
