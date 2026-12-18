import { useEffect, useState } from "react";
import type { DuelAdapter, Side } from "@ourjong/duels";
import { useSettings } from "../../settings";
import { lanInvite } from "../../network/lanHost";
import { onlineServer } from "../../network/server";
import { remainingOnline, useDuelRoom } from "../../network/useDuelRoom";
import type { DuelNet } from "../../network/useDuelRoom";
import type { NetTarget } from "../../network/useMultiplayer";
import { resumeTarget } from "../../network/resume";
import { Panel, PanelButton } from "../Panel";

/**
 * Play Together for one board game's table (chess, go, xiangqi, shogi, othello, checkers): the
 * link, the invite this page was opened with, and what the table needs from the room while a
 * game is on: names, clocks and offers.
 */
export interface Together<G> {
  readonly net: DuelNet<G>;
  readonly target: NetTarget | null;
  readonly setTarget: (t: NetTarget | null) => void;
  readonly invite: { code: string; url: string } | null;
  /** The page started at this table again (after Android closed the app): going straight back. */
  readonly resumed: boolean;
  readonly serverUrl: string;
  /** A game is on with this device seated (the room has started). */
  readonly live: boolean;
  /** The link is up and the seat taken: moves can go (false while reconnecting). */
  readonly connected: boolean;
  /** "Ana (you)" or the other player's name, by side. */
  nameOf(side: Side): string;
  /** Clock time left for `side` now, or null with no clock. */
  clockOf(side: Side, now: number): number | null;
  /** The side whose clock runs. */
  readonly running: Side | null;
  /** An offer from the other player, waiting for an answer. */
  readonly incoming: "draw" | "rematch" | null;
  /** This device's own offer, waiting. */
  readonly outgoing: "draw" | "rematch" | null;
  /** Leaves the table (resigning a game in progress) and forgets the link. */
  leave(): void;
}

export function useTogether<G>(adapter: DuelAdapter<G>): Together<G> {
  const { serverUrl } = useSettings();
  const [invite] = useState(() => {
    const i = lanInvite();
    return i && i.game === adapter.kind ? { code: i.code, url: i.url } : null;
  });
  // Android closed the app mid-game a moment ago: straight back to the same table.
  const [resumedTarget] = useState(() => resumeTarget(adapter.kind, adapter as DuelAdapter<unknown>));
  const [target, setTarget] = useState<NetTarget | null>(resumedTarget);
  const net = useDuelRoom(adapter, target);
  const room = net.room;
  const live = !!(room && room.started && net.game !== null && net.mySide);
  const seatOf = (side: Side) => (room?.sides ? room.sides.indexOf(side) : -1);
  const offer = room?.offer ?? null;
  return {
    net,
    target,
    setTarget,
    invite,
    resumed: resumedTarget !== null,
    serverUrl: onlineServer(serverUrl),
    live,
    connected: net.status === "connected" && !net.joining,
    nameOf: (side) => {
      const i = seatOf(side);
      const seat = i >= 0 ? room?.seats[i] : undefined;
      if (!seat) return adapter.sideNames[side];
      return i === room!.yourSeat ? `${seat.name} (you)` : seat.connected ? seat.name : `${seat.name} (away)`;
    },
    clockOf: (side, now) => (room?.clock ? remainingOnline(room.clock, side, now + net.clockOffsetMs) : null),
    running: room?.clock?.running ?? null,
    incoming: offer && room && offer.from !== room.yourSeat ? offer.kind : null,
    outgoing: offer && room && offer.from === room.yourSeat ? offer.kind : null,
    leave: () => {
      net.leave();
      setTarget(null);
    },
  };
}

/** Keeps `now` ticking while a clock runs (for the countdown). */
export function useTicking(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [on]);
  return now;
}

/** The other player offers a draw: accept or decline. */
export function DrawOfferPanel({ glyph, from, onAnswer }: { glyph: string; from: string; onAnswer: (accept: boolean) => void }) {
  return (
    <Panel
      label="A draw is offered"
      glyph={glyph}
      title={`${from} offers a draw`}
      subtitle="Accept and the game ends level, or play on."
      actions={
        <>
          <PanelButton variant="pass" onClick={() => onAnswer(false)}>
            Decline
          </PanelButton>
          <PanelButton onClick={() => onAnswer(true)}>Accept the draw</PanelButton>
        </>
      }
    />
  );
}

/** The end card's rematch button over the network: ask, wait, or accept. */
export function rematchLabel(t: Together<unknown>): string {
  return t.incoming === "rematch" ? "Accept the rematch" : t.outgoing === "rematch" ? "Waiting for a yes…" : "Rematch";
}

/** Shown on the board while the link is down: moves wait until the seat is back. */
export const RECONNECTING = "Reconnecting to the table…";
