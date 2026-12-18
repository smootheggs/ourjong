import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { FormEvent } from "react";
import { GO_SIZES } from "@ourjong/duels";
import type { DuelAdapter, Side } from "@ourjong/duels";
import type { DuelStateMessage } from "@ourjong/rooms";
import type { NetTarget } from "../network/useMultiplayer";
import type { DuelNet } from "../network/useDuelRoom";
import { canHostOnLan, lanHost } from "../network/lanHost";
import type { HostedGame, LanAddress } from "../network/lanHost";
import type { ConnectionStatus } from "../network/useMultiplayer";
import { appCanJoin, parseTableAddress } from "../network/appSocket";
import { useNearbyTables } from "../network/nearby";
import { cleanCode, randomCode, rememberName, savedName } from "../network/names";
import { MenuChoice } from "../ui/GameMenu";
import { Glass, GlassButton, GoldButton, Screen, ScreenHeader, SectionLabel, TextButton, Title } from "../ui/kit";
import { QrCode } from "../ui/QrCode";
import { GOLD_SOFT, INK, INK_DIM, LINE } from "../ui/theme";
import { COMPACT_QUERY, useMedia } from "../ui/useMedia";

/**
 * Play Together for the two-player board games: where to sit (host on this Wi-Fi, a table found
 * nearby or typed in, or a four-letter code online), then the waiting room: the two seats, the
 * host's choices (who plays which side, the clock, Go's board size) and Start.
 *
 * The parent shows the board once the host has started (net.room.started).
 */
export interface DuelLobbyProps {
  readonly adapter: DuelAdapter<unknown>;
  readonly net: DuelNet<unknown>;
  readonly target: NetTarget | null;
  readonly onTarget: (target: NetTarget | null) => void;
  readonly title: string;
  readonly glyph: string;
  /** This page was opened from a host's code for this game. */
  readonly invite: { code: string; url: string } | null;
  /** The online game server, or "". */
  readonly serverUrl: string;
  readonly onBack: () => void;
}

const CLOCKS = [
  { value: "none", label: "No clock" },
  { value: "5+0", label: "5 min" },
  { value: "10+5", label: "10 + 5" },
  { value: "15+10", label: "15 + 10" },
] as const;

export function DuelLobby(props: DuelLobbyProps) {
  const { adapter, net } = props;
  return (
    <TableLobby
      {...props}
      hosted={adapter}
      players="two devices"
      waiting={(address, compact, leave) => <DuelWaitingRoom adapter={adapter} room={net.room!} address={address} compact={compact} net={net} onLeave={leave} />}
    />
  );
}

/** What the lobby needs from any table's network hook (duels, hidden-hand tables). */
export interface LobbyNet {
  readonly status: ConnectionStatus;
  readonly joining: boolean;
  readonly error: string | null;
  readonly room: { readonly code: string; readonly yourSeat: number } | null;
  join(code: string, name: string): void;
  leave(): void;
}

export interface TableLobbyProps {
  readonly hosted: HostedGame;
  readonly net: LobbyNet;
  readonly target: NetTarget | null;
  readonly onTarget: (target: NetTarget | null) => void;
  readonly title: string;
  readonly glyph: string;
  readonly invite: { code: string; url: string } | null;
  readonly serverUrl: string;
  readonly onBack: () => void;
  /** "two devices", "several devices". */
  readonly players: string;
  /** The waiting room, once seated: the LAN address (hosting), compact layout, and leave. */
  readonly waiting: (address: LanAddress | null, compact: boolean, leave: () => void) => ReactNode;
}

/**
 * Where to sit for any table played across devices: host on this Wi-Fi, a table found nearby or
 * typed in, or a four-letter code online; then the table's own waiting room.
 */
