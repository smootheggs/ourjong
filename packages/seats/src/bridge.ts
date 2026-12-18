import { bridge as br } from "@ourjong/cardgames";
import type { SeatAdapter } from "./types.ts";
import { TRICK_PAUSE_MS, cardsById, hide, turnSeat, turnSeats, turnTeams } from "./types.ts";

/**
 * Bridge for four seats (0 and 2 against 1 and 3), four deals of Chicago, as its table keeps it.
 * The declarer plays dummy's cards. Actions: "call pass|dbl|rdbl|<level><C|D|H|S|NT>",
 * "play <id>" (from the hand whose turn it is), "next" (the next deal).
 */
export interface BridgeGame {
  readonly deal: br.BridgeDeal;
  readonly level: br.BridgeLevel;
  /** North–South (0 and 2) and East–West totals. */
  readonly totals: readonly [number, number];
  readonly scored: boolean;
  /** The last deal's result: North–South's score, and a line about it. */
  readonly last: { readonly ns: number; readonly text: string } | null;
}

const NAMES = ["South", "West", "North", "East"];
const contractText = (c: br.Contract) => `${c.level}${br.STRAIN_SYMBOL[c.strain]}${c.doubled === 2 ? "XX" : c.doubled === 1 ? "X" : ""} by ${NAMES[c.declarer]}`;

/** The result line, as seen by `seat`'s side (seat 0 is always "South" to its viewer). */
function resultText(d: br.BridgeDeal): { ns: number; text: string } {
  if (d.phase === "passed" || !d.contract) return { ns: 0, text: "Passed out" };
  const r = br.dealResult(d);
  const c = d.contract;
  const over = r.tricks - (c.level + 6);
  return { ns: r.ns, text: `${contractText(c)}${over === 0 ? " made" : over > 0 ? ` made +${over}` : ` down ${-over}`}: ${r.ns >= 0 ? `us +${r.ns}` : `them +${-r.ns}`}` };
}

export function settleBridge(g: BridgeGame): BridgeGame {
  const d = g.deal;
  if ((d.phase !== "done" && d.phase !== "passed") || g.scored) return g;
  const last = resultText(d);
  return { ...g, totals: [g.totals[0] + Math.max(0, last.ns), g.totals[1] + Math.max(0, -last.ns)], scored: true, last };
}

/** Text to a call ("pass", "dbl", "rdbl", "3NT", "1H"), or null. */
function parseCall(text: string): br.Call | null {
  if (text === "pass") return br.PASS;
  if (text === "dbl") return br.DOUBLE;
  if (text === "rdbl") return br.REDOUBLE;
  const m = /^([1-7])(C|D|H|S|NT)$/.exec(text);
  return m ? br.bid(Number(m[1]), m[2] as br.Strain) : null;
}
export const callAction = (c: br.Call) => `call ${"bid" in c ? `${c.bid.level}${c.bid.strain}` : "pass" in c ? "pass" : "double" in c ? "dbl" : "rdbl"}`;

const finished = (g: BridgeGame) => g.scored && g.deal.number >= 4;
const level = (n: unknown): 1 | 2 | 3 => (n === 1 || n === 3 ? n : 2);
const trickSeats = <T extends { seat: number }>(trick: readonly T[], viewer: number) => trick.map((p) => ({ ...p, seat: turnSeat(p.seat, viewer, 4) }));

export const bridgeSeats: SeatAdapter<BridgeGame> = {
  kind: "bridge",
  seats: { min: 4, max: 4 },
  options: (raw) => {
    const o = typeof raw === "object" && raw !== null ? (raw as { level?: unknown }) : {};
    return { level: level(o.level) };
  },
  newGame: (o, _p, rng) => ({ deal: br.dealBridge(1, rng), level: level(o.level), totals: [0, 0], scored: false, last: null }),
  toAct: (g) => {
    const d = g.deal;
    if (finished(g)) return [];
    if (d.phase === "done" || d.phase === "passed") return [0, 1, 2, 3];
    return [d.phase === "play" ? br.controller(d, d.turn) : d.turn];
  },
  act: (g, seat, action, rng) => {
    const d = g.deal;
    if (finished(g)) return null;
    if (action === "next") return d.phase === "done" || d.phase === "passed" ? { ...g, deal: br.dealBridge(d.number + 1, rng), scored: false } : null;
    const [verb, arg] = action.split(" ");
    if (verb === "call" && d.phase === "auction" && d.turn === seat) {
      const call = parseCall(arg ?? "");
      return call && br.legalCalls(d).some((c) => br.callText(c) === br.callText(call)) ? settleBridge({ ...g, deal: br.makeCall(d, call) }) : null;
    }
    if (verb === "play" && d.phase === "play" && br.controller(d, d.turn) === seat) {
      const card = cardsById(br.bridgePlayable(d), [arg ?? ""])?.[0];
      return card ? settleBridge({ ...g, deal: br.playBridge(d, card) }) : null;
    }
    return null;
  },
  bot: (g, seat, lv, rng) => {
    const d = g.deal;
    if (finished(g)) return null;
    if (d.phase === "auction") return d.turn === seat ? callAction(br.bridgeBotCall(d, lv)) : null;
    if (d.phase === "play" && br.controller(d, d.turn) === seat) return `play ${br.bridgeBotPlay(d, lv, rng).id}`;
    return null;
  },
  view: (g, seat) => {
    const d = g.deal;
    const t = (s: number) => turnSeat(s, seat, 4);
    const dummy = br.dummyShown(d) ? br.dummyOf(d) : null;
    const deal: br.BridgeDeal = {
      ...d,
      dealer: t(d.dealer),
      vulnerable: turnTeams(d.vulnerable, seat) as unknown as [boolean, boolean],
      hands: turnSeats(
        d.hands.map((h, i) => (i === seat || i === dummy ? [...h] : hide(h, i))),
        seat,
      ),
      calls: d.calls.map((c) => ({ ...c, seat: t(c.seat) })),
      contract: d.contract ? { ...d.contract, declarer: t(d.contract.declarer) } : null,
      turn: t(d.turn),
      trick: trickSeats(d.trick, seat),
      tricks: turnTeams(d.tricks, seat) as unknown as [number, number],
      lastTrick: d.lastTrick ? trickSeats(d.lastTrick, seat) : null,
      log: trickSeats(d.log, seat),
    };
    return {
      ...g,
      deal,
      totals: turnTeams(g.totals, seat) as unknown as [number, number],
      last: g.last ? (g.deal.phase === "done" || g.deal.phase === "passed" ? resultText(deal) : { ns: seat % 2 ? -g.last.ns : g.last.ns, text: g.last.text }) : null,
    };
  },
  over: finished,
  pause: (g) => (g.deal.phase !== "auction" && g.deal.trick.length === 0 && g.deal.lastTrick ? TRICK_PAUSE_MS : undefined),
};
