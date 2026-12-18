import { useEffect, useState } from "react";
import { privateAddress } from "./appSocket";

/**
 * Tables that other SlothLynx apps host on this Wi-Fi, found by the app (DNS-SD, see
 * MainActivity): window.SlothLynxLan.discover() / stopDiscovery(), and the list comes back as
 * window.__slothLynxFind.event("tables", 0, json). Null when this page can't look (a browser).
 */
export interface NearbyTable {
  readonly code: string;
  /** "mahjong", or the board game ("chess", "go"…). */
  readonly game: string;
  /** The host's name, if they gave one. */
  readonly host: string;
  readonly address: string;
  readonly port: number;
}

interface FindBridge {
  discover(): void;
  stopDiscovery(): void;
}

const bridge = (): FindBridge | null => {
  const b = (globalThis as { SlothLynxLan?: Partial<FindBridge> }).SlothLynxLan;
  return b && typeof b.discover === "function" && typeof b.stopDiscovery === "function" ? (b as FindBridge) : null;
};

/** The list the app sent, checked: anything malformed is left out. */
export function parseTables(text: unknown): NearbyTable[] {
  if (typeof text !== "string") return [];
  try {
    const list: unknown = JSON.parse(text);
    if (!Array.isArray(list)) return [];
    return list.flatMap((t): NearbyTable[] => {
      if (typeof t !== "object" || t === null) return [];
      const { code, host, address, port, game } = t as Record<string, unknown>;
      if (typeof code !== "string" || !/^[A-Z]{4}$/.test(code) || typeof address !== "string" || !privateAddress(address)) return [];
      if (typeof port !== "number" || !Number.isInteger(port) || port <= 0 || port > 65535) return [];
      return [{ code, game: typeof game === "string" && /^[a-z0-9]{2,12}$/.test(game) ? game : "mahjong", host: typeof host === "string" ? host.slice(0, 20) : "", address, port }];
    });
  } catch {
    return [];
  }
}

/** Looks for tables of `game` while `active`; null when this page can't. */
export function useNearbyTables(active: boolean, game = "mahjong"): NearbyTable[] | null {
  const can = bridge() !== null;
  const [tables, setTables] = useState<NearbyTable[]>([]);
  useEffect(() => {
    const b = bridge();
    if (!active || !b) return undefined;
    (globalThis as { __slothLynxFind?: unknown }).__slothLynxFind = {
      event: (_kind: string, _id: number, text: string) => setTables(parseTables(text)),
    };
    try {
      b.discover();
    } catch {
      /* nothing found, then */
    }
    return () => {
      try {
        b.stopDiscovery();
      } catch {
        /* already stopped */
      }
      delete (globalThis as { __slothLynxFind?: unknown }).__slothLynxFind;
      setTables([]);
    };
  }, [active]);
  return can ? tables.filter((t) => t.game === game) : null;
}
