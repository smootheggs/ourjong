import type { DuelAdapter, DuelKind } from "@ourjong/duels";
import { RoomHub } from "./hub.ts";
import type { HubTransport, ServerEvent } from "./hub.ts";
import type { Room, RoomManager } from "./room.ts";
import { DuelHub, DuelRooms } from "./duel.ts";
import { SeatHub, SeatRooms } from "./seats.ts";
import type { SeatAdapter, SeatKind } from "@ourjong/seats";
import { LIMITS } from "./protocol.ts";

/**
 * Every kind of table one host runs: mahjong rooms (RoomHub) and, if adapters are given, the
 * two-player board games (DuelHub). Messages go to one or the other by name ("duel_…" to the
 * board games). A connection that hasn't sat down anywhere after `idleBeforeJoinMs` is cut off.
 */
export interface TableHubOptions {
  duels?: Readonly<Partial<Record<DuelKind, DuelAdapter<unknown>>>>;
  /** The hidden-hand tables this host runs (card games, tiles…). */
  seats?: Readonly<Partial<Record<SeatKind, SeatAdapter<unknown>>>>;
  idleBeforeJoinMs?: number;
  now?: () => number;
}

export class TableHub {
  readonly mahjong: RoomHub;
  readonly duels: DuelHub | null;
  readonly seats: SeatHub | null;
  private readonly rooms: RoomManager;
  private readonly transport: HubTransport;
  private readonly idleMs: number;
  private readonly idle = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(rooms: RoomManager, transport: HubTransport, options: TableHubOptions = {}) {
    this.rooms = rooms;
    this.transport = transport;
    this.idleMs = options.idleBeforeJoinMs ?? LIMITS.idleBeforeJoinMs;
    this.mahjong = new RoomHub(rooms, transport, { idleBeforeJoinMs: 0, ...(options.now ? { now: options.now } : {}) });
    this.duels = options.duels
      ? new DuelHub(new DuelRooms(options.duels, options.now ? { now: options.now } : {}), {
          send: (id, event, data) => transport.send(id, event as ServerEvent, data),
          close: (id) => transport.close(id),
        })
      : null;
    this.seats = options.seats
      ? new SeatHub(new SeatRooms(options.seats, options.now ? { now: options.now } : {}), {
          send: (id, event, data) => transport.send(id, event as ServerEvent, data),
          close: (id) => transport.close(id),
        })
      : null;
  }

  open(connId: string): void {
    this.mahjong.open(connId);
    this.duels?.open(connId);
    this.seats?.open(connId);
    if (this.idleMs > 0) {
      const timer = setTimeout(() => {
        this.idle.delete(connId);
        const seated = this.rooms.sessionOf(connId) !== undefined || this.duels?.rooms.sessionOf(connId) !== undefined || this.seats?.rooms.sessionOf(connId) !== undefined;
        if (!seated) this.transport.close(connId);
      }, this.idleMs);
      (timer as { unref?: () => void }).unref?.();
      this.idle.set(connId, timer);
    }
  }

  message(connId: string, event: string, payload: unknown): void {
    if (event.startsWith("duel_")) this.duels?.message(connId, event, payload);
    else if (event.startsWith("seat_")) this.seats?.message(connId, event, payload);
    else this.mahjong.message(connId, event, payload);
  }

  closed(connId: string): void {
    const timer = this.idle.get(connId);
    if (timer) clearTimeout(timer);
    this.idle.delete(connId);
    this.mahjong.closed(connId);
    this.duels?.closed(connId);
    this.seats?.closed(connId);
  }

  tick(): void {
    this.mahjong.tick();
    this.duels?.tick();
    this.seats?.tick();
  }

  broadcastState(room: Room): void {
    this.mahjong.broadcastState(room);
  }

  /** Every room this host runs, as plain JSON (see RoomManager.snapshot). */
  snapshot(): { mahjong: unknown; duels: unknown; seats: unknown } {
    return { mahjong: this.rooms.snapshot(), duels: this.duels?.rooms.snapshot() ?? null, seats: this.seats?.rooms.snapshot() ?? null };
  }

  /** Takes back a snapshot after the host's page restarted. Returns how many rooms came back. */
  restore(snapshot: unknown): number {
    const s = (snapshot ?? {}) as { mahjong?: unknown; duels?: unknown; seats?: unknown };
    return this.rooms.restore(s.mahjong) + (this.duels?.rooms.restore(s.duels) ?? 0) + (this.seats?.rooms.restore(s.seats) ?? 0);
  }

  /** Clears the board-game rooms everyone has left. */
  prune(): void {
    this.duels?.rooms.prune();
    this.seats?.rooms.prune();
  }
}
