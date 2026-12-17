/**
 * The plain-WebSocket wire format: one JSON text frame per event, `{"e": event, "d": data}`.
 *
 * Every host speaks it: the online server (Cloudflare or Node, at /room), and a tablet hosting on
 * the local network (through the Android app's small server). Socket.io is no longer needed.
 */
export interface Frame {
  readonly e: string;
  readonly d?: unknown;
}

/** The longest frame anyone accepts. A game state is a few KB; actions are far smaller. */
export const MAX_FRAME_BYTES = 256 * 1024;

export const encodeFrame = (event: string, data?: unknown): string => JSON.stringify(data === undefined ? { e: event } : { e: event, d: data });

/** A frame off the wire, or null for anything that isn't one (never throws). */
export function decodeFrame(text: unknown): Frame | null {
  if (typeof text !== "string" || text.length > MAX_FRAME_BYTES) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || Array.isArray(value) || typeof (value as { e?: unknown }).e !== "string") return null;
    return value as Frame;
  } catch {
    return null;
  }
}
