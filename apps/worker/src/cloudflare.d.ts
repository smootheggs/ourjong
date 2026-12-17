/**
 * The few Cloudflare Workers types this Worker uses, declared here so the repo needs no
 * @cloudflare/workers-types package (wrangler, fetched by npx, bundles the code).
 */
declare class WebSocketPair {
  0: CfWebSocket;
  1: CfWebSocket;
}

interface CfWebSocket {
  accept(): void;
  send(message: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "message", handler: (event: { data: string | ArrayBuffer }) => void): void;
  addEventListener(type: "close" | "error", handler: () => void): void;
}

interface ResponseInit {
  webSocket?: CfWebSocket;
}

interface DurableObjectId {}
interface DurableObjectStub {
  fetch(request: Request): Promise<Response>;
}
interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}
interface DurableObjectState {
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  TABLES: DurableObjectNamespace;
  ASSETS: Fetcher;
  /** Optional: comma-separated pages allowed to open a room socket (wrangler.toml [vars]). */
  ALLOWED_ORIGINS?: string;
}
