import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { TURN_TIME_OPTIONS_MS } from "../network/useMultiplayer";
import type { Multiplayer, NetTarget, RoomSummary } from "../network/useMultiplayer";
import { canHostOnLan, lanHost } from "../network/lanHost";
import type { LanAddress } from "../network/lanHost";
import { appCanJoin, parseTableAddress } from "../network/appSocket";
import { useNearbyTables } from "../network/nearby";
import { MenuChoice } from "../ui/GameMenu";
import { Glass, GlassButton, GoldButton, Screen, ScreenHeader, SectionLabel, TextButton, Title } from "../ui/kit";
import { QrCode } from "../ui/QrCode";
import { GOLD_SOFT, INK, INK_DIM, LINE, SERIF } from "../ui/theme";
import { COMPACT_QUERY, useMedia } from "../ui/useMedia";

/**
 * Play together (mahjong at one table, from several devices). Two ways in:
 *
 * - On this Wi-Fi: this tablet hosts (the SlothLynx app serves the game on the local network)
 *   and everyone else scans its code with their phone camera: no app, no account, no internet.
 *   Devices with the app find the table under "Tables nearby" (or type its address) and join
 *   from the app itself.
 * - Online: through a game server (set up once in Settings), with a four-letter room code.
 *
 * Then the waiting room: who has sat down, the host's choices (rules, turn clock) and Start,
 * which puts bots in any empty seat. The game starts by itself when the fourth person sits down.
 */
export interface LobbyProps {
  readonly net: Multiplayer;
  readonly target: NetTarget | null;
  readonly onTarget: (target: NetTarget | null) => void;
  /** This page was opened from a host's code: join that table. */
  readonly invite: { code: string; url: string } | null;
  /** The online game server from Settings, or "". */
  readonly serverUrl: string;
  readonly onBack: () => void;
  readonly onSettings: () => void;
}

const WINDS = ["東", "南", "西", "北"] as const;
const WIND_NAMES = ["East", "South", "West", "North"] as const;
// No I or O: too easy to mistake for 1 and 0 when read out.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const NAME_KEY = "ourjong.name";

