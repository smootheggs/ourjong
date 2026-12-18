import { useState } from "react";
import type { ReactNode } from "react";
import { INITIAL_MELD, MAX_PLAYERS, MIN_PLAYERS } from "@ourjong/rummy";
import type { BotLevel } from "@ourjong/rummy";
import { GameMenu, MenuChoice, MenuGroup } from "../ui/GameMenu";
import { COMPACT_QUERY, useMedia } from "../ui/useMedia";
import { Panel, PanelButton, RuleList } from "../ui/Panel";
import { RummyCoin } from "./RummyTile";
import { LEVEL_NAMES, NAME_MAX, TIMER_CHOICES, withPlayerCount, withSeat } from "./model";
import type { RummySetup, SeatKind } from "./model";

const LEVEL_HINTS: Record<BotLevel, string> = {
  1: "Plays what it sees, and rarely rearranges",
  2: "Lays down sets and adds to the table",
  3: "Rearranges the table to get rid of tiles",
};

/**
 * Setting up a game of Rummy Tiles, in the Mahjong menu's look: how many seats, who sits in each
 * (a person or a bot), how strong the bots are, and whether turns have a clock. Names are kept in
 * memory only.
 */
export function RummySetupScreen({
  setup,
  onSetup,
  onDeal,
  onHall,
  onResume,
  modeChoice,
  together = false,
}: {
  setup: RummySetup;
  onSetup: (setup: RummySetup) => void;
  onDeal: () => void;
  onHall: () => void;
  /** Back to a game in progress, when there is one. */
  onResume: (() => void) | null;
  /** Local Play / Play Together. */
  modeChoice?: ReactNode;
  /** Play Together is chosen: the seats are set in the waiting room instead. */
  together?: boolean;
}) {
  const [rules, setRules] = useState(false);
  const compact = useMedia(COMPACT_QUERY);
  const tiny = useMedia("(max-height: 700px)");
  const people = setup.seats.filter((s) => s.kind === "person").length;
  const bots = setup.seats.length - people;
  const tagline = people > 1 ? `Pass & Play · ${people} at the table${bots ? ` and ${bots} bot${bots > 1 ? "s" : ""}` : ""}` : `Runs and groups · first meld ${INITIAL_MELD}`;
  return (
    <>
      <GameMenu
        label="Rummy Tiles"
        coin={<RummyCoin size={tiny ? 48 : compact ? 56 : 84} />}
        title="Rummy Tiles"
        tagline={tagline}
        primary={
          <MenuChoice
            label="Number of players"
            showLabel={false}
            value={setup.seats.length}
            onChange={(n) => onSetup(withPlayerCount(setup, n))}
            options={Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ value: MIN_PLAYERS + i, label: `${MIN_PLAYERS + i} players` }))}
          />
        }
        startLabel="Deal"
        onStart={onDeal}
        onResume={onResume}
        onHall={onHall}
        links={[{ label: "How it plays", onClick: () => setRules(true) }]}
      >
        {modeChoice}
        {!together && (
          <MenuGroup label="Seats">
            <div className="rs-seats">
              {setup.seats.map((seat, i) => (
                <div key={i} className="rs-seat">
                  {seat.kind === "person" ? (
                    <>
                      <label htmlFor={`rummy-seat-${i}`} className="ojk-sr">
                        Seat {i + 1} name
                      </label>
                      <input
                        id={`rummy-seat-${i}`}
                        className="rs-input"
                        value={seat.name}
                        maxLength={NAME_MAX}
                        autoComplete="off"
                        placeholder={i === 0 ? "Your name (optional)" : `Player ${i + 1}`}
                        onChange={(e) => onSetup(withSeat(setup, i, { name: e.target.value }))}
                      />
                    </>
                  ) : (
                    <span className="rs-bot">Bot · {LEVEL_NAMES[setup.botLevel]}</span>
                  )}
                  {i === 0 ? (
                    <span className="rs-note">Holds the tablet</span>
                  ) : (
                    <MenuChoice<SeatKind>
                      label={`Seat ${i + 1}`}
                      showLabel={false}
                      value={seat.kind}
                      onChange={(kind) => onSetup(withSeat(setup, i, { kind }))}
                      options={[
                        { value: "person", label: "Person" },
                        { value: "bot", label: "Bot" },
                      ]}
                    />
                  )}
                </div>
              ))}
            </div>
          </MenuGroup>
        )}
        {!together && people > 1 && <p className="rs-pass">The rack hides between turns until the next player taps to see theirs.</p>}
        {!together && bots > 0 && (
          <MenuChoice<BotLevel>
            label="AI difficulty"
            value={setup.botLevel}
            onChange={(botLevel) => onSetup({ ...setup, botLevel })}
            options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVEL_NAMES[l], hint: LEVEL_HINTS[l] }))}
            showHint
          />
        )}
        {!together && (
          <MenuChoice
            label="Turn clock"
            value={setup.timer}
            onChange={(timer) => onSetup({ ...setup, timer })}
            showHint
            options={TIMER_CHOICES.map((t) => ({ value: t, label: t === 0 ? "Off" : `${t / 60} min`, hint: t === 0 ? "No clock" : "When time runs out, the turn is undone and a tile drawn" }))}
          />
        )}
      </GameMenu>
      <style>{SETUP_CSS}</style>
      {rules && (
        <Panel
          label="How Rummy Tiles plays"
          mark={<RummyCoin size={44} />}
          title="How it plays"
          onDismiss={() => setRules(false)}
          actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}
        >
          <RuleList
            items={[
              "106 tiles: 1 to 13 in four colours, twice over, and two jokers (★). Everyone starts with 14.",
              "A run is three or more of one colour in a row; a group is three or four of one number in different colours.",
              `Your first turn on the table needs sets worth ${INITIAL_MELD} or more, from your own rack.`,
              "After that, rearrange anything on the table, as long as every set is whole when you tap Done.",
              "Can't play? Draw a tile. First to empty their rack wins the round; what's left on the other racks is the score (a joker costs 30).",
            ]}
          />
        </Panel>
      )}
    </>
  );
}

