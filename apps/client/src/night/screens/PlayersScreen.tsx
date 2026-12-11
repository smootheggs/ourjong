import { useState } from "react";
import { MAX_PLAYERS, addPlayer, movePlayer, nameProblem, removePlayer } from "@ourjong/night";
import type { NightPlayer } from "@ourjong/night";
import { GoldButton, Glass, PlayerToken, ScreenHeader, SectionLabel, Title, Toggle } from "../../ui/kit";
import { INK, INK_DIM, SANS } from "../../ui/theme";
import { colourOf } from "../parts";

/** Who's playing tonight (mockup "Players · phone"). Names stay in memory unless the group is saved. */
export function PlayersScreen({
  players,
  onPlayers,
  saveGroup,
  groupName,
  onSaveGroup,
  onGroupName,
  onDone,
}: {
  players: readonly NightPlayer[];
  onPlayers: (players: readonly NightPlayer[]) => void;
  saveGroup: boolean;
  groupName: string;
  onSaveGroup: (on: boolean) => void;
  onGroupName: (name: string) => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [tried, setTried] = useState(false);
  const problem = nameProblem(players, draft);

  const add = () => {
    setTried(true);
    if (problem !== null) return;
    onPlayers(addPlayer(players, draft));
    setDraft("");
    setTried(false);
  };

  return (
    <>
      <ScreenHeader glyph="夜" title="Players" onBack={onDone} backLabel="Back to Game Night" />
      <Title sub="Names stay on this device. Move people to match the seating.">Who's playing tonight?</Title>

      {players.length > 0 && (
        <Glass as="div" style={{ padding: "0 14px", marginTop: 10 }}>
          <ul aria-label="Players, in seating order" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {players.map((p, i) => (
              <li key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 60, borderBottom: i === players.length - 1 ? "none" : "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }}>
                <PlayerToken name={p.name} colour={colourOf(p)} size={32} />
                <span style={{ flex: 1, fontSize: 16, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
                <IconButton label={`Move ${p.name} up`} disabled={i === 0} onClick={() => onPlayers(movePlayer(players, p.id, -1))} path="M6 15l6-6 6 6" />
                <IconButton label={`Move ${p.name} down`} disabled={i === players.length - 1} onClick={() => onPlayers(movePlayer(players, p.id, 1))} path="M6 9l6 6 6-6" />
                <IconButton label={`Remove ${p.name}`} onClick={() => onPlayers(removePlayer(players, p.id))} path="M6 6l12 12M18 6L6 18" />
              </li>
            ))}
          </ul>
        </Glass>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        style={{ marginTop: 12, display: "flex", gap: 8 }}
      >
        <label htmlFor="night-new-player" className="ojk-sr">
          New player's name
        </label>
        <input
          id="night-new-player"
          className="ojk-input ojk-focus"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={players.length >= MAX_PLAYERS ? "The table is full" : "Add a player"}
          disabled={players.length >= MAX_PLAYERS}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={40}
          aria-invalid={tried && problem !== null}
          aria-describedby="night-new-player-problem"
          style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 14, border: "1.5px dashed rgba(255,227,161,0.6)", background: "rgba(var(--th-lo-rgb, 0,0,0), 0.2)", color: INK, fontSize: 16, padding: "0 14px", fontFamily: SANS }}
        />
        <GoldButton type="submit" label="Add player" disabled={players.length >= MAX_PLAYERS} style={{ minHeight: 48, width: 48, padding: 0, borderRadius: 14, fontSize: 24 }}>
          +
        </GoldButton>
      </form>
      <p id="night-new-player-problem" role="status" style={{ margin: "6px 4px 0", minHeight: 18, fontSize: 13, color: "#ffb4c0" }}>
        {tried && problem}
      </p>

      <SectionLabel>Keep for next time</SectionLabel>
      <Glass style={{ padding: "4px 16px 10px" }}>
        <Toggle label="Save as a regular group" hint="Only then are these names kept on this device" checked={saveGroup} onChange={onSaveGroup} />
        {saveGroup && (
          <>
            <label htmlFor="night-group-name" style={{ display: "block", fontSize: 13, color: INK_DIM, margin: "6px 0" }}>
              Group name
            </label>
            <input
              id="night-group-name"
              className="ojk-input ojk-focus"
              value={groupName}
              onChange={(e) => onGroupName(e.target.value.slice(0, 24))}
              placeholder="Sunday dinners"
              style={{ width: "100%", height: 44, borderRadius: 12, border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.2)", background: "rgba(var(--th-lo-rgb, 0,0,0), 0.2)", color: INK, fontSize: 16, padding: "0 12px", fontFamily: SANS }}
            />
          </>
        )}
      </Glass>

      <div style={{ flex: 1, minHeight: 24 }} />
      <p style={{ margin: "0 0 10px", textAlign: "center", fontSize: 13, color: INK_DIM }}>
        {players.length === 1 ? "1 player" : `${players.length} players`}
      </p>
      <GoldButton onClick={onDone}>Let's play</GoldButton>
    </>
  );
}

function IconButton({ label, onClick, path, disabled }: { label: string; onClick: () => void; path: string; disabled?: boolean }) {
  return (
    <button type="button" className="ojk-btn" aria-label={label} onClick={onClick} disabled={disabled} style={{ width: 44, height: 44, border: 0, background: "transparent", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.7)", cursor: "pointer", padding: 0, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
}
