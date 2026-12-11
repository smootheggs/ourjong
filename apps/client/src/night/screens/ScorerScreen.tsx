import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { NightPlayer } from "@ourjong/night";
import type { TileFace, WindName } from "@ourjong/engine";
import { TileView } from "../../components/TileView";
import { Glass, GoldButton, GlassButton, ScreenHeader, SectionLabel, Segmented, TextButton, Toggle } from "../../ui/kit";
import { CREAM, GOLD_DEEP, INK, INK_DIM, SANS, SERIF } from "../../ui/theme";
import { clack } from "../../sfx";
import { canAdd, deltas, faceTile, pickerFaces, scoreHand, settle, EMPTY_HAND } from "../scorer";
import type { PickerTab, ScorerContext, ScorerHand, ScorerRules } from "../scorer";

/** Everything on the scorer, kept by Game Night so it survives a trip to the Night kit. */
export interface ScorerState {
  readonly rules: ScorerRules;
  readonly hand: ScorerHand;
  readonly tab: PickerTab;
  readonly addTo: "concealed" | "exposed";
  /** Players at the table, by id (two to four). */
  readonly table: readonly string[];
  readonly winner: string | null;
  /** Who discarded the winning tile; null for a self-draw. */
  readonly discarder: string | null;
  readonly seatWind: WindName;
  readonly prevailingWind: WindName;
  readonly extras: number;
  readonly dealer: string | null;
  readonly dealerRepeats: number;
  readonly afterKong: boolean;
  readonly lastTile: boolean;
  readonly robbingKong: boolean;
}

export const NEW_SCORER: ScorerState = {
  rules: "hk",
  hand: EMPTY_HAND,
  tab: "dots",
  addTo: "concealed",
  table: [],
  winner: null,
  discarder: null,
  seatWind: "east",
  prevailingWind: "east",
  extras: 0,
  dealer: null,
  dealerRepeats: 0,
  afterKong: false,
  lastTile: false,
  robbingKong: false,
};

const WINDS: readonly { value: WindName; label: string }[] = [
  { value: "east", label: "東 E" },
  { value: "south", label: "南 S" },
  { value: "west", label: "西 W" },
  { value: "north", label: "北 N" },
];

const TABS: Record<PickerTab, string> = { dots: "筒", characters: "萬", bamboo: "索", honors: "字", flowers: "花" };

/** Seats when nobody has been added tonight: the scorer still works, by wind. */
const STAND_INS: readonly Pick<NightPlayer, "id" | "name">[] = ["East", "South", "West", "North"].map((name) => ({ id: `wind-${name}`, name }));

/**
 * The mahjong scorer for a real table (mockup "Mahjong scorer"): pick the rules, who won and how,
 * tap in the winning hand, and get the faan or tai with who pays whom, from Ourjong's own
 * engines. "Add to the score pad" writes the payments into the Night kit as a round.
 */
