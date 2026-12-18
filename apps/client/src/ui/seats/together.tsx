import { useState } from "react";
import type { ReactNode } from "react";
import { MenuChoice } from "../GameMenu";
import { SeatLobby } from "../../components/SeatLobby";
import type { SeatLobbyProps } from "../../components/SeatLobby";
import type { SeatAdapter } from "@ourjong/seats";
import { useSettings } from "../../settings";
import { lanHost, lanInvite } from "../../network/lanHost";
import { onlineServer } from "../../network/server";
import { useSeatRoom } from "../../network/useSeatRoom";
import type { SeatNet } from "../../network/useSeatRoom";
import type { NetTarget } from "../../network/useMultiplayer";
import { resumeTarget } from "../../network/resume";

/**
 * Play Together for a table with hidden hands: the link, the invite this page was opened with,
 * and what the table needs while a game is on. The game it shows is `view`: the same shape as
 * the solo game, turned so this device sits at seat 0 with the others' hands face down.
 */
export interface SeatTogether<G> {
  readonly net: SeatNet<G>;
  readonly target: NetTarget | null;
  readonly setTarget: (t: NetTarget | null) => void;
  readonly invite: { code: string; url: string } | null;
  readonly resumed: boolean;
  readonly serverUrl: string;
  /** A game is on with this device seated. */
  readonly live: boolean;
  /** The link is up and the seat taken: moves can go. */
  readonly connected: boolean;
  /** The view of the game, or null when not live. */
  readonly view: G | null;
  /** Names by seat as the view sees them: you first. */
  readonly names: string[];
  /** This device hosts the table (only the host deals again). */
  readonly isHost: boolean;
  leave(): void;
}

export function useSeatTogether<G>(adapter: SeatAdapter<G>): SeatTogether<G> {
  const { serverUrl } = useSettings();
  const [invite] = useState(() => {
    const i = lanInvite();
    return i && i.game === adapter.kind ? { code: i.code, url: i.url } : null;
  });
  const [resumedTarget] = useState(() => resumeTarget(adapter.kind, adapter as SeatAdapter<unknown>));
  const [target, setTarget] = useState<NetTarget | null>(resumedTarget);
  const net = useSeatRoom(adapter, target);
  const room = net.room;
  const live = !!(room && room.started && net.view !== null);
  return {
    net,
    target,
    setTarget,
    invite,
    resumed: resumedTarget !== null,
    serverUrl: onlineServer(serverUrl),
    live,
    connected: net.status === "connected" && !net.joining,
    view: live ? net.view : null,
    names: room && room.started ? room.seats.map((s, i) => (i === 0 ? "You" : s.connected ? s.name : `${s.name} (away)`)) : [],
    isHost: room?.yourSeat === 0,
    leave: () => {
      net.leave();
      setTarget(null);
    },
  };
}

/* ---------- One table's Play Together, start to finish ---------- */

export interface SeatPlay<G> {
  readonly together: SeatTogether<G>;
  /** A game is on across devices: draw `together.view`, send actions, no local bots. */
  readonly online: boolean;
  /** The menu's choice: this device alone, or Play Together. */
  readonly mode: "local" | "together";
  /** The menu's "Local Play / Play Together" choice. */
  readonly modeChoice: ReactNode;
  /** The waiting room or "where to sit", when it is open (draw it instead of the table). */
  readonly lobby: ReactNode;
  openLobby(): void;
  /** Sends an action (once the link is up). */
  act(action: string): void;
  /** Leaves the table (a bot takes the seat) and closes it when hosting. */
  leave(): void;
}

export interface SeatPlayOptions {
  readonly title: string;
  readonly glyph: string;
  /** "Two to four devices: online or on this Wi-Fi". */
  readonly hint?: string;
  readonly choices?: SeatLobbyProps["choices"];
  readonly summary?: SeatLobbyProps["summary"];
}

export function useSeatPlay<G>(adapter: SeatAdapter<G>, options: SeatPlayOptions): SeatPlay<G> {
  const together = useSeatTogether(adapter);
  const [mode, setMode] = useState<"local" | "together">(() => (together.invite || together.resumed ? "together" : "local"));
  const [lobbyOpen, setLobbyOpen] = useState(() => together.invite !== null || together.resumed);
  const online = together.live;
  const leave = () => {
    if (together.target?.kind === "lan-host") lanHost.stop();
    together.leave();
    setLobbyOpen(false);
  };
  const many = adapter.seats.max > 2;
  return {
    together,
    online,
    mode,
    modeChoice: (
      <MenuChoice<"local" | "together">
        label="Table"
        showLabel={false}
        value={mode}
        onChange={setMode}
        options={[
          { value: "local", label: "Local Play", hint: many ? "You and the bots" : "You against the bot" },
          { value: "together", label: "Play Together", hint: options.hint ?? (many ? `Up to ${adapter.seats.max} devices, bots in empty seats` : "Two devices: online or on this Wi-Fi") },
        ]}
      />
    ),
    lobby:
      lobbyOpen && !online ? (
        <SeatLobby
          adapter={adapter as SeatAdapter<unknown>}
          net={together.net as SeatNet<unknown>}
          target={together.target}
          onTarget={together.setTarget}
          title={options.title}
          glyph={options.glyph}
          invite={together.invite}
          serverUrl={together.serverUrl}
          onBack={() => setLobbyOpen(false)}
          choices={options.choices}
          summary={options.summary}
        />
      ) : null,
    openLobby: () => setLobbyOpen(true),
    act: (action) => {
      if (together.connected) together.net.act(action);
    },
    leave,
  };
}