const SETUP_CSS = `
.rs-seats { display: flex; flex-direction: column; gap: 6px; width: min(460px, calc(100vw - 32px)); }
.rs-seat { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 4px 4px 4px 12px; border-radius: 18px; background: rgba(var(--th-lo-rgb, 0,0,0), 0.3); box-shadow: inset 0 1px 3px rgba(var(--th-lo-rgb, 0,0,0), 0.4); box-sizing: border-box; }
.rs-seat > div { margin-top: 0 !important; flex: none; }
.rs-input { flex: 1; min-width: 0; height: 40px; border-radius: 12px; border: 1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14); background: rgba(var(--th-lo-rgb, 0,0,0), 0.2); color: var(--th-ink, #f4efe0); font: inherit; font-size: 16px; padding: 0 12px; }
.rs-input::placeholder { color: rgba(var(--th-ink-rgb, 244,239,224), 0.5); }
.rs-bot { flex: 1; min-width: 0; text-align: left; font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rs-note { flex: none; padding: 0 12px; font-size: 13px; color: rgba(var(--th-ink-rgb, 244,239,224), 0.66); }
@media (max-width: 599px), (max-height: 820px) {
  .rs-seats { gap: 4px; }
  .rs-seat { min-height: 44px; padding: 2px 2px 2px 10px; }
  .rs-seat [role="radio"] { min-height: 36px !important; padding: 0 12px !important; }
  .rs-input { height: 36px; }
}
@media (max-height: 700px) {
  .ojm-menu [role="group"][aria-label="Seats"] > span:first-child { display: none; }
  .rs-seats { gap: 3px; }
  .rs-seat { min-height: 40px; }
  .rs-seat [role="radio"] { min-height: 32px !important; }
  .rs-input { height: 32px; }
}
@media (max-height: 560px) and (min-width: 640px) {
  .rs-seats { width: 100%; gap: 2px; }
  .rs-seat { min-height: 36px; }
  .rs-seat [role="radio"] { min-height: 30px !important; }
  .rs-input { height: 30px; }
}
.rs-pass { margin: 2px 0 0; max-width: 360px; font-size: 0.8rem; line-height: 1.4; color: rgba(var(--th-ink-rgb, 244,239,224), 0.66); }
`;
