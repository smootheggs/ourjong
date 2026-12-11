import { useEffect, useRef } from "react";
import {
  DIE_SIDES,
  MAX_DICE,
  addDie,
  addRound,
  describeDice,
  formatClock,
  isRunning,
  leaders,
  newCountdown,
  pause,
  randomInt,
  remainingMs,
  nextSides,
  removeDie,
  removeRound,
  restart,
  rollDice,
  setDie,
  setScore,
  start,
  totals,
} from "@ourjong/night";
import type { NightPlayer, Rng } from "@ourjong/night";
import { Chip, Coin, GlassButton, GoldButton, Glass, Segmented } from "../../ui/kit";
import { CREAM, HAND, INK_DIM, SERIF } from "../../ui/theme";
import { chime, haptic } from "../../feedback";
import { DieFace, FirstPlayerWheel, Note, TimerRing } from "../parts";
import { useNow } from "../useNow";
import { TIMER_CHOICES } from "../kit";
import type { KitState } from "../kit";

/** The Night kit (mockup "Night kit · Y700 sideways"): score pad, dice, turn timer, who goes first. */
export function KitScreen({
  players,
  kit,
  onKit,
  rng,
  onBack,
  onFirstPlayer,
  onPlayers,
}: {
  players: readonly NightPlayer[];
  kit: KitState;
  onKit: (update: (kit: KitState) => KitState) => void;
  rng: Rng;
  onBack: () => void;
  onFirstPlayer: (index: number) => void;
  /** Opens the players screen (from the empty score pad). */
  onPlayers: () => void;
}) {
  const running = isRunning(kit.timer);
  const now = useNow(running);
  const left = remainingMs(kit.timer, now);

  // Time's up: chime and buzz once, then stop the clock.
  const rang = useRef(false);
  useEffect(() => {
    if (running && left === 0 && !rang.current) {
      rang.current = true;
      chime();
      haptic([60, 80, 60]);
      onKit((k) => ({ ...k, timer: pause(k.timer, Date.now()) }));
    }
    if (left > 0) rang.current = false;
  }, [running, left, onKit]);

  const turnPlayer = players.length > 0 ? players[kit.turn % players.length] : undefined;
  const t = totals(kit.pad);
  const lead = new Set(leaders(kit.pad));

  return (
    <>
      <header style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 64 }}>
        <Coin glyph="夜" size={48} onClick={onBack} label="Back to Game Night" />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 28, color: CREAM }}>Night kit</h1>
          <span style={{ fontSize: 14, color: INK_DIM }}>{players.length} players · everything stays until you leave Game Night</span>
        </div>
      </header>

      <div className="night-kit" style={{ marginTop: 12 }}>
        {/* ---- Score pad ---- */}
        <section
          aria-label="Score pad"
          className="night-kit-pad"
          style={{
            background: "#fbf4dd",
            backgroundImage: "repeating-linear-gradient(180deg, transparent 0 47px, rgba(30,90,168,0.10) 47px 48px)",
            borderRadius: 18,
            boxShadow: "0 8px 0 #c9bd98, 0 24px 50px rgba(var(--th-lo-rgb, 0,0,0), 0.45)",
            padding: "18px 18px 16px",
            color: "#2a2340",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            minWidth: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontFamily: SERIF, fontSize: 22, fontWeight: 700, color: "#3a2e1a" }}>Score pad</span>
            <span style={{ fontFamily: HAND, fontSize: 22, color: "#b23a52" }}>{kit.pad.lowWins ? "lowest total wins" : "highest total wins"}</span>
          </div>
          {players.length === 0 && (
            <button type="button" className="ojk-btn" onClick={onPlayers} style={{ ...paperButton(true), flex: "0 0 auto", minHeight: 56 }}>
              + Add tonight's players to keep score
            </button>
          )}
          <div style={{ overflowX: "auto", display: players.length === 0 ? "none" : undefined }}>
            <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", minWidth: 60 + players.length * 64 }}>
              <colgroup>
                <col style={{ width: 52 }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" style={{ fontSize: 12, color: "#8a7a5a", textAlign: "left" }}>Round</th>
                  {players.map((p) => (
                    <th key={p.id} scope="col" style={{ fontSize: 15, padding: "6px 2px", color: "#3a2e1a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kit.pad.rounds.map((row, r) => (
                  <tr key={r} style={{ borderTop: "1px solid rgba(58,46,26,0.15)" }}>
                    <th scope="row" style={{ fontSize: 13, fontWeight: 600, color: "#8a7a5a", textAlign: "left" }}>
                      R{r + 1}
                    </th>
                    {players.map((p, i) => (
                      <td key={p.id} style={{ padding: "2px 2px" }}>
                        <input
                          className="night-cell"
                          type="number"
                          inputMode="numeric"
                          aria-label={`Round ${r + 1}, ${p.name}`}
                          value={row[i] ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value;
                            onKit((k) => ({ ...k, pad: setScore(k.pad, r, i, raw === "" ? null : Number(raw)) }));
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr style={{ borderTop: "2px solid rgba(58,46,26,0.5)" }}>
                  <th scope="row" style={{ fontSize: 13, fontWeight: 700, color: "#3a2e1a", textAlign: "left" }}>
                    Total
                  </th>
                  {t.map((v, i) => (
                    <td key={i} style={{ textAlign: "center", fontFamily: HAND, fontSize: 30, fontWeight: 700, color: lead.has(i) ? "#1f7a4a" : "#2a2340" }}>
                      {v}
                      {lead.has(i) ? " ★" : ""}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ display: players.length === 0 ? "none" : "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="ojk-btn" onClick={() => onKit((k) => ({ ...k, pad: addRound(k.pad) }))} style={paperButton(true)}>
              + Round {kit.pad.rounds.length + 1}
            </button>
            <button
              type="button"
              className="ojk-btn"
              disabled={kit.pad.rounds.length <= 1}
              onClick={() => onKit((k) => ({ ...k, pad: removeRound(k.pad, k.pad.rounds.length - 1) }))}
              style={paperButton(false)}
            >
              Remove last round
            </button>
            <button type="button" className="ojk-btn" onClick={() => onKit((k) => ({ ...k, pad: { ...k.pad, lowWins: !k.pad.lowWins } }))} style={paperButton(false)} aria-pressed={kit.pad.lowWins}>
              {kit.pad.lowWins ? "Lowest wins" : "Highest wins"}
            </button>
          </div>
        </section>

        {/* ---- Dice ---- */}
        <Glass label="Dice" style={{ padding: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, minWidth: 0 }}>
          <span style={{ alignSelf: "flex-start", fontSize: 18, fontWeight: 700 }}>Dice</span>
          <div
            aria-live="polite"
            style={{
              width: "min(240px, 100%)",
              aspectRatio: "1",
              borderRadius: "50%",
              background: "radial-gradient(circle at 50% 45%, #1f6b53 0%, #134a39 60%, #0b2a21 100%)",
              boxShadow: "inset 0 0 0 8px rgba(154,100,16,0.55), inset 0 10px 30px rgba(var(--th-lo-rgb, 0,0,0), 0.5)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              alignContent: "center",
              gap: 10,
              padding: 30,
              boxSizing: "border-box",
            }}
          >
            {kit.dice.map((sides, i) => (
              <button
                type="button"
                key={`${kit.rollId}-${i}`}
                className={kit.roll ? "night-roll ojk-btn" : "ojk-btn"}
                aria-label={`Die ${i + 1}: d${sides}. Tap for a d${nextSides(sides)}`}
                onClick={() => onKit((k) => ({ ...k, dice: setDie(k.dice, i, nextSides(sides)), roll: null }))}
                style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}
              >
                <DieFace sides={sides} face={kit.roll?.faces[i] ?? (sides === 6 ? 6 : sides)} size={kit.dice.length > 3 ? 44 : 60} rotate={((i * 37 + kit.rollId * 13) % 24) - 12} />
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, minHeight: 56 }}>
            {kit.roll ? (
              <>
                <span style={{ fontFamily: SERIF, fontSize: 52, fontWeight: 700, color: "var(--th-gold, #ffd978)", lineHeight: 1 }}>{kit.roll.total}</span>
                <span style={{ fontSize: 15, color: INK_DIM }}>
                  {kit.roll.faces.join(" + ")}
                  {kit.roll.doubles ? " · doubles!" : ""}
                </span>
              </>
            ) : (
              <span style={{ fontSize: 15, color: INK_DIM }}>{describeDice(kit.dice)}</span>
            )}
          </div>
          {/* The dice in play: tap one to change its kind, ✕ to take it off the table. */}
          <div role="list" aria-label="Your dice" style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
            {kit.dice.map((sides, i) => (
              <span key={i} role="listitem" style={{ display: "inline-flex", alignItems: "center", borderRadius: 999, border: "1px solid rgba(242,177,52,0.55)", background: "rgba(242,177,52,0.12)", overflow: "hidden" }}>
                <button
                  type="button"
                  className="ojk-btn"
                  onClick={() => onKit((k) => ({ ...k, dice: setDie(k.dice, i, nextSides(sides)), roll: null }))}
                  aria-label={`Die ${i + 1} is a d${sides}; change to d${nextSides(sides)}`}
                  style={{ minHeight: 40, padding: "0 10px 0 14px", border: 0, background: "transparent", color: "var(--th-gold-soft, #ffe3a1)", fontSize: 15, fontWeight: 700, cursor: "pointer" }}
                >
                  d{sides}
                </button>
                {kit.dice.length > 1 && (
                  <button
                    type="button"
                    className="ojk-btn"
                    onClick={() => onKit((k) => ({ ...k, dice: removeDie(k.dice, i), roll: null }))}
                    aria-label={`Remove die ${i + 1}, the d${sides}`}
                    style={{ minHeight: 40, minWidth: 34, padding: "0 10px 0 4px", border: 0, background: "transparent", color: INK_DIM, fontSize: 16, cursor: "pointer" }}
                  >
                    ✕
                  </button>
                )}
              </span>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
            {DIE_SIDES.map((sides) => (
              <Chip key={sides} on={false} label={`Add a d${sides}`} onClick={() => onKit((k) => ({ ...k, dice: addDie(k.dice, sides), roll: null }))}>
                + d{sides}
              </Chip>
            ))}
          </div>
          <span style={{ fontSize: 13, color: INK_DIM, textAlign: "center" }}>
            {kit.dice.length >= MAX_DICE ? "Six dice at most. " : ""}Tap a die to change its kind. Your dice are kept for next time.
          </span>
          <div style={{ flex: 1 }} />
          <GoldButton
            style={{ width: "100%" }}
            onClick={() => {
              haptic([16, 24, 8]);
              onKit((k) => ({ ...k, roll: rollDice(k.dice, rng), rollId: k.rollId + 1 }));
            }}
          >
            Roll
          </GoldButton>
        </Glass>

        {/* ---- Timer and first player ---- */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <Glass label="Turn timer" style={{ padding: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <span style={{ alignSelf: "flex-start", fontSize: 18, fontWeight: 700 }}>Turn timer</span>
            <TimerRing fraction={left / kit.timer.durationMs} label={formatClock(left)} />
            <span style={{ fontSize: 14, color: INK_DIM }}>
              {turnPlayer ? `${turnPlayer.name}'s turn` : "Add players to take turns"}
              {left === 0 ? " · time's up!" : ""}
            </span>
            <div style={{ width: "100%", maxWidth: 320 }}>
            <Segmented
              label="Time per turn"
              value={kit.timer.durationMs}
              onChange={(ms) => onKit((k) => ({ ...k, timer: newCountdown(ms) }))}
              choices={TIMER_CHOICES.map((ms) => ({ value: ms, label: ms < 60_000 ? `${ms / 1000}s` : `${ms / 60_000}m` }))}
            />
            </div>
            <div style={{ display: "flex", gap: 8, width: "100%" }}>
              <GlassButton style={{ flex: 1 }} onClick={() => onKit((k) => ({ ...k, timer: isRunning(k.timer) ? pause(k.timer, Date.now()) : left === 0 ? restart(k.timer, Date.now()) : start(k.timer, Date.now()) }))}>
                {running ? "Pause" : left === 0 ? "Again" : left < kit.timer.durationMs ? "Resume" : "Start"}
              </GlassButton>
              <GoldButton
                style={{ flex: 1, minHeight: 48, borderRadius: 14, fontSize: 15 }}
                disabled={players.length === 0}
                onClick={() => onKit((k) => ({ ...k, turn: (k.turn + 1) % Math.max(1, players.length), timer: restart(k.timer, Date.now()) }))}
              >
                Next player
              </GoldButton>
            </div>
          </Glass>

          <Glass label="Who goes first" style={{ padding: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <span style={{ alignSelf: "flex-start", fontSize: 18, fontWeight: 700 }}>Who goes first?</span>
            <FirstPlayerWheel players={players} target={kit.wheel.target} turns={kit.wheel.turns} />
            <div aria-live="polite" style={{ minHeight: 28 }}>
              {kit.wheel.target !== null && players[kit.wheel.target] && <Note size={24}>{players[kit.wheel.target]!.name}, you're up!</Note>}
              {players.length < 2 && <span style={{ fontSize: 14, color: INK_DIM }}>Add two or more players to spin</span>}
            </div>
            <GlassButton
              disabled={players.length < 2}
              onClick={() => {
                const target = randomInt(rng, players.length);
                onKit((k) => ({ ...k, wheel: { target, turns: k.wheel.turns + 3 }, turn: target }));
                onFirstPlayer(target);
              }}
            >
              Spin
            </GlassButton>
          </Glass>
        </div>
      </div>
    </>
  );
}

function paperButton(primary: boolean) {
  return {
    minHeight: 48,
    padding: "0 16px",
    borderRadius: 14,
    border: primary ? "1.5px dashed rgba(58,46,26,0.4)" : "0",
    background: primary ? "transparent" : "rgba(58,46,26,0.08)",
    color: "#3a2e1a",
    fontSize: 15,
    fontWeight: primary ? 700 : 500,
    cursor: "pointer",
    flex: primary ? "1 1 auto" : "0 1 auto",
  } as const;
}
