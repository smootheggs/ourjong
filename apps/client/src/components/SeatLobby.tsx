import { useState } from "react";
import type { ReactNode } from "react";
import type { SeatAdapter } from "@ourjong/seats";
import type { SeatStateMessage } from "@ourjong/rooms";
import type { NetTarget } from "../network/useMultiplayer";
import type { SeatNet } from "../network/useSeatRoom";
import type { LanAddress } from "../network/lanHost";
import { MenuChoice } from "../ui/GameMenu";
import { Glass, GoldButton, TextButton } from "../ui/kit";
import { QrCode } from "../ui/QrCode";
import { GOLD_SOFT, INK, INK_DIM, LINE } from "../ui/theme";
import { TableLobby, lobbyStyles } from "./DuelLobby";

const { card, note, label, errorText } = lobbyStyles;

/**
 * Play Together for the tables with hidden hands (cards, tiles, dice): the shared "where to sit",
 * then a waiting room of N seats. Whoever isn't here when the host starts is played by a bot.
 */
export interface SeatLobbyProps {
  readonly adapter: SeatAdapter<unknown>;
  readonly net: SeatNet<unknown>;
  readonly target: NetTarget | null;
  readonly onTarget: (target: NetTarget | null) => void;
  readonly title: string;
  readonly glyph: string;
  readonly invite: { code: string; url: string } | null;
  readonly serverUrl: string;
  readonly onBack: () => void;
  /** The game's own choices for the host (deals, target score…); options is the current set. */
  readonly choices?: (options: Readonly<Record<string, number>>, set: (patch: Record<string, number>) => void) => ReactNode;
  /** A line for guests about what the host chose. */
  readonly summary?: (options: Readonly<Record<string, number>>) => string;
}

export function SeatLobby(props: SeatLobbyProps) {
  const { adapter, net } = props;
  const many = adapter.seats.max > 2 ? "several devices" : "two devices";
  return (
    <TableLobby
      {...props}
      hosted={adapter}
      players={many}
      waiting={(address, compact, leave) => (
        <SeatWaitingRoom adapter={adapter} room={net.room!} address={address} compact={compact} net={net} onLeave={leave} choices={props.choices} summary={props.summary} />
      )}
    />
  );
}

const LEVELS = [
  { value: 1, label: "Easy" },
  { value: 2, label: "Steady" },
  { value: 3, label: "Sharp" },
];

function SeatWaitingRoom({
  adapter,
  room,
  address,
  compact,
  net,
  onLeave,
  choices,
  summary,
}: {
  adapter: SeatAdapter<unknown>;
  room: SeatStateMessage;
  address: LanAddress | null;
  compact: boolean;
  net: SeatNet<unknown>;
  onLeave: () => void;
  choices: SeatLobbyProps["choices"];
  summary: SeatLobbyProps["summary"];
}) {
  const isHost = room.yourSeat === 0;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const link = address ? `${address.origin}/?table=${room.code}&game=${adapter.kind}` : null;
  const options = room.settings.options;
  const set = (patch: Record<string, number>) => net.settle({ options: { ...options, ...patch } });
  const empty = room.settings.players - room.seats.length;
  const hasLevel = "level" in options;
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
        {Array.from({ length: room.settings.players }, (_, i) => {
          const seat = room.seats[i];
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: compact ? 38 : 46, borderTop: `1px solid ${LINE}` }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: seat ? 600 : 400, color: seat ? INK : INK_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {seat ? `${seat.name}${i === room.yourSeat ? " (you)" : ""}` : "Open · a bot plays if no one sits"}
              </span>
              {seat && <span style={{ fontSize: 12, color: INK_DIM }}>{i === 0 ? "Host" : seat.connected ? "Here" : "Away"}</span>}
            </div>
          );
        })}
      </Glass>

      {isHost ? (
        <Glass label="Host's choices" style={{ ...card, alignItems: "center", gap: compact ? 2 : 6, padding: compact ? "8px 12px 12px" : 16 }}>
          {adapter.seats.min < adapter.seats.max && (
            <MenuChoice<number>
              label="Players"
              value={room.settings.players}
              onChange={(players) => net.settle({ players })}
              options={Array.from({ length: adapter.seats.max - adapter.seats.min + 1 }, (_, k) => adapter.seats.min + k)
                .filter((n) => n >= room.seats.length && (!adapter.allowedPlayers || adapter.allowedPlayers.includes(n)))
                .map((n) => ({ value: n, label: String(n) }))}
            />
          )}
          {choices?.(options, set)}
          {hasLevel && empty > 0 && <MenuChoice<number> label="Bots" value={options.level ?? 2} onChange={(level) => set({ level })} options={LEVELS} />}
          <GoldButton onClick={net.start} style={{ width: "100%", marginTop: 8 }}>
            {empty > 0 ? `Start · ${empty} bot${empty === 1 ? "" : "s"}` : "Start"}
          </GoldButton>
        </Glass>
      ) : (
        <Glass style={{ ...card, alignItems: "center" }}>
          {summary && <span style={{ ...note, textAlign: "center" }}>{summary(options)}</span>}
          <span style={{ ...note, textAlign: "center" }}>The host starts the game. Open seats get bots.</span>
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