export function ScorerScreen({
  players,
  state,
  onState,
  onRecord,
  onBack,
  onPlayers,
}: {
  players: readonly NightPlayer[];
  state: ScorerState;
  onState: (update: (s: ScorerState) => ScorerState) => void;
  /** Writes the round; returns its number for the confirmation. */
  onRecord: (byPlayer: Record<string, number>) => number;
  onBack: () => void;
  onPlayers: () => void;
}) {
  const [saved, setSaved] = useState<number | null>(null);
  const standIn = players.length < 2;
  const everyone: readonly Pick<NightPlayer, "id" | "name">[] = standIn ? STAND_INS : players;
  const table = (state.table.length >= 2 ? everyone.filter((p) => state.table.includes(p.id)) : everyone.slice(0, 4)).slice(0, 4);
  const winner = table.find((p) => p.id === state.winner) ?? table[0]!;
  const discarder = table.find((p) => p.id === state.discarder && p.id !== winner.id) ?? null;
  const dealer = table.find((p) => p.id === state.dealer) ?? table[0]!;
  const set = (patch: Partial<ScorerState>) => {
    setSaved(null);
    onState((s) => ({ ...s, ...patch }));
  };

  const ctx: ScorerContext = {
    rules: state.rules,
    seatWind: state.seatWind,
    prevailingWind: state.prevailingWind,
    selfDrawn: discarder === null,
    extras: state.extras,
    afterKong: state.afterKong,
    lastTile: state.lastTile,
    robbingKong: state.robbingKong,
  };
  const score = scoreHand(state.hand, ctx);
  const seats = { count: table.length, winner: table.indexOf(winner), discarder: discarder ? table.indexOf(discarder) : null, dealer: table.indexOf(dealer), dealerRepeats: state.dealerRepeats };
  const payments = score.ok ? settle(score, ctx, seats) : [];
  const short = score.ok && score.total < score.minimum;
  const unit = state.rules === "tw" ? "tai" : "faan";

  const add = (face: TileFace) => {
    if (!canAdd(state.hand, face)) return;
    clack("soft");
    setSaved(null);
    onState((s) => {
      const isBonus = face.kind === "flower" || face.kind === "season";
      const key = isBonus ? "flowers" : s.addTo;
      return { ...s, hand: { ...s.hand, [key]: [...s.hand[key], face] } };
    });
  };
  const remove = (key: keyof ScorerHand, index: number) => onState((s) => ({ ...s, hand: { ...s.hand, [key]: s.hand[key].filter((_, i) => i !== index) } }));

  const payLine = (): string => {
    if (payments.length === 0) return "";
    const amounts = new Set(payments.map((p) => p.amount));
    if (payments.length > 1 && amounts.size === 1) return `each player pays ${winner.name} ${payments[0]!.amount}`;
    return payments.map((p) => `${table[p.from]!.name} pays ${p.amount}`).join(" · ");
  };

  return (
    <>
      <ScreenHeader glyph="夜" title="Mahjong scorer" onBack={onBack} backLabel="Back to Game Night" />

      <Segmented<ScorerRules>
        label="Rules"
        value={state.rules}
        onChange={(rules) => set({ rules, tab: state.tab === "flowers" ? "dots" : state.tab, hand: { ...state.hand, flowers: rules === "tw" ? state.hand.flowers : [] }, extras: 0 })}
        choices={[
          { value: "hk", label: "香港 Hong Kong" },
          { value: "tw", label: "台灣 Taiwanese" },
        ]}
      />
      <p style={{ margin: "6px 4px 0", fontSize: 12.5, color: INK_DIM }}>立直 Riichi joins when the Riichi table arrives (1.9).</p>

      {standIn && (
        <button type="button" className="ojk-btn" onClick={onPlayers} style={{ marginTop: 12, width: "100%", minHeight: 44, borderRadius: 14, border: "1.5px dashed rgba(255,227,161,0.6)", background: "transparent", color: "var(--th-gold-soft, #ffe3a1)", fontFamily: SANS, fontSize: 14, cursor: "pointer" }}>
          + Add tonight's players to pay and keep score by name (scoring by wind for now)
        </button>
      )}

      {everyone.length > 4 && (
        <>
          <SectionLabel>At the table (four)</SectionLabel>
          <ChipRow>
            {everyone.map((p) => {
              const on = table.some((t) => t.id === p.id);
              return (
                <Pick key={p.id} on={on} onClick={() => set({ table: on ? table.filter((t) => t.id !== p.id).map((t) => t.id) : [...table.map((t) => t.id), p.id].slice(-4) })}>
                  {p.name}
                </Pick>
              );
            })}
          </ChipRow>
        </>
      )}

      <SectionLabel>Who won, and how</SectionLabel>
      <Glass as="div" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <Labelled label="Winner">
          {table.map((p) => (
            <Pick key={p.id} on={p.id === winner.id} onClick={() => set({ winner: p.id, discarder: state.discarder === p.id ? null : state.discarder })}>
              {p.name}
            </Pick>
          ))}
        </Labelled>
        <Labelled label="Won by">
          <Pick on={discarder === null} onClick={() => set({ discarder: null })}>
            Self-draw
          </Pick>
          {table
            .filter((p) => p.id !== winner.id)
            .map((p) => (
              <Pick key={p.id} on={discarder?.id === p.id} onClick={() => set({ discarder: p.id })}>
                {p.name}'s discard
              </Pick>
            ))}
        </Labelled>
        <Labelled label="Seat wind">
          {WINDS.map((w) => (
            <Pick key={w.value} on={state.seatWind === w.value} onClick={() => set({ seatWind: w.value })}>
              {w.label}
            </Pick>
          ))}
        </Labelled>
        <Labelled label="Round wind">
          {WINDS.map((w) => (
            <Pick key={w.value} on={state.prevailingWind === w.value} onClick={() => set({ prevailingWind: w.value })}>
              {w.label}
            </Pick>
          ))}
        </Labelled>
        {state.rules === "tw" && (
          <>
            <Labelled label="Dealer 莊">
              {table.map((p) => (
                <Pick key={p.id} on={p.id === dealer.id} onClick={() => set({ dealer: p.id })}>
                  {p.name}
                </Pick>
              ))}
            </Labelled>
            <Stepper label="連莊 hands kept" value={state.dealerRepeats} onChange={(dealerRepeats) => set({ dealerRepeats })} max={9} />
            <Toggle label="Won on a kong replacement 槓上開花" checked={state.afterKong} onChange={(afterKong) => set({ afterKong })} />
            <Toggle label="The wall's last tile 海底" checked={state.lastTile} onChange={(lastTile) => set({ lastTile })} />
            <Toggle label="Robbed a kong 搶槓" checked={state.robbingKong} onChange={(robbingKong) => set({ robbingKong })} />
          </>
        )}
      </Glass>

      <SectionLabel>The winning hand</SectionLabel>
      <Glass as="div" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10, ["--tile-width" as string]: "clamp(26px, 7.6vw, 40px)" }}>
        {state.hand.exposed.length > 0 && <HandRow label="Shown" faces={state.hand.exposed} onRemove={(i) => remove("exposed", i)} />}
        <HandRow label={state.hand.exposed.length > 0 ? "In hand" : undefined} faces={state.hand.concealed} onRemove={(i) => remove("concealed", i)} winning empty="Tap tiles below, the winning tile last" />
        {state.rules === "tw" && state.hand.flowers.length > 0 && <HandRow label="Flowers" faces={state.hand.flowers} onRemove={(i) => remove("flowers", i)} />}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <Segmented<"concealed" | "exposed">
              label="Add tiles to"
              value={state.addTo}
              onChange={(addTo) => set({ addTo })}
              choices={[
                { value: "concealed", label: "In hand" },
                { value: "exposed", label: "Shown sets" },
              ]}
            />
          </div>
          <TextButton onClick={() => set({ hand: EMPTY_HAND })}>Clear</TextButton>
        </div>
      </Glass>

      <Glass as="div" style={{ marginTop: 10, padding: 10, ["--tile-width" as string]: "clamp(28px, 8.4vw, 44px)" }}>
        <div role="tablist" aria-label="Tiles" style={{ display: "flex", gap: 4, marginBottom: 10 }}>
          {(Object.keys(TABS) as PickerTab[])
            .filter((t) => t !== "flowers" || state.rules === "tw")
            .map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={state.tab === t}
                className="ojk-btn"
                onClick={() => set({ tab: t })}
                style={{ flex: 1, minHeight: 40, border: 0, borderRadius: 12, background: state.tab === t ? "rgba(242,177,52,0.22)" : "transparent", color: state.tab === t ? "var(--th-gold-soft, #ffe3a1)" : INK, fontFamily: SERIF, fontSize: 18, fontWeight: 700, cursor: "pointer" }}
              >
                {TABS[t]}
              </button>
            ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
          {pickerFaces(state.tab).map((face, i) => {
            const ok = canAdd(state.hand, face);
            return (
              <div key={i} style={{ opacity: ok ? 1 : 0.35 }}>
                <TileView tile={faceTile(face, 9000 + i)} onClick={ok ? () => add(face) : undefined} />
              </div>
            );
          })}
        </div>
      </Glass>

      <div style={{ marginTop: 12 }}>
        <Stepper label={`House extras (${unit})`} hint="Flowers or other table rules SlothLynx doesn't count" value={state.extras} onChange={(extras) => set({ extras })} max={13} />
      </div>

      {/* The result, on ivory like the mockup. */}
      <section
        aria-label="Score"
        aria-live="polite"
        style={{ marginTop: 12, borderRadius: 18, background: "#fbf4dd", color: "#2a2340", boxShadow: "0 6px 0 #c9bd98, 0 18px 40px rgba(var(--th-lo-rgb, 0,0,0), 0.4)", padding: "14px 16px", display: "flex", gap: 14, alignItems: "center" }}
      >
        {score.ok ? (
          <>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
              <span>
                {score.lines.length > 0
                  ? score.lines.map((l, i) => (
                      <span key={i}>
                        {i > 0 ? " · " : ""}
                        {l.name}
                        {l.native ? ` ${l.native}` : ""} <strong>{l.value}</strong>
                      </span>
                    ))
                  : "A plain hand: no patterns"}
              </span>
              {short ? (
                <span style={{ color: "#b23a52", fontWeight: 600 }}>
                  Below the {score.minimum}-faan minimum: not a win under these rules
                </span>
              ) : (
                <span style={{ fontFamily: SERIF, fontSize: 18, color: "#8a5a10" }}>{payLine()}</span>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 64 }}>
              <span style={{ fontFamily: SERIF, fontSize: 40, fontWeight: 700, color: "#8a5a10", lineHeight: 1 }}>{score.total}</span>
              <span style={{ fontFamily: SERIF, fontSize: 14 }}>{unit === "tai" ? "台 tai" : "番 faan"}</span>
            </div>
          </>
        ) : (
          <span style={{ fontSize: 14, color: "#6a5a3a" }}>{score.reason}</span>
        )}
      </section>
      {score.ok && state.rules === "hk" && <p style={{ margin: "8px 4px 0", fontSize: 12.5, color: INK_DIM }}>Payments as on SlothLynx's table: 2 to the power of the faan (capped at 8), +1 each on a self-draw.</p>}
      {score.ok && state.rules === "tw" && <p style={{ margin: "8px 4px 0", fontSize: 12.5, color: INK_DIM }}>Payments: 50 plus 20 per tai; the dealer's extra tai when the dealer wins or pays.</p>}

      <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        <GoldButton
          disabled={!score.ok || short || standIn || payments.length === 0}
          onClick={() => {
            const d = deltas(table.length, payments);
            const byPlayer = Object.fromEntries(table.map((p, i) => [p.id, d[i]!]));
            const round = onRecord(byPlayer);
            clack("double");
            set({ hand: EMPTY_HAND, discarder: null, afterKong: false, lastTile: false, robbingKong: false, extras: 0 });
            setSaved(round + 1);
          }}
        >
          Add to the score pad
        </GoldButton>
        {saved !== null && (
          <p role="status" style={{ margin: 0, textAlign: "center", fontSize: 14, color: "var(--th-ok, #bbf7d0)" }}>
            Added as round {saved} on the Night kit's score pad. Ready for the next hand.
          </p>
        )}
        <GlassButton onClick={onBack}>Done</GlassButton>
      </div>
    </>
  );
}

function HandRow({ label, faces, onRemove, winning = false, empty }: { label?: string; faces: readonly TileFace[]; onRemove: (index: number) => void; winning?: boolean; empty?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {label && <span style={{ fontSize: 12, color: INK_DIM, textTransform: "uppercase", letterSpacing: "1px" }}>{label}</span>}
      <div aria-label={label ?? "Hand"} style={{ display: "flex", flexWrap: "wrap", gap: 3, minHeight: "calc(var(--tile-width) * 1.34)" }}>
        {faces.length === 0 && empty && <span style={{ alignSelf: "center", fontSize: 14, color: INK_DIM }}>{empty}</span>}
        {faces.map((face, i) => {
          const isWinning = winning && i === faces.length - 1;
          return (
            <div key={i} title={isWinning ? "Winning tile · tap to remove" : "Tap to remove"} style={{ borderRadius: 6, boxShadow: isWinning ? `0 0 0 2px ${GOLD_DEEP}` : undefined, marginLeft: i > 0 && i % 3 === 0 && !winning ? 6 : 0 }}>
              <TileView tile={faceTile(face, 5000 + i)} onClick={() => onRemove(i)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span style={{ width: 92, fontSize: 13, color: INK_DIM }}>{label}</span>
      <ChipRow>{children}</ChipRow>
    </div>
  );
}

function ChipRow({ children }: { children: ReactNode }) {
  return <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flex: 1 }}>{children}</div>;
}

function Pick({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  const style: CSSProperties = {
    minHeight: 38,
    padding: "0 12px",
    borderRadius: 999,
    border: `1px solid ${on ? GOLD_DEEP : "rgba(var(--th-hi-rgb, 255,255,255), 0.16)"}`,
    background: on ? "rgba(242,177,52,0.18)" : "transparent",
    color: on ? "var(--th-gold-soft, #ffe3a1)" : INK,
    fontFamily: SANS,
    fontSize: 14,
    fontWeight: on ? 700 : 500,
    cursor: "pointer",
  };
  return (
    <button type="button" className="ojk-btn" aria-pressed={on} onClick={onClick} style={style}>
      {children}
    </button>
  );
}

function Stepper({ label, hint, value, onChange, max }: { label: string; hint?: string; value: number; onChange: (v: number) => void; max: number }) {
  const btn: CSSProperties = { width: 40, height: 40, borderRadius: 12, border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.18)", background: "transparent", color: INK, fontSize: 20, cursor: "pointer" };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <span style={{ fontSize: 14 }}>{label}</span>
        {hint && <span style={{ fontSize: 12, color: INK_DIM }}>{hint}</span>}
      </div>
      <button type="button" className="ojk-btn" aria-label={`Fewer: ${label}`} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))} style={{ ...btn, opacity: value <= 0 ? 0.4 : 1 }}>
        −
      </button>
      <span aria-live="polite" style={{ minWidth: 24, textAlign: "center", fontFamily: SERIF, fontSize: 22, color: CREAM }}>
        {value}
      </span>
      <button type="button" className="ojk-btn" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} style={{ ...btn, opacity: value >= max ? 0.4 : 1 }}>
        +
      </button>
    </div>
  );
}
