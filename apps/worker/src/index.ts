import { Tables } from "./tables.ts";

/**
 * The Worker: /room goes to the one Durable Object that runs every table (a family's worth of
 * rooms fits easily in one), /health answers, and every other path is the website's own files.
 */
export { Tables };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/room") return env.TABLES.get(env.TABLES.idFromName("tables")).fetch(request);
    if (url.pathname === "/health") return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
    return env.ASSETS.fetch(request);
  },
};
