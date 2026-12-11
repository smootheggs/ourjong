// A stand-in for the SlothLynx app's local-network server (MainActivity's LanServer), so the
// Play Together "On this Wi-Fi" path can be tested in plain browsers:
//
//   GET /…          the built game (apps/client/dist), as the app serves it to guests' phones
//   WS  /room       a guest's connection, carried to the host page
//   WS  /host       the host page's bridge (the e2e test injects a fake window.SlothLynxLan)
//
// Frames between relay and host: {t:"open"|"message"|"close", id, text} one way and
// {t:"send"|"close"|"stop", id, text} the other: what the app's bridge does with Kotlin calls.
//
//   node e2e/tools/lan-relay.mjs [port]     (default 4180)
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const PORT = Number(process.argv[2] ?? process.env.LAN_RELAY_PORT ?? 4180);
const DIST = fileURLToPath(new URL("../../apps/client/dist/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain", ".json": "application/json", ".webmanifest": "application/json", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".wav": "audio/wav" };

/** The address guests would use: the first non-loopback IPv4 address. */
export function lanAddress() {
  for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
  return "127.0.0.1";
}

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (path === "/address") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ address: lanAddress(), port: PORT }));
    return;
  }
  let file = normalize(join(DIST, path === "/" ? "index.html" : path));
  if (!file.startsWith(DIST)) return res.writeHead(403).end();
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});

const guests = new Map();
let host = null;
let nextId = 1;
const toHost = (frame) => host?.readyState === 1 && host.send(JSON.stringify(frame));

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
server.on("upgrade", (req, socket, head) => {
  const path = new URL(req.url ?? "/", "http://x").pathname;
  if (path !== "/room" && path !== "/host") return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    if (path === "/host") {
      host = ws;
      ws.on("message", (data) => {
        let f;
        try {
          f = JSON.parse(String(data));
        } catch {
          return;
        }
        if (f.t === "send") guests.get(f.id)?.send(f.text);
        else if (f.t === "close") guests.get(f.id)?.close();
        else if (f.t === "stop") for (const g of guests.values()) g.close();
      });
      ws.on("close", () => host === ws && (host = null));
      return;
    }
    const id = nextId++;
    guests.set(id, ws);
    toHost({ t: "open", id });
    ws.on("message", (data) => toHost({ t: "message", id, text: String(data) }));
    ws.on("close", () => {
      guests.delete(id);
      toHost({ t: "close", id });
    });
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`lan relay on http://${lanAddress()}:${PORT}`));