export function TableLobby({ hosted, net, target, onTarget, title, glyph, invite, serverUrl, onBack, players, waiting }: TableLobbyProps) {
  const adapter = hosted;
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState("");
  const [hostError, setHostError] = useState<string | null>(null);
  const [address, setAddress] = useState<LanAddress | null>(lanHost.address);
  const [addressText, setAddressText] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [byAddress, setByAddress] = useState(false);
  const compact = useMedia(COMPACT_QUERY);
  const canHost = canHostOnLan();
  const canJoinHere = appCanJoin();
  const pendingJoin = useRef<string | null>(null);
  const seated = net.room !== null;

  // Hosting: once the loopback link is up, the host opens a table of its own.
  const hostJoined = useRef(false);
  useEffect(() => {
    if (target?.kind !== "lan-host") {
      hostJoined.current = false;
      return;
    }
    if (net.status === "connected" && !seated && !net.joining && !hostJoined.current) {
      hostJoined.current = true;
      net.join(randomCode(), name.trim());
    }
  }, [target, net, name, seated]);

  useEffect(() => {
    if (pendingJoin.current && net.status === "connected" && !seated && !net.joining) {
      const c = pendingJoin.current;
      pendingJoin.current = null;
      net.join(c, name.trim());
    }
  }, [net, name, seated]);

  const hostCode = target?.kind === "lan-host" ? (net.room?.code ?? null) : null;
  useEffect(() => {
    if (hostCode) lanHost.announce(hostCode, name.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostCode]);

  const nearby = useNearbyTables(canJoinHere && !seated && !invite && target?.kind !== "lan-host", adapter.kind);

  const host = () => {
    setHostError(null);
    try {
      setAddress(lanHost.start(adapter));
      rememberName(name.trim());
      onTarget({ kind: "lan-host" });
    } catch (error) {
      setHostError(error instanceof Error ? error.message : "This tablet can't host right now.");
    }
  };
  const joinTable = (url: string, tableCode: string) => {
    rememberName(name.trim());
    if (target?.kind !== "lan-guest" || target.url !== url) onTarget({ kind: "lan-guest", url });
    pendingJoin.current = tableCode;
  };
  const joinByAddress = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseTableAddress(addressText);
    if (!parsed) {
      setAddressError("Type what's under the host's code, like 192.168.1.20:8765/?table=ABCD.");
      return;
    }
    setAddressError(null);
    joinTable(parsed.url, parsed.code);
  };
  const joinOnline = (event: FormEvent) => {
    event.preventDefault();
    if (!/^[A-Z]{4}$/.test(code) || !serverUrl) return;
    rememberName(name.trim());
    if (target?.kind !== "online") onTarget({ kind: "online", url: serverUrl });
    pendingJoin.current = code;
  };
  const leave = () => {
    net.leave();
    pendingJoin.current = null;
    if (target?.kind === "lan-host") {
      lanHost.stop();
      setAddress(null);
    }
    onTarget(null);
  };
  const back = () => {
    if (!seated) leave();
    onBack();
  };

  const status =
    target === null
      ? null
      : net.status === "connected"
        ? net.joining
          ? "Taking a seat…"
          : null
        : net.status === "connecting"
          ? target.kind === "online"
            ? "Reaching the game server…"
            : "Reaching the table…"
          : null;

  return (
    <Screen felt="table" maxWidth={560} label="Play together">
      <ScreenHeader glyph={glyph} onBack={back} backLabel={`Back to the ${title} menu`} />
      <Title sub={seated ? (net.room!.yourSeat === 0 ? "You're the host" : "Waiting for the host to start") : `${title} on ${players}`}>Play together</Title>

      {seated ? (
        waiting(target?.kind === "lan-host" ? address : null, compact, leave)
      ) : (
        <>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: "4px 0 12px" }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: INK_DIM }}>Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 20))} placeholder="Player" autoComplete="nickname" maxLength={20} style={input} />
          </label>

          {invite ? (
            <Glass style={card}>
              <h2 style={h2}>Join the table</h2>
              <p style={note}>
                You opened table <b style={{ letterSpacing: "0.12em" }}>{invite.code}</b> from the host's code. Pick a name and sit down.
              </p>
              <GoldButton onClick={() => joinTable(invite.url, invite.code)} disabled={net.joining} style={{ width: "100%" }}>
                {net.joining ? "Taking a seat…" : `Join table ${invite.code}`}
              </GoldButton>
            </Glass>
          ) : (
            <>
              <SectionLabel>On this Wi-Fi</SectionLabel>
              <Glass style={card}>
                {canHost ? (
                  <>
                    <p style={note}>This tablet hosts. The other player scans its code with a phone camera, or finds it under Tables nearby in their SlothLynx app. Nothing goes over the internet.</p>
                    <GoldButton onClick={host} disabled={target?.kind === "lan-host"} style={{ width: "100%" }}>
                      {target?.kind === "lan-host" ? "Opening the table…" : "Host a table"}
                    </GoldButton>
                  </>
                ) : (
                  <p style={note}>To join a table on this Wi-Fi, scan the host's code with your phone camera. Hosting needs the SlothLynx app on Android.</p>
                )}
                {hostError && (
                  <p role="alert" style={errorText}>
                    {hostError}
                  </p>
                )}
                {canJoinHere && (
                  <div role="region" aria-label="Tables nearby" style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: `1px solid ${LINE}`, paddingTop: 12 }}>
                    <span style={label}>Tables nearby</span>
                    {nearby && nearby.length > 0 ? (
                      nearby.map((t) => (
                        <div key={`${t.address}:${t.port}:${t.code}`} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                            <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.12em", color: GOLD_SOFT }}>{t.code}</span>
                            <span style={{ fontSize: 13, color: INK_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {t.host ? `${t.host}'s table` : "A table"} · {t.address}
                            </span>
                          </span>
                          <GoldButton
                            onClick={() => joinTable(`ws://${t.address}:${t.port}/room`, t.code)}
                            disabled={net.joining}
                            label={`Join table ${t.code}${t.host ? ` hosted by ${t.host}` : ""}`}
                            style={{ flex: "none", minWidth: 96 }}
                          >
                            Join
                          </GoldButton>
                        </div>
                      ))
                    ) : (
                      <p style={note}>Looking for {title} tables on this Wi-Fi…</p>
                    )}
                    {byAddress ? (
                      <form onSubmit={joinByAddress} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <input
                          aria-label="Table address"
                          value={addressText}
                          onChange={(e) => {
                            setAddressText(e.target.value.slice(0, 80));
                            setAddressError(null);
                          }}
                          placeholder="192.168.1.20:8765/?table=ABCD"
                          inputMode="url"
                          autoComplete="off"
                          spellCheck={false}
                          style={{ ...input, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 15 }}
                        />
                        <GlassButton type="submit" disabled={net.joining} style={{ borderRadius: 999 }}>
                          Join by address
                        </GlassButton>
                        {addressError && (
                          <p role="alert" style={errorText}>
                            {addressError}
                          </p>
                        )}
                      </form>
                    ) : (
                      <TextButton onClick={() => setByAddress(true)} style={{ alignSelf: "flex-start" }}>
                        Not listed? Type its address
                      </TextButton>
                    )}
                  </div>
                )}
              </Glass>

              <SectionLabel>Online</SectionLabel>
              <Glass style={card}>
                {serverUrl ? (
                  <form onSubmit={joinOnline} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <p style={note}>Agree a four-letter code with the other player; the first to use it opens the table. Through {new URL(serverUrl).host}.</p>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        aria-label="Room code"
                        value={code}
                        onChange={(e) => setCode(cleanCode(e.target.value))}
                        placeholder="ABCD"
                        autoCapitalize="characters"
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={4}
                        style={{ ...input, flex: 1, minWidth: 0, textAlign: "center", letterSpacing: "0.3em", fontWeight: 700 }}
                      />
                      <GlassButton onClick={() => setCode(randomCode())} style={{ flex: "none", borderRadius: 999 }}>
                        New code
                      </GlassButton>
                    </div>
                    <GoldButton type="submit" disabled={!/^[A-Z]{4}$/.test(code) || net.joining} style={{ width: "100%" }}>
                      {net.joining ? "Joining…" : "Join room"}
                    </GoldButton>
                  </form>
                ) : (
                  <p style={note}>Playing over the internet needs a game server: add its address in Settings (Table).</p>
                )}
              </Glass>
            </>
          )}
          {status && (
            <p role="status" style={{ ...note, textAlign: "center", marginTop: 12 }}>
              {status}
            </p>
          )}
          {net.error && (
            <p role="alert" style={{ ...errorText, textAlign: "center", marginTop: 8 }}>
              {net.error}
            </p>
          )}
        </>
      )}
    </Screen>
  );
}