function randomCode(): string {
  const bytes = new Uint32Array(4);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 2 ** 32);
  }
  return Array.from(bytes, (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("");
}
const cleanCode = (value: string): string =>
  value
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase()
    .slice(0, 4);
const turnLabel = (ms: number): string => (ms <= 0 ? "No clock" : `${ms / 1000} s`);

function savedName(): string {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
function rememberName(name: string): void {
  try {
    window.localStorage.setItem(NAME_KEY, name);
  } catch {
    /* not remembering it is fine */
  }
}

export function Lobby({ net, target, onTarget, invite, serverUrl, onBack, onSettings }: LobbyProps) {
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState("");
  const [hostError, setHostError] = useState<string | null>(null);
  const [address, setAddress] = useState<LanAddress | null>(lanHost.address);
  const compact = useMedia(COMPACT_QUERY);
  // A tablet on its side: the waiting room in two columns, so it fits without scrolling.
  const wide = useMedia("(min-width: 900px) and (orientation: landscape)");
  const canHost = canHostOnLan();
  const canJoinHere = appCanJoin();
  const [addressText, setAddressText] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [byAddress, setByAddress] = useState(false);

  // A join asked for before the link was up goes out once it is.
  const pendingJoin = useRef<string | null>(null);

  // Hosting: as soon as the loopback link is up, the host opens a room of its own.
  const hostJoined = useRef(false);
  useEffect(() => {
    if (target?.kind !== "lan-host") {
      hostJoined.current = false;
      return;
    }
    if (net.status === "connected" && net.roomCode === null && !net.joining && !hostJoined.current) {
      hostJoined.current = true;
      net.join(randomCode(), name.trim());
    }
  }, [target, net, name]);

  const host = () => {
    setHostError(null);
    try {
      const where = lanHost.start();
      setAddress(where);
      rememberName(name.trim());
      onTarget({ kind: "lan-host" });
    } catch (error) {
      setHostError(error instanceof Error ? error.message : "This tablet can't host right now.");
    }
  };

  const joinInvite = (event?: FormEvent) => {
    event?.preventDefault();
    if (!invite) return;
    rememberName(name.trim());
    if (target?.kind !== "lan-guest") onTarget({ kind: "lan-guest", url: invite.url });
    pendingJoin.current = invite.code;
  };

  /** Joins a table another tablet hosts on this Wi-Fi, from inside the app. */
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

  useEffect(() => {
    if (pendingJoin.current && net.status === "connected" && net.roomCode === null && !net.joining) {
      const c = pendingJoin.current;
      pendingJoin.current = null;
      net.join(c, name.trim());
    }
  }, [net, name]);

  /** Leaves the table (and, for the host, closes it to the Wi-Fi). */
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
    if (net.roomCode === null) leave();
    onBack();
  };

  const inRoom = net.roomCode !== null && net.room !== null;
  // In the app: look for tables other tablets host, while choosing where to sit.
  const nearby = useNearbyTables(canJoinHere && !inRoom && !invite && target?.kind !== "lan-host");

  // Hosting: once the table has its code, other SlothLynx apps on the Wi-Fi can find it.
  const hostCode = target?.kind === "lan-host" ? net.roomCode : null;
  useEffect(() => {
    if (hostCode) lanHost.announce(hostCode, name.trim());
    // The name is read once, when the table opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostCode]);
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
    <Screen felt="table" maxWidth={wide && inRoom ? 1000 : 560} label="Play together">
      <ScreenHeader glyph="麻" onBack={back} backLabel="Back to the mahjong menu" />
      <Title sub={inRoom ? (net.room!.yourSeat === 0 ? "You're the host" : "Waiting for the host to start") : "Several devices, one table"}>Play together</Title>

      {inRoom ? (
        <WaitingRoom
          room={net.room!}
          address={target?.kind === "lan-host" ? address : null}
          compact={compact}
          wide={wide}
          onSettings={net.updateSettings}
          onStart={net.startNow}
          onLeave={leave}
          error={net.actionError ?? net.error}
        />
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
              <GoldButton onClick={() => joinInvite()} disabled={net.joining} style={{ width: "100%" }}>
                {net.joining ? "Taking a seat…" : `Join table ${invite.code}`}
              </GoldButton>
            </Glass>
          ) : (
            <>
              <SectionLabel>On this Wi-Fi</SectionLabel>
              <Glass style={card}>
                {canHost ? (
                  <>
                    <p style={note}>
                      This tablet hosts. Others scan its code with their phone camera (no app or account needed) or find it under Tables nearby in their SlothLynx app. Nothing goes over the internet.
                    </p>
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
                    <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: INK_DIM }}>Tables nearby</span>
                    {nearby && nearby.length > 0 ? (
                      nearby.map((table) => (
                        <div key={`${table.address}:${table.port}:${table.code}`} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                            <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.12em", color: GOLD_SOFT }}>{table.code}</span>
                            <span style={{ fontSize: 13, color: INK_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {table.host ? `${table.host}'s table` : "A table"} · {table.address}
                            </span>
                          </span>
                          <GoldButton
                            onClick={() => joinTable(`ws://${table.address}:${table.port}/room`, table.code)}
                            disabled={net.joining}
                            label={`Join table ${table.code}${table.host ? ` hosted by ${table.host}` : ""}`}
                            style={{ flex: "none", minWidth: 96 }}
                          >
                            Join
                          </GoldButton>
                        </div>
                      ))
                    ) : (
                      <p style={note}>Looking for tables on this Wi-Fi… A tablet that hosts shows up here.</p>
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
                    <p style={note}>Agree a four-letter code; the first to use it opens the room. Through {new URL(serverUrl).host}.</p>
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
                  <>
                    <p style={note}>Playing over the internet needs a game server. Add its address in Settings (Table), then come back here.</p>
                    <GlassButton onClick={onSettings} style={{ alignSelf: "flex-start", borderRadius: 999 }}>
                      Open Settings
                    </GlassButton>
                  </>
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

function WaitingRoom({
  room,
  address,
  compact,
  wide,
  onSettings,
  onStart,
  onLeave,
  error,
}: {
  room: RoomSummary;
  address: LanAddress | null;
  compact: boolean;
  wide: boolean;
  onSettings: Multiplayer["updateSettings"];
  onStart: Multiplayer["startNow"];
  onLeave: () => void;
  error: string | null;
}) {
  const isHost = room.yourSeat === 0;
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const empty = 4 - room.seats.length;
  const link = address ? `${address.origin}/?table=${room.code}` : null;
  const rules = room.settings.rules ?? "hk";

  return (
    <div style={wide ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 16, alignItems: "start" } : { display: "flex", flexDirection: "column", gap: compact ? 8 : 12 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: compact ? 8 : 12, minWidth: 0 }}>
        {link && (
          <Glass label="How to join" style={{ ...card, flexDirection: "row", alignItems: "center", gap: compact ? 12 : 16, padding: compact ? 12 : 16 }}>
            <QrCode text={link} size={compact ? 132 : 184} label={`QR code to join table ${room.code}`} />
            <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
              <span style={{ fontSize: 15, fontWeight: 700 }}>Scan to join</span>
              <span style={note}>On the same Wi-Fi, point a phone camera here. Or open:</span>
              <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 14, color: GOLD_SOFT, overflowWrap: "anywhere" }}>{link.replace(/^http:\/\//, "")}</span>
            </div>
          </Glass>
        )}

        <Glass label="Seats" style={{ ...card, gap: 0, padding: "4px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0 6px" }}>
            <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: INK_DIM }}>Table</span>
            <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: "0.2em", color: GOLD_SOFT }} aria-label={`Room code ${room.code.split("").join(" ")}`}>
              {room.code}
            </span>
          </div>
          {WINDS.map((wind, i) => {
            const seat = room.seats.find((s) => s.seat === i);
            return (
              <div key={wind} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: compact ? 40 : 50, borderTop: `1px solid ${LINE}` }}>
                <span aria-label={WIND_NAMES[i]} style={{ width: 28, fontFamily: SERIF, fontSize: 20, fontWeight: 900, color: seat ? GOLD_SOFT : INK_DIM, textAlign: "center" }}>
                  {wind}
                </span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: seat ? 600 : 400, color: seat ? INK : INK_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {seat ? `${seat.name}${seat.seat === room.yourSeat ? " (you)" : ""}` : "Empty"}
                </span>
                {seat && <span style={{ fontSize: 12, color: INK_DIM }}>{seat.bot ? "Bot" : seat.seat === 0 ? "Host" : seat.connected ? "Here" : "Away"}</span>}
              </div>
            );
          })}
        </Glass>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: compact ? 8 : 12, minWidth: 0 }}>
        {isHost ? (
          <Glass label="Host's choices" style={{ ...card, alignItems: "center", gap: compact ? 2 : 6, padding: compact ? "8px 12px 12px" : 16 }}>
            <MenuChoice<"hk" | "tw" | "jp">
              label="Rules"
              value={rules}
              onChange={(r) => onSettings({ rules: r })}
              options={[
                { value: "hk", label: "香港 HK" },
                { value: "tw", label: "台灣 TW" },
                { value: "jp", label: "立直 Riichi" },
              ]}
            />
            <MenuChoice<number>
              label="Turn clock"
              value={room.settings.turnTimeMs}
              onChange={(turnTimeMs) => onSettings({ turnTimeMs })}
              options={TURN_TIME_OPTIONS_MS.map((ms) => ({ value: ms, label: turnLabel(ms) }))}
            />
            {empty > 0 && (
              <MenuChoice<1 | 2 | 3>
                label={`Bots for the ${empty} empty seat${empty > 1 ? "s" : ""}`}
                value={level}
                onChange={setLevel}
                options={[
                  { value: 1, label: "Novice" },
                  { value: 2, label: "Intermediate" },
                  { value: 3, label: "Expert" },
                ]}
              />
            )}
            <GoldButton onClick={() => onStart(level)} style={{ width: "100%", marginTop: 8 }}>
              {empty > 0 ? `Start with ${empty} bot${empty > 1 ? "s" : ""}` : "Start"}
            </GoldButton>
            {!compact && <span style={{ ...note, textAlign: "center" }}>Or wait: the game starts by itself when the fourth person sits down.</span>}
          </Glass>
        ) : (
          <Glass style={{ ...card, alignItems: "center" }}>
            <span style={{ ...note, textAlign: "center" }}>
              {rules === "tw" ? "Taiwanese 16-tile" : rules === "jp" ? "Japanese Riichi" : "Hong Kong Old Style"} · {turnLabel(room.settings.turnTimeMs).toLowerCase()}
            </span>
            <span style={{ ...note, textAlign: "center" }}>The host starts the game, with bots in any empty seat.</span>
          </Glass>
        )}

        {error && (
          <p role="alert" style={{ ...errorText, textAlign: "center" }}>
            {error}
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
          {confirmLeave ? "Tap again: everyone leaves the table" : isHost && address ? "Close the table" : "Leave the table"}
        </TextButton>
      </div>
    </div>
  );
}

const card = { padding: 16, display: "flex", flexDirection: "column" as const, gap: 12 };
const h2 = { margin: 0, fontSize: 18, fontWeight: 700 };
const note = { margin: 0, fontSize: 14, lineHeight: 1.45, color: INK_DIM };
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
