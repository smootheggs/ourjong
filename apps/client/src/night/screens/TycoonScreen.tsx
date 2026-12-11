import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  BankError,
  HOTEL,
  bankrupt,
  build,
  buy,
  collectPot,
  editProperty,
  formatMoney,
  mortgage,
  mortgageValue,
  nextTurn,
  openBank,
  ownsGroup,
  passStart,
  pay,
  payRent,
  payTax,
  rentDue,
  rollDice,
  sellHouse,
  standings,
  transfer,
  undo,
  unmortgage,
  unmortgageCost,
  BAY_EDITION,
} from "@ourjong/night";
import type { Bank, BankRules, Edition, NightPlayer, Party, Property, Rng } from "@ourjong/night";
import { Coin, Glass, GlassButton, GoldButton, PlayerToken, Segmented, TextButton, Toggle } from "../../ui/kit";
import { CREAM, GOLD_DEEP, HAND, INK, INK_DIM, IVORY, IVORY_EDGE, PLAYER_COLOURS, SANS, SERIF } from "../../ui/theme";
import { clack } from "../../sfx";
import { haptic } from "../../feedback";
import { DieFace } from "../parts";
import { useNow } from "../useNow";
import type { TycoonPrefs } from "../tycoonStore";

type Panel = "landed" | "pay" | "manage" | "trade";
const AUCTION_MS = 10_000;

/**
 * The Property Tycoon bank (mockup "Property Tycoon bank"): everyone's cash across the top, the
 * deed of where the player on turn landed with the one button that settles it, and the bank's
 * book with undo. The board, the pieces and the cards stay on the real table.
 */
export function TycoonScreen({
  players,
  prefs,
  onPrefs,
  bank,
  onBank,
  rng,
  onBack,
  onPlayers,
}: {
  players: readonly NightPlayer[];
  prefs: TycoonPrefs;
  onPrefs: (prefs: TycoonPrefs) => void;
  bank: Bank | null;
  onBank: (bank: Bank | null) => void;
  rng: Rng;
  onBack: () => void;
  onPlayers: () => void;
}) {
  const [editing, setEditing] = useState(false);
  if (editing) return <EditionEditor edition={prefs.edition} onEdition={(edition) => onPrefs({ ...prefs, edition })} onDone={() => setEditing(false)} />;
  if (!bank) return <BankSetup players={players} prefs={prefs} onPrefs={onPrefs} onOpen={() => onBank(openBank(players.map((p) => p.name), prefs.edition, prefs.rules))} onEdit={() => setEditing(true)} onBack={onBack} onPlayers={onPlayers} />;
  return <BankTable players={players} bank={bank} onBank={onBank} rng={rng} onBack={onBack} />;
}

/* ---------- Setting up ---------- */