function DuelWaitingRoom({
  adapter,
  room,
  address,
  compact,
  net,
  onLeave,
}: {
  adapter: DuelAdapter<unknown>;
  room: DuelStateMessage;
  address: LanAddress | null;
  compact: boolean;
  net: DuelNet<unknown>;
  onLeave: () => void;
}) {
  const isHost = room.yourSeat === 0;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const link = address ? `${address.origin}/?table=${room.code}&game=${adapter.kind}` : null;
  const second: Side = adapter.first === "w" ? "b" : "w";
  const hostPlays = room.settings.hostSide === "first" ? adapter.sideNames[adapter.first] : room.settings.hostSide === "second" ? adapter.sideNames[second] : "Either side";
  const clockLabel = CLOCKS.find((c) => c.value === room.settings.clock)?.label ?? "No clock";
  const size = room.settings.options.size;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 8 : 12 }}>
      {link && (
        <Glass label="How to join" style={{ ...card, flexDirection: "row", alignItems: "center", gap: compact ? 12 : 16, padding: compact ? 12 : 16 }}>
          <QrCode text={link} size={compact ? 132 : 172} label={`QR code to join table ${room.code}`} />
          <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>Scan to join</span>
            <span style={note}>On the same Wi-Fi, point a phone camera here, or find the table in the SlothLynx app. Or open:</span>
            <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 14, color: GOLD_SOFT, overflowWrap: "anywhere" }}>{link.replace(/^http:\/\//, "")}</span>
          </div>
        </Glass>
      )}

      <Glass label="Seats" style={{ ...card, gap: 0, padding: "4px 14px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0 6px" }}>
          <span style={label}>Table</span>
          <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: "0.2em", color: GOLD_SOFT }} aria-label={`Room code ${room.code.split("").join(" ")}`}>
            {room.code}
          </span>
        </div>
        {[0, 1].map((i) => {
          const seat = room.seats[i];
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: compact ? 40 : 50, borderTop: `1px solid ${LINE}` }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: seat ? 600 : 400, color: seat ? INK : INK_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {seat ? `${seat.name}${i === room.yourSeat ? " (you)" : ""}` : "Waiting for a player…"}
              </span>
              {seat && <span style={{ fontSize: 12, color: INK_DIM }}>{i === 0 ? "Host" : seat.connected ? "Here" : "Away"}</span>}
            </div>
          );
        })}
      </Glass>

      {isHost ? (
        <Glass label="Host's choices" style={{ ...card, alignItems: "center", gap: compact ? 2 : 6, padding: compact ? "8px 12px 12px" : 16 }}>
          <MenuChoice<"first" | "second" | "random">
            label="You play"
            value={room.settings.hostSide}
            onChange={(hostSide) => net.settle({ hostSide })}
            options={[
              { value: "first", label: adapter.sideNames[adapter.first] },
              { value: "second", label: adapter.sideNames[second] },
              { value: "random", label: "Either" },
            ]}
          />
          <MenuChoice<string> label="Clock" value={room.settings.clock} onChange={(clock) => net.settle({ clock })} options={CLOCKS.map((c) => ({ value: c.value, label: c.label }))} />
          {adapter.kind === "backgammon" && (
            <>
              <MenuChoice<number>
                label="Match"
                value={room.settings.options.length ?? 3}
                onChange={(length) => net.settle({ options: { length, cube: room.settings.options.cube ?? 1 } })}
                options={[1, 3, 5, 7].map((n) => ({ value: n, label: n === 1 ? "1 game" : `To ${n}` }))}
              />
              <MenuChoice<number>
                label="Cube"
                value={room.settings.options.cube ?? 1}
                onChange={(cube) => net.settle({ options: { length: room.settings.options.length ?? 3, cube } })}
                options={[
                  { value: 1, label: "Doubling cube" },
                  { value: 0, label: "No cube" },
                ]}
              />
            </>
          )}
          {adapter.kind === "go" && (
            <MenuChoice<number> label="Board" value={size ?? 9} onChange={(s) => net.settle({ options: { size: s } })} options={GO_SIZES.map((s) => ({ value: s, label: `${s}×${s}` }))} />
          )}
          <GoldButton onClick={net.start} disabled={room.seats.length < 2} style={{ width: "100%", marginTop: 8 }}>
            {room.seats.length < 2 ? "Waiting for a second player" : "Start"}
          </GoldButton>
        </Glass>
      ) : (
        <Glass style={{ ...card, alignItems: "center" }}>
          <span style={{ ...note, textAlign: "center" }}>
            Host plays: {hostPlays} · {clockLabel.toLowerCase()}
            {adapter.kind === "go" && size ? ` · ${size}×${size}` : ""}
            {adapter.kind === "backgammon"
              ? ` · ${room.settings.options.length === 1 ? "1 game" : `to ${room.settings.options.length ?? 3}`}${room.settings.options.cube === 0 ? ", no cube" : ""}`
              : ""}
          </span>
          <span style={{ ...note, textAlign: "center" }}>The host starts the game.</span>
        </Glass>
      )}

      {net.error && (
        <p role="alert" style={{ ...errorText, textAlign: "center" }}>
          {net.error}
        </p>
      )}
      <TextButton
        onClick={() => {
          if (!confirmLeave && isHost && address) {
            setConfirmLeave(true);
            return;
          }
          onLeave();
        }}
        style={{ alignSelf: "center" }}
      >
        {confirmLeave ? "Tap again: the table closes" : isHost && address ? "Close the table" : "Leave the table"}
      </TextButton>
    </div>
  );
}

const card = { padding: 16, display: "flex", flexDirection: "column" as const, gap: 12 };
const h2 = { margin: 0, fontSize: 18, fontWeight: 700 };
const note = { margin: 0, fontSize: 14, lineHeight: 1.45, color: INK_DIM };
const label = { fontSize: 13, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" as const, color: INK_DIM };
const errorText = { margin: 0, fontSize: 14, lineHeight: 1.4, color: "var(--th-danger, #fecaca)" };
const input = {
  height: 48,
  padding: "0 16px",
  borderRadius: 999,
  border: `1px solid ${LINE}`,
  background: "rgba(var(--th-lo-rgb, 0,0,0), 0.25)",
  color: INK,
  font: "inherit",
  fontSize: 16,
  outline: "none",
  boxSizing: "border-box" as const,
};
export const lobbyStyles = { card, note, label, errorText };
