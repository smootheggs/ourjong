import { INITIAL_MELD, MAX_PLAYERS, MIN_PLAYERS } from "@ourjong/rummy";
import type { BotLevel } from "@ourjong/rummy";
import { GlassButton, Glass, GoldButton, Row, Screen, SectionLabel, Segmented } from "../ui/kit";
import { CREAM, INK, INK_DIM, SANS, SERIF } from "../ui/theme";
import { RummyCoin } from "./RummyTile";
import { LEVEL_NAMES, NAME_MAX, TIMER_CHOICES, withPlayerCount, withSeat } from "./model";
import type { RummySetup, SeatKind } from "./model";

/**
 * Setting up a game of Rummy Tiles: how many seats, who sits in each (a person or a bot), how
 * strong the bots are, and whether turns have a clock. Names are kept in memory only.
 */
export function RummySetupScreen({
  setup,
  onSetup,
  onDeal,
  onHall,
  onResume,
}: {
  setup: RummySetup;
  onSetup: (setup: RummySetup) => void;
  onDeal: () => void;
  onHall: () => void;
  /** Back to a game in progress, when there is one. */
  onResume: (() => void) | null;
}) {
  const people = setup.seats.filter((s) => s.kind === "person").length;
  return (
    <Screen label="Rummy Tiles" maxWidth={640}>
      <header style={{ display: "flex", alignItems: "center", minHeight: 56 }}>
        <button
          type="button"
          className="ojk-btn"
          onClick={onHall}
          aria-label="Back to the Game Hall"
          style={{ display: "flex", alignItems: "center", gap: 4, minHeight: 44, border: "none", background: "transparent", color: INK, fontFamily: SANS, fontSize: 15, fontWeight: 600, cursor: "pointer", padding: 0 }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
          Game Hall
        </button>
      </header>

      <div className="ojk-rise" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, textAlign: "center", marginTop: 4 }}>
        <RummyCoin size={84} />
        <h1 style={{ margin: "12px 0 0", fontFamily: SERIF, fontSize: "clamp(32px, 7vw, 44px)", fontWeight: 700, color: CREAM }}>Rummy Tiles</h1>
        <p style={{ margin: 0, fontSize: 15, color: INK_DIM, maxWidth: 440, lineHeight: 1.45 }}>
          Runs and groups, a first meld of {INITIAL_MELD}, and a table you rearrange as you go.
        </p>
      </div>

      <SectionLabel>Players</SectionLabel>
      <Segmented
        label="Number of players"
        value={setup.seats.length}
        onChange={(n) => onSetup(withPlayerCount(setup, n))}
        choices={Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ value: MIN_PLAYERS + i, label: `${MIN_PLAYERS + i} players` }))}
      />
      <Glass as="div" style={{ padding: "0 14px", marginTop: 10 }}>
        {setup.seats.map((seat, i) => (
          <Row key={i} last={i === setup.seats.length - 1}>
            {seat.kind === "person" ? (
              <>
                <label htmlFor={`rummy-seat-${i}`} className="ojk-sr">
                  Seat {i + 1} name
                </label>
                <input
                  id={`rummy-seat-${i}`}
                  className="ojk-input ojk-focus"
                  value={seat.name}
                  maxLength={NAME_MAX}
                  autoComplete="off"
                  placeholder={i === 0 ? "Your name (optional)" : `Player ${i + 1}`}
                  onChange={(e) => onSetup(withSeat(setup, i, { name: e.target.value }))}
                  style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 12, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(0,0,0,0.22)", color: INK, fontFamily: SANS, fontSize: 16, padding: "0 12px" }}
                />
              </>
            ) : (
              <span style={{ flex: 1, fontSize: 16, fontWeight: 600 }}>Bot · {LEVEL_NAMES[setup.botLevel]}</span>
            )}
            {i === 0 ? (
              <span style={{ fontSize: 13, color: INK_DIM, width: 150, textAlign: "right" }}>Holds the tablet</span>
            ) : (
              <div style={{ width: 170 }}>
                <Segmented<SeatKind>
                  label={`Seat ${i + 1}`}
                  value={seat.kind}
                  onChange={(kind) => onSetup(withSeat(setup, i, { kind }))}
                  choices={[
                    { value: "person", label: "Person" },
                    { value: "bot", label: "Bot" },
                  ]}
                />
              </div>
            )}
          </Row>
        ))}
      </Glass>
      {people > 1 && (
        <p style={{ margin: "8px 4px 0", fontSize: 13, color: INK_DIM }}>Pass & Play: the rack hides between turns until the next player taps to see theirs.</p>
      )}

      {setup.seats.some((s) => s.kind === "bot") && (
        <>
          <SectionLabel>Bots</SectionLabel>
          <Segmented<BotLevel>
            label="Bot strength"
            value={setup.botLevel}
            onChange={(botLevel) => onSetup({ ...setup, botLevel })}
            choices={([1, 2, 3] as const).map((level) => ({ value: level, label: LEVEL_NAMES[level] }))}
          />
        </>
      )}

      <SectionLabel>Turn clock</SectionLabel>
      <Segmented
        label="Turn clock"
        value={setup.timer}
        onChange={(timer) => onSetup({ ...setup, timer })}
        choices={TIMER_CHOICES.map((t) => ({ value: t, label: t === 0 ? "Off" : `${t / 60}m`, hint: t === 0 ? "No clock" : "When time runs out the turn is undone and a tile drawn" }))}
      />

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 24 }}>
        <GoldButton onClick={onDeal}>Deal</GoldButton>
        {onResume && <GlassButton onClick={onResume}>Back to the game in progress</GlassButton>}
      </div>

      <SectionLabel>How it plays</SectionLabel>
      <Glass as="div" style={{ padding: "12px 16px" }}>
        <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 14, lineHeight: 1.5, color: INK }}>
          <li>106 tiles: 1 to 13 in four colours, twice over, and two jokers (★). Everyone starts with 14.</li>
          <li>
            A <strong>run</strong> is three or more of one colour in a row; a <strong>group</strong> is three or four of one number in different colours.
          </li>
          <li>Your first turn on the table needs sets worth {INITIAL_MELD} or more, from your own rack.</li>
          <li>After that, rearrange anything on the table, as long as every set is whole when you tap Done.</li>
          <li>Can't play? Draw a tile. First to empty their rack wins the round; what's left on the other racks is the score (a joker costs 30).</li>
        </ul>
      </Glass>
    </Screen>
  );
}