function BankSetup({ players, prefs, onPrefs, onOpen, onEdit, onBack, onPlayers }: { players: readonly NightPlayer[]; prefs: TycoonPrefs; onPrefs: (p: TycoonPrefs) => void; onOpen: () => void; onEdit: () => void; onBack: () => void; onPlayers: () => void }) {
  const setRules = (patch: Partial<BankRules>) => onPrefs({ ...prefs, rules: { ...prefs.rules, ...patch } });
  return (
    <div style={{ maxWidth: 560, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <BankHeader title="Property Tycoon bank" sub="The banker for the board on your table" onBack={onBack} />
      <Glass as="div" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <span style={{ fontSize: 15 }}>
          {players.length >= 2 ? `${players.length} players: ${players.map((p) => p.name).join(", ")}` : "Two or more players are needed."}
        </span>
        <TextButton onClick={onPlayers} style={{ alignSelf: "flex-start" }}>
          {players.length >= 2 ? "Change players" : "+ Add tonight's players"}
        </TextButton>
      </Glass>
      <Glass as="div" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        <Money label="Starting cash" value={prefs.rules.startingCash} onChange={(startingCash) => setRules({ startingCash })} />
        <Money label="Passing Start pays" value={prefs.rules.salary} onChange={(salary) => setRules({ salary })} />
        <Toggle label="Middle pot" hint="Taxes and fines go in the middle; the free corner takes the pot" checked={prefs.rules.pot} onChange={(pot) => setRules({ pot })} />
      </Glass>
      <Glass as="div" style={{ padding: 16, display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{prefs.edition.name}</span>
          <span style={{ fontSize: 13, color: INK_DIM }}>{prefs.edition.properties.length} properties. Retype names and prices to match your board.</span>
        </div>
        <GlassButton onClick={onEdit}>Edit</GlassButton>
      </Glass>
      <GoldButton disabled={players.length < 2} onClick={onOpen}>
        Open the bank
      </GoldButton>
    </div>
  );
}

function Money({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const id = `money-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <label htmlFor={id} style={{ flex: 1, fontSize: 15 }}>
        {label}
      </label>
      <span style={{ color: INK_DIM }}>$</span>
      <input id={id} className="ojk-input ojk-focus" type="number" inputMode="numeric" value={value} onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value) || 0)))} style={{ ...inputStyle, width: 110 }} />
    </div>
  );
}

/* ---------- Editing the edition ---------- */

function EditionEditor({ edition, onEdition, onDone }: { edition: Edition; onEdition: (e: Edition) => void; onDone: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div style={{ maxWidth: 640, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <BankHeader title="Your edition" sub="Names and prices as your board has them. Kept on this device." onBack={onDone} />
      <Glass as="div" style={{ padding: 12, display: "flex", alignItems: "center", gap: 10 }}>
        <label htmlFor="edition-name" style={{ fontSize: 14, color: INK_DIM }}>
          Edition
        </label>
        <input id="edition-name" className="ojk-input ojk-focus" value={edition.name} maxLength={32} onChange={(e) => onEdition({ ...edition, name: e.target.value })} style={{ ...inputStyle, flex: 1 }} />
      </Glass>
      <Glass as="div" style={{ padding: "4px 12px" }}>
        {edition.properties.map((p) => (
          <div key={p.id} style={{ borderBottom: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)", padding: "8px 0", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Swatch property={p} edition={edition} size={18} />
              <input aria-label={`Name of ${p.name}`} className="ojk-input ojk-focus" value={p.name} maxLength={28} onChange={(e) => onEdition(editProperty(edition, p.id, { name: e.target.value || " " }))} style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
              <span style={{ color: INK_DIM }}>$</span>
              <input aria-label={`Price of ${p.name}`} className="ojk-input ojk-focus" type="number" inputMode="numeric" value={p.price} onChange={(e) => onEdition(editProperty(edition, p.id, { price: Number(e.target.value) }))} style={{ ...inputStyle, width: 76 }} />
              {p.kind === "street" && (
                <button type="button" className="ojk-btn" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)} style={{ ...smallButton, width: 60 }}>
                  Rent
                </button>
              )}
            </div>
            {open === p.id && p.kind === "street" && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 6, paddingLeft: 26 }}>
                {["Rent", "1 house", "2 houses", "3 houses", "4 houses", "Hotel"].map((label, i) => (
                  <label key={label} style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 12, color: INK_DIM }}>
                    {label}
                    <input className="ojk-input ojk-focus" type="number" inputMode="numeric" value={p.rent[i]} onChange={(e) => onEdition(editProperty(edition, p.id, { rent: p.rent.map((r, j) => (j === i ? Number(e.target.value) : r)) }))} style={{ ...inputStyle, height: 38 }} />
                  </label>
                ))}
                <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 12, color: INK_DIM }}>
                  Each house
                  <input className="ojk-input ojk-focus" type="number" inputMode="numeric" value={p.houseCost} onChange={(e) => onEdition(editProperty(edition, p.id, { houseCost: Number(e.target.value) }))} style={{ ...inputStyle, height: 38 }} />
                </label>
              </div>
            )}
          </div>
        ))}
      </Glass>
      <div style={{ display: "flex", gap: 8 }}>
        <GlassButton style={{ flex: 1 }} onClick={() => onEdition(BAY_EDITION)}>
          Back to the Bay edition
        </GlassButton>
        <GoldButton style={{ flex: 1 }} onClick={onDone}>
          Done
        </GoldButton>
      </div>
    </div>
  );
}

/* ---------- The bank at work ---------- */

function BankTable({ players, bank, onBank, rng, onBack }: { players: readonly NightPlayer[]; bank: Bank; onBank: (b: Bank | null) => void; rng: Rng; onBack: () => void }) {
  const [panel, setPanel] = useState<Panel>("landed");
  const [landed, setLanded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roll, setRoll] = useState<{ faces: number[]; total: number; id: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const [final, setFinal] = useState(false);
  const seat = bank.turn;

  const act = (fn: () => Bank, sound: "place" | "soft" | "double" = "place") => {
    try {
      onBank(fn());
      setError(null);
      clack(sound);
      haptic(10);
    } catch (e) {
      setError(e instanceof BankError ? e.message : "That didn't work");
    }
  };

  const colourOf = (s: number) => PLAYER_COLOURS[players.find((p) => p.name === bank.names[s])?.colour ?? s % PLAYER_COLOURS.length]!;

  if (final) return <FinalStandings bank={bank} colourOf={colourOf} onBack={() => setFinal(false)} onClose={() => onBank(null)} />;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <Coin glyph="夜" size={48} onClick={onBack} label="Back to Game Night" />
        <div style={{ flex: "1 1 220px", display: "flex", flexDirection: "column" }}>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 26, color: CREAM }}>Property Tycoon bank</h1>
          <span style={{ fontSize: 13.5, color: INK_DIM }}>{bank.edition.name} · names and prices you can retype</span>
        </div>
        {bank.rules.pot && (
          <button type="button" className="ojk-btn" disabled={bank.pot === 0} onClick={() => act(() => collectPot(bank, seat), "double")} aria-label={`Middle pot ${formatMoney(bank.pot)}. ${bank.names[seat]} takes it`} style={{ ...chipPanel, cursor: bank.pot > 0 ? "pointer" : "default" }}>
            <PotIcon />
            <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", lineHeight: 1.15 }}>
              <span style={{ fontSize: 12, color: INK_DIM }}>Middle pot</span>
              <span style={{ fontSize: 16, fontWeight: 700 }}>{formatMoney(bank.pot)}</span>
            </span>
          </button>
        )}
        <button
          type="button"
          className="ojk-btn"
          onClick={() => {
            const faces = rollDice([6, 6], rng).faces.slice();
            setRoll((r) => ({ faces, total: faces[0]! + faces[1]!, id: (r?.id ?? 0) + 1 }));
            clack("soft");
          }}
          style={{ ...chipPanel, cursor: "pointer", gap: 8 }}
          aria-label="Roll two dice"
        >
          {roll ? (
            <>
              <DieFace sides={6} face={roll.faces[0]!} size={30} rotate={-6} />
              <DieFace sides={6} face={roll.faces[1]!} size={30} rotate={8} />
              <span style={{ fontWeight: 700 }}>
                {roll.total}
                {roll.faces[0] === roll.faces[1] ? " · doubles" : ""}
              </span>
            </>
          ) : (
            <span style={{ fontWeight: 700, padding: "0 6px" }}>Roll dice</span>
          )}
        </button>
      </header>

      {/* Everyone's cash; tap a card to say whose turn it is. */}
      <div role="radiogroup" aria-label="Whose turn" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        {bank.names.map((name, s) => {
          const on = s === seat;
          const owned = bank.edition.properties.filter((p) => bank.owner[p.id] === s);
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on}
              className="ojk-btn"
              disabled={bank.out[s]}
              onClick={() => onBank({ ...bank, turn: s })}
              style={{
                textAlign: "left",
                padding: 14,
                borderRadius: 18,
                border: `1.5px solid ${on ? GOLD_DEEP : "rgba(var(--th-hi-rgb, 255,255,255), 0.10)"}`,
                boxShadow: on ? "0 0 0 4px rgba(242,177,52,0.14)" : undefined,
                background: "linear-gradient(180deg, var(--th-glass, rgba(18,40,40,0.84)), var(--th-glass, rgba(8,18,22,0.84)))",
                color: INK,
                cursor: "pointer",
                opacity: bank.out[s] ? 0.45 : 1,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                minWidth: 0,
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <PlayerToken name={name} colour={colourOf(s)} size={26} rotate={-4} />
                <span style={{ fontSize: 15, fontWeight: 600, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
                {on && <span style={{ fontFamily: HAND, fontSize: 20, color: "var(--th-gold-soft, #ffe3a1)" }}>rolling now</span>}
                {bank.out[s] && <span style={{ fontSize: 12, color: INK_DIM }}>out</span>}
              </span>
              <span style={{ fontFamily: SERIF, fontSize: 30, fontWeight: 700, color: bank.cash[s]! < 0 ? "#f87171" : "#7ee2a1", lineHeight: 1 }}>{formatMoney(bank.cash[s]!)}</span>
              <span style={{ display: "flex", gap: 4, flexWrap: "wrap", minHeight: 18 }} aria-label={`${owned.length} properties`}>
                {owned.map((p) => (
                  <Swatch key={p.id} property={p} edition={bank.edition} size={16} faded={bank.mortgaged[p.id]} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <p role="alert" style={{ margin: 0, padding: "8px 14px", borderRadius: 12, background: "rgba(248,113,113,0.14)", color: "var(--th-danger, #fecaca)", fontSize: 14 }}>
          {error}
        </p>
      )}

      <div className="tycoon-main">
        <Glass label="What happened" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <Segmented<Panel>
            label="Bank action"
            value={panel}
            onChange={(p) => {
              setPanel(p);
              setError(null);
            }}
            choices={[
              { value: "landed", label: "Landed", hint: "Where the player on turn landed" },
              { value: "pay", label: "Pay" },
              { value: "manage", label: "Build" },
              { value: "trade", label: "Trade" },
            ]}
          />
          {panel === "landed" && <Landed bank={bank} seat={seat} landed={landed} onLanded={setLanded} dice={roll?.total ?? null} act={act} onPay={() => setPanel("pay")} onManage={() => setPanel("manage")} />}
          {panel === "pay" && <PayPanel bank={bank} seat={seat} act={act} />}
          {panel === "manage" && <Manage bank={bank} seat={seat} act={act} />}
          {panel === "trade" && <Trade bank={bank} act={act} />}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", borderTop: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)", paddingTop: 12 }}>
            <SmallAction onClick={() => act(() => passStart(bank, seat))}>
              {bank.names[seat]} passed Start +{formatMoney(bank.rules.salary)}
            </SmallAction>
            <SmallAction onClick={() => act(() => nextTurn(bank), "soft")}>Next player →</SmallAction>
          </div>
        </Glass>

        <Glass label="The bank's book" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>The bank's book</span>
            <span style={{ fontFamily: HAND, fontSize: 20, color: "var(--th-gold-soft, #ffe3a1)" }}>every dollar, in order</span>
          </div>
          <ol reversed style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", flex: 1, maxHeight: 360, overflowY: "auto" }}>
            {bank.book.length === 0 && <li style={{ color: INK_DIM, fontSize: 14, padding: "8px 0" }}>Nothing yet. Every payment lands here.</li>}
            {bank.book
              .slice()
              .reverse()
              .slice(0, 60)
              .map((e, i) => (
                <li key={bank.book.length - i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderTop: i ? "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.07)" : undefined, fontSize: 14 }}>
                  <span>{e.text}</span>
                  {e.amount !== 0 && <span style={{ fontWeight: 700, whiteSpace: "nowrap", color: e.amount > 0 ? "#7ee2a1" : "#fda4af" }}>{e.amount > 0 ? `+${formatMoney(e.amount)}` : formatMoney(e.amount)}</span>}
                </li>
              ))}
          </ol>
          <GlassButton disabled={bank.past.length === 0} onClick={() => act(() => undo(bank), "soft")}>
            Undo the last one
          </GlassButton>
          <TextButton
            onClick={() => {
              if (!closing) return setClosing(true);
              setClosing(false);
              setFinal(true);
            }}
            style={{ color: closing ? "var(--th-danger, #fecaca)" : undefined }}
          >
            {closing ? "Tap again to close the bank and count up" : "Close the bank"}
          </TextButton>
        </Glass>
      </div>
      <style>{`.tycoon-main { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); gap: 16px; align-items: start; } @media (max-width: 860px) { .tycoon-main { grid-template-columns: minmax(0, 1fr); } }`}</style>
    </div>
  );
}

/* ---------- Landed on ---------- */

function Landed({ bank, seat, landed, onLanded, dice, act, onPay, onManage }: { bank: Bank; seat: number; landed: string | null; onLanded: (id: string | null) => void; dice: number | null; act: (fn: () => Bank, sound?: "place" | "soft" | "double") => void; onPay: () => void; onManage: () => void }) {
  const p = landed ? bank.edition.properties.find((q) => q.id === landed) ?? null : null;
  const [auction, setAuction] = useState<{ bid: number; leader: number | null; endsAt: number } | null>(null);
  const [diceIn, setDiceIn] = useState<number>(dice ?? 7);
  useEffect(() => setAuction(null), [landed]);
  useEffect(() => {
    if (dice !== null) setDiceIn(dice);
  }, [dice]);
  const now = useNow(auction !== null);
  const left = auction ? Math.max(0, auction.endsAt - now) : 0;
  // Going, going, gone: when the clock runs out with a bid in, it's sold.
  useEffect(() => {
    if (auction && left === 0 && p) {
      if (auction.leader !== null) act(() => buy(bank, auction.leader!, p.id, auction.bid), "double");
      setAuction(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <PropertyPicker edition={bank.edition} bank={bank} value={landed} onChange={onLanded} />
      {p && (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start", marginTop: 8 }}>
          <Deed property={p} bank={bank} />
          <div style={{ flex: "1 1 220px", display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
            <span style={{ fontSize: 13, color: INK_DIM }}>{bank.names[seat]} landed on</span>
            <span style={{ fontFamily: SERIF, fontSize: 26, color: CREAM, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {p.name}
              <Houses n={bank.houses[p.id] ?? 0} />
            </span>
            {(() => {
              const owner = bank.owner[p.id];
              if (owner === undefined && auction) {
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-live="polite">
                    <span style={{ fontSize: 15 }}>
                      Auction · {auction.leader !== null ? `${bank.names[auction.leader]} leads at ${formatMoney(auction.bid)}` : "no bids yet"} · <strong>{Math.ceil(left / 1000)}s</strong>
                    </span>
                    {bank.names.map((name, s) =>
                      bank.out[s] ? null : (
                        <div key={s} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{ width: 80, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
                          {[10, 50, 100].map((step) => (
                            <button key={step} type="button" className="ojk-btn" onClick={() => setAuction((a) => (a ? { bid: a.bid + step, leader: s, endsAt: Date.now() + AUCTION_MS } : a))} style={smallButton} aria-label={`${name} bids ${formatMoney(auction.bid + step)}`}>
                              +{step}
                            </button>
                          ))}
                        </div>
                      ),
                    )}
                    <TextButton onClick={() => setAuction(null)} style={{ alignSelf: "flex-start" }}>
                      Call off the auction
                    </TextButton>
                  </div>
                );
              }
              if (owner === undefined) {
                return (
                  <>
                    <span style={{ fontSize: 15 }}>Nobody owns it yet</span>
                    <GoldButton onClick={() => act(() => buy(bank, seat, p.id))}>
                      {bank.names[seat]} buys it for {formatMoney(p.price)}
                    </GoldButton>
                    <TextButton onClick={() => setAuction({ bid: 0, leader: null, endsAt: Date.now() + AUCTION_MS })} style={{ alignSelf: "flex-start" }}>
                      Auction it instead
                    </TextButton>
                  </>
                );
              }
              if (owner === seat) return <span style={{ fontSize: 15 }}>{bank.names[seat]}'s own: nothing to pay. Build on it under Build.</span>;
              const needsDice = p.kind === "utility";
              const due = rentDue(bank, p.id, seat, diceIn);
              return (
                <>
                  <span style={{ fontSize: 15 }}>
                    Owned by <strong>{bank.names[owner]}</strong>
                    {bank.mortgaged[p.id] ? " · mortgaged, so no rent" : ` · ${describeRent(bank, p)}`}
                  </span>
                  {needsDice && (
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                      Dice total
                      <input className="ojk-input ojk-focus" type="number" inputMode="numeric" min={2} max={12} value={diceIn} onChange={(e) => setDiceIn(Math.max(2, Math.min(12, Number(e.target.value) || 2)))} style={{ ...inputStyle, width: 70 }} />
                    </label>
                  )}
                  {due > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }} aria-hidden="true">
                      <PlayerToken name={bank.names[seat]!} colour="var(--th-ink, #f4efe0)" size={30} />
                      <span style={{ color: GOLD_DEEP, fontSize: 26 }}>⟶</span>
                      <PlayerToken name={bank.names[owner]!} colour="var(--th-ink, #f4efe0)" size={30} />
                      <span style={{ fontFamily: SERIF, fontSize: 36, color: "var(--th-gold, #ffd978)", fontWeight: 700 }}>{formatMoney(due)}</span>
                    </div>
                  )}
                  <GoldButton disabled={due === 0} onClick={() => act(() => payRent(bank, p.id, seat, diceIn), "double")}>
                    {bank.names[seat]} pays {formatMoney(due)}
                  </GoldButton>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <TextButton onClick={onPay}>Other amount</TextButton>
                    <TextButton onClick={onManage}>{bank.names[seat]} can't cover it</TextButton>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
      {!p && <p style={{ margin: 0, fontSize: 14, color: INK_DIM }}>Pick the square {bank.names[seat]} landed on. For tax, cards and the rest, use Pay.</p>}
    </div>
  );
}

function describeRent(bank: Bank, p: Property): string {
  const owner = bank.owner[p.id]!;
  if (p.kind === "station") return `${bank.edition.properties.filter((q) => q.kind === "station" && bank.owner[q.id] === owner).length} stations held`;
  if (p.kind === "utility") return ownsGroup(bank, owner, "utility") ? "both utilities: dice × 10" : "dice × 4";
  const h = bank.houses[p.id] ?? 0;
  if (h === HOTEL) return "rent with a hotel";
  if (h > 0) return `rent with ${h} house${h > 1 ? "s" : ""}`;
  return ownsGroup(bank, owner, p.group) ? "whole colour set: double rent" : "bare rent";
}

/* ---------- Pay ---------- */

function PayPanel({ bank, seat, act }: { bank: Bank; seat: number; act: (fn: () => Bank, sound?: "place" | "soft" | "double") => void }) {
  const [from, setFrom] = useState<Party>(seat);
  const [to, setTo] = useState<Party>("bank");
  const [amount, setAmount] = useState(0);
  const [why, setWhy] = useState("");
  useEffect(() => setFrom(seat), [seat]);
  const sides: { value: Party; label: string }[] = [
    ...bank.names.flatMap((n, s) => (bank.out[s] ? [] : [{ value: s as Party, label: n }])),
    { value: "bank", label: "Bank" },
    ...(bank.rules.pot ? [{ value: "pot" as Party, label: "Pot" }] : []),
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <PartyRow label="From" sides={sides} value={from} onChange={setFrom} />
      <PartyRow label="To" sides={sides} value={to} onChange={setTo} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <label htmlFor="pay-amount" style={{ width: 60, fontSize: 14, color: INK_DIM }}>
          Amount
        </label>
        <span style={{ color: INK_DIM }}>$</span>
        <input id="pay-amount" className="ojk-input ojk-focus" type="number" inputMode="numeric" value={amount || ""} placeholder="0" onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))} style={{ ...inputStyle, width: 110 }} />
        {[10, 50, 100, 200].map((n) => (
          <button key={n} type="button" className="ojk-btn" onClick={() => setAmount((a) => a + n)} style={smallButton}>
            +{n}
          </button>
        ))}
      </div>
      <input aria-label="What for (optional)" className="ojk-input ojk-focus" placeholder="What for (optional): a card, a fine, a deal…" maxLength={40} value={why} onChange={(e) => setWhy(e.target.value)} style={inputStyle} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <GoldButton
          style={{ flex: "1 1 200px" }}
          disabled={amount <= 0 || from === to}
          onClick={() => {
            act(() => pay(bank, from, to, amount, why.trim()), "double");
            setAmount(0);
            setWhy("");
          }}
        >
          Pay {amount > 0 ? formatMoney(amount) : ""}
        </GoldButton>
        {typeof from === "number" && (
          <GlassButton
            style={{ flex: "1 1 160px" }}
            disabled={amount <= 0}
            onClick={() => {
              act(() => payTax(bank, from, amount, why.trim() || "tax"));
              setAmount(0);
              setWhy("");
            }}
          >
            {bank.rules.pot ? "Tax into the pot" : "Tax to the bank"}
          </GlassButton>
        )}
      </div>
    </div>
  );
}

function PartyRow({ label, sides, value, onChange }: { label: string; sides: { value: Party; label: string }[]; value: Party; onChange: (p: Party) => void }) {
  return (
    <div role="radiogroup" aria-label={`Pay ${label.toLowerCase()}`} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <span style={{ width: 60, fontSize: 14, color: INK_DIM }}>{label}</span>
      {sides.map((s) => (
        <button key={String(s.value)} type="button" role="radio" aria-checked={value === s.value} className="ojk-btn" onClick={() => onChange(s.value)} style={pickStyle(value === s.value)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Build, sell, mortgage ---------- */

function Manage({ bank, seat, act }: { bank: Bank; seat: number; act: (fn: () => Bank, sound?: "place" | "soft" | "double") => void }) {
  const owned = bank.edition.properties.filter((p) => bank.owner[p.id] === seat);
  const [creditor, setCreditor] = useState<number | "bank">("bank");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontSize: 14, color: INK_DIM }}>{bank.names[seat]}'s property{owned.length === 0 ? ": none yet" : ""}</span>
      {owned.map((p) => {
        const h = bank.houses[p.id] ?? 0;
        return (
          <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "6px 0", borderTop: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.07)" }}>
            <Swatch property={p} edition={bank.edition} size={16} faded={bank.mortgaged[p.id]} />
            <span style={{ flex: "1 1 140px", fontSize: 14 }}>
              {p.name} {bank.mortgaged[p.id] && <em style={{ color: INK_DIM }}>(mortgaged)</em>}
            </span>
            <Houses n={h} />
            {p.kind === "street" && !bank.mortgaged[p.id] && (
              <>
                <button type="button" className="ojk-btn" style={smallButton} disabled={h >= HOTEL} onClick={() => act(() => build(bank, p.id))}>
                  {h === 4 ? "Hotel" : "House"} −{formatMoney(p.houseCost)}
                </button>
                {h > 0 && (
                  <button type="button" className="ojk-btn" style={smallButton} onClick={() => act(() => sellHouse(bank, p.id))}>
                    Sell +{formatMoney(Math.floor(p.houseCost / 2))}
                  </button>
                )}
              </>
            )}
            {bank.mortgaged[p.id] ? (
              <button type="button" className="ojk-btn" style={smallButton} onClick={() => act(() => unmortgage(bank, p.id))}>
                Lift −{formatMoney(unmortgageCost(p))}
              </button>
            ) : (
              h === 0 && (
                <button type="button" className="ojk-btn" style={smallButton} onClick={() => act(() => mortgage(bank, p.id))}>
                  Mortgage +{formatMoney(mortgageValue(p))}
                </button>
              )
            )}
          </div>
        );
      })}
      <div style={{ borderTop: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.12)", marginTop: 6, paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
        <span style={{ fontSize: 14 }}>Out of money and nothing left to mortgage?</span>
        <div role="radiogroup" aria-label="Bankrupt to" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 13, color: INK_DIM }}>Owed to</span>
          {[...bank.names.flatMap((n, s) => (s === seat || bank.out[s] ? [] : [{ v: s as number | "bank", l: n }])), { v: "bank" as const, l: "Bank" }].map((o) => (
            <button key={String(o.v)} type="button" role="radio" aria-checked={creditor === o.v} className="ojk-btn" onClick={() => setCreditor(o.v)} style={pickStyle(creditor === o.v)}>
              {o.l}
            </button>
          ))}
        </div>
        <GlassButton onClick={() => act(() => bankrupt(bank, seat, creditor), "soft")} style={{ borderColor: "rgba(248,113,113,0.5)", color: "var(--th-danger, #fecaca)" }}>
          {bank.names[seat]} goes bankrupt
        </GlassButton>
      </div>
    </div>
  );
}

/* ---------- Trade ---------- */

function Trade({ bank, act }: { bank: Bank; act: (fn: () => Bank, sound?: "place" | "soft" | "double") => void }) {
  const [id, setId] = useState<string | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const owned = bank.edition.properties.filter((p) => bank.owner[p.id] !== undefined);
  const p = owned.find((q) => q.id === id) ?? null;
  const from = p ? bank.owner[p.id]! : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <span style={{ fontSize: 14, color: INK_DIM }}>Hand a property to another player. Settle any cash with Pay.</span>
      <PropertyPicker edition={bank.edition} bank={bank} value={id} onChange={setId} only={owned.map((q) => q.id)} />
      {p && from !== null && (
        <>
          <div role="radiogroup" aria-label="Give to" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 14 }}>
              {bank.names[from]} gives {p.name} to
            </span>
            {bank.names.map((n, s) =>
              s === from || bank.out[s] ? null : (
                <button key={s} type="button" role="radio" aria-checked={to === s} className="ojk-btn" onClick={() => setTo(s)} style={pickStyle(to === s)}>
                  {n}
                </button>
              ),
            )}
          </div>
          <GoldButton
            disabled={to === null}
            onClick={() => {
              if (to !== null) act(() => transfer(bank, p.id, to));
              setTo(null);
            }}
          >
            Hand it over
          </GoldButton>
        </>
      )}
    </div>
  );
}

/* ---------- Closing up ---------- */

function FinalStandings({ bank, colourOf, onBack, onClose }: { bank: Bank; colourOf: (s: number) => string; onBack: () => void; onClose: () => void }) {
  const table = standings(bank);
  return (
    <div style={{ maxWidth: 560, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>
      <BankHeader title="Counting up" sub="Cash, property at its price (half if mortgaged) and houses at cost" onBack={onBack} />
      <Glass as="div" style={{ padding: 16 }}>
        <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {table.map((row, i) => (
            <li key={row.seat} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderTop: i ? "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)" : undefined }}>
              <span style={{ width: 22, fontFamily: SERIF, fontSize: 20, color: i === 0 ? "var(--th-gold, #ffd978)" : INK_DIM }}>{i + 1}</span>
              <PlayerToken name={bank.names[row.seat]!} colour={colourOf(row.seat)} size={26} />
              <span style={{ flex: 1, fontSize: 16, fontWeight: i === 0 ? 700 : 500 }}>{bank.names[row.seat]}</span>
              <span style={{ fontFamily: SERIF, fontSize: 22 }}>{formatMoney(row.worth)}</span>
            </li>
          ))}
        </ol>
      </Glass>
      <GoldButton onClick={onClose}>Close the bank</GoldButton>
      <GlassButton onClick={onBack}>Keep playing</GlassButton>
    </div>
  );
}

/* ---------- Pieces ---------- */

function BankHeader({ title, sub, onBack }: { title: string; sub: string; onBack: () => void }) {
  return (
    <header style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 64 }}>
      <Coin glyph="夜" size={48} onClick={onBack} label="Back" />
      <div style={{ display: "flex", flexDirection: "column" }}>
        <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 26, color: CREAM }}>{title}</h1>
        <span style={{ fontSize: 13.5, color: INK_DIM }}>{sub}</span>
      </div>
    </header>
  );
}

function groupColour(edition: Edition, p: Property): string {
  if (p.kind === "station") return "#9fb8ad";
  if (p.kind === "utility") return "var(--th-ink, #f4efe0)";
  return edition.colours[p.group] ?? "#888";
}

function Swatch({ property, edition, size, faded }: { property: Property; edition: Edition; size: number; faded?: boolean }) {
  return (
    <span
      title={`${property.name}${faded ? " (mortgaged)" : ""}`}
      style={{ width: size, height: size * 1.2, borderRadius: 3, background: groupColour(edition, property), opacity: faded ? 0.35 : 1, boxShadow: "0 1px 2px rgba(var(--th-lo-rgb, 0,0,0), 0.4)", flex: "none", display: "inline-block" }}
    />
  );
}

function Houses({ n }: { n: number }) {
  if (n === 0) return null;
  const label = n === HOTEL ? "a hotel" : `${n} house${n > 1 ? "s" : ""}`;
  return (
    <span role="img" aria-label={label} style={{ display: "inline-flex", gap: 3 }}>
      {n === HOTEL ? <House colour="#e86a7a" /> : Array.from({ length: n }, (_, i) => <House key={i} colour="#7ee2a1" />)}
    </span>
  );
}

function House({ colour }: { colour: string }) {
  return (
    <svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true">
      <path d="M9 1 L17 8 L15 8 L15 15 L3 15 L3 8 L1 8 Z" fill={colour} />
    </svg>
  );
}

/** A title deed in ivory, the current rent line lit. */
function Deed({ property: p, bank }: { property: Property; bank: Bank }) {
  const level = bank.houses[p.id] ?? 0;
  const colour = groupColour(bank.edition, p);
  const rows: [string, string][] =
    p.kind === "street"
      ? [["Rent", p.rent[0]!], ["1 house", p.rent[1]!], ["2 houses", p.rent[2]!], ["3 houses", p.rent[3]!], ["4 houses", p.rent[4]!], ["Hotel", p.rent[5]!]].map(([l, v]) => [String(l), formatMoney(Number(v))])
      : p.kind === "station"
        ? [["1 station", "$25"], ["2 stations", "$50"], ["3 stations", "$100"], ["4 stations", "$200"]]
        : [["One utility", "dice × 4"], ["Both", "dice × 10"]];
  return (
    <div aria-label={`Title deed: ${p.name}`} role="img" style={{ width: 200, flex: "none", borderRadius: 10, background: IVORY, color: "#2a2340", boxShadow: `0 5px 0 ${IVORY_EDGE}, 0 14px 30px rgba(var(--th-lo-rgb, 0,0,0), 0.45)`, overflow: "hidden", transform: "rotate(-2deg)" }}>
      <div style={{ background: colour, padding: "10px 12px", textAlign: "center", color: p.kind === "utility" ? "#2a2340" : "#1a1206" }}>
        <div style={{ fontSize: 10.5, letterSpacing: "2px", fontWeight: 700 }}>TITLE DEED</div>
        <div style={{ fontFamily: SERIF, fontSize: 17, fontWeight: 700 }}>{p.name}</div>
      </div>
      <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 3, fontSize: 13.5 }}>
        {rows.map(([label, value], i) => {
          const lit = p.kind === "street" && i === level && bank.owner[p.id] !== undefined;
          return (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "2px 6px", borderRadius: 6, background: lit ? "#cdeed4" : undefined, fontWeight: lit ? 700 : 400 }}>
              <span>{label}</span>
              <span>{value}</span>
            </div>
          );
        })}
        <div style={{ marginTop: 6, fontSize: 12, color: "#6a5a3a", display: "flex", justifyContent: "space-between" }}>
          <span>Price {formatMoney(p.price)}</span>
          {p.kind === "street" && <span>House {formatMoney(p.houseCost)}</span>}
        </div>
      </div>
    </div>
  );
}

/** Every square that can be owned, as coloured chips. */
function PropertyPicker({ edition, bank, value, onChange, only }: { edition: Edition; bank: Bank; value: string | null; onChange: (id: string) => void; only?: readonly string[] }) {
  const list = useMemo(() => edition.properties.filter((p) => !only || only.includes(p.id)), [edition, only]);
  return (
    <div role="radiogroup" aria-label="Property" style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 168, overflowY: "auto", padding: 2 }}>
      {list.length === 0 && <span style={{ fontSize: 14, color: INK_DIM }}>Nobody owns anything yet</span>}
      {list.map((p) => {
        const on = value === p.id;
        const owner = bank.owner[p.id];
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={on}
            className="ojk-btn"
            onClick={() => onChange(p.id)}
            style={{ ...pickStyle(on), display: "inline-flex", alignItems: "center", gap: 6, minHeight: 34, fontSize: 13 }}
          >
            <Swatch property={p} edition={edition} size={10} />
            {p.name}
            {owner !== undefined && <span style={{ color: INK_DIM, fontSize: 11.5 }}>· {bank.names[owner]}</span>}
          </button>
        );
      })}
    </div>
  );
}

function SmallAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="ojk-btn" onClick={onClick} style={{ ...smallButton, height: 40, padding: "0 14px" }}>
      {children}
    </button>
  );
}

function PotIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7ee2a1" strokeWidth="2" aria-hidden="true">
      <path d="M5 7h14l-1.5 13h-11z" />
      <path d="M4 7h16" />
    </svg>
  );
}

const inputStyle: CSSProperties = { height: 42, borderRadius: 10, border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.16)", background: "rgba(var(--th-lo-rgb, 0,0,0), 0.22)", color: INK, fontFamily: SANS, fontSize: 15, padding: "0 10px" };
const smallButton: CSSProperties = { height: 34, padding: "0 10px", borderRadius: 999, border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.18)", background: "rgba(var(--th-hi-rgb, 255,255,255), 0.04)", color: INK, fontFamily: SANS, fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" };
const chipPanel: CSSProperties = { display: "flex", alignItems: "center", gap: 10, minHeight: 52, padding: "0 14px", borderRadius: 16, border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14)", background: "rgba(var(--th-lo-rgb, 0,0,0), 0.25)", color: INK, fontFamily: SANS };
const pickStyle = (on: boolean): CSSProperties => ({ minHeight: 36, padding: "0 12px", borderRadius: 999, border: `1px solid ${on ? GOLD_DEEP : "rgba(var(--th-hi-rgb, 255,255,255), 0.16)"}`, background: on ? "rgba(242,177,52,0.18)" : "transparent", color: on ? "var(--th-gold-soft, #ffe3a1)" : INK, fontFamily: SANS, fontSize: 14, fontWeight: on ? 700 : 500, cursor: "pointer" });
