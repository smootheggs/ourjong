import { useEffect, useState } from "react";
import { fives as f } from "@ourjong/dominoes";
import type { Domino } from "@ourjong/dominoes";
import type { ReactNode } from "react";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { Panel, PanelButton, PanelLink, PanelLinks } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DominoHand, MeasureBox } from "../ui/dominoes/DominoHand";
import { DominoSeatIcon, DominoTile } from "../ui/dominoes/DominoTile";
import { RECONNECTING } from "../ui/duel/together";
import type { DominoNet } from "./net";

export const FIVES_GLYPH = "⁙";

export interface FivesGame {
  readonly names: readonly string[];
  readonly level: f.FivesLevel;
  readonly target: number;
  readonly hand: f.FivesHand;
  readonly handNo: number;
}

export function newFivesGame(names: readonly string[], level: f.FivesLevel, target: number): FivesGame {
  return {
    names,
    level,
    target,
    hand: f.dealFives(
      names.length,
      names.map(() => 0),
      null,
      Math.random,
    ),
    handNo: 1,
  };
}

export const fivesWinner = (g: FivesGame): number | null => {
  const best = Math.max(...g.hand.scores);
  return best >= g.target ? g.hand.scores.indexOf(best) : null;
};

const ARM_NAME: Record<f.Arm, string> = { left: "left end", right: "right end", up: "top end", down: "bottom end" };

/**
 * All Fives on the table: the line laid out as a cross from the first tile (the spinner, when it's
 * a double), the newest tiles of each arm showing. Choose a tile and tap a lit end to play it.
 */
export function FivesTable({
  game,
  setGame,
  net,
  active,
  onMenu,
  onExit,
  onAgain,
}: {
  game: FivesGame;
  setGame: (f: (g: FivesGame | null) => FivesGame | null) => void;
  net?: DominoNet;
  active: boolean;
  onMenu: () => void;
  onExit: () => void;
  onAgain: () => void;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const h = game.hand;
  const winner = fivesWinner(game);
  const stopped = !!h.over || winner !== null;

  useEffect(() => {
    if (net || !active || stopped || h.turn === 0) return;
    const id = setTimeout(() => {
      setGame((g) => {
        if (!g || g.hand.over || fivesWinner(g) !== null || g.hand.turn === 0) return g;
        const m = f.fivesBot(g.hand, g.level, Math.random);
        if (m) {
          clack("place");
          return { ...g, hand: f.playFives(g.hand, m) };
        }
        return { ...g, hand: g.hand.boneyard.length ? f.drawFives(g.hand) : f.passFives(g.hand) };
      });
    }, 700);
    return () => clearTimeout(id);
  }, [active, stopped, h, setGame]);

  useEffect(() => {
    if (stopped) chime();
  }, [stopped]);

  const mine = h.hands[0]!;
  const yourTurn = h.turn === 0 && !stopped && (!net || net.linked);
  const moves = yourTurn ? f.fivesMoves(h) : [];
  const playable = new Set(moves.map((m) => m.tile.id));
  const chosenMoves = chosen === null ? [] : moves.filter((m) => m.tile.id === chosen);

  const play = (m: f.FivesMove) => {
    if (net) net.act(`play ${m.tile.id} ${m.arm ?? "first"}`);
    else setGame((g) => (g ? { ...g, hand: f.playFives(g.hand, m) } : g));
    setChosen(null);
    setNote(null);
    clack("place");
    haptic(8);
  };
  const pick = (tile: Domino) => {
    if (chosen === tile.id) {
      const options = moves.filter((m) => m.tile.id === tile.id);
      if (options.length === 1) return play(options[0]!);
      if (options.length > 1) setNote(`Tap a lit end for the ${tile.a}-${tile.b}.`);
      else setChosen(null);
      return;
    }
    setChosen(tile.id);
    setNote(yourTurn && !playable.has(tile.id) ? `The ${tile.a}-${tile.b} doesn't fit an end.` : null);
  };
  const drawOrPass = () => {
    if (net) net.act(h.boneyard.length ? "draw" : "pass");
    else setGame((g) => (g ? { ...g, hand: g.hand.boneyard.length ? f.drawFives(g.hand) : f.passFives(g.hand) } : g));
    setChosen(null);
    setNote(null);
    clack("soft");
  };
  const coach = () => {
    const m = f.fivesBot(h, 3, Math.random);
    if (!m) return setNote(h.boneyard.length ? "Nothing fits: draw." : "Nothing fits: pass.");
    setChosen(m.tile.id);
    const after = f.playFives({ ...h, over: null }, m);
    setNote(`Play the ${m.tile.a}-${m.tile.b}${m.arm ? ` on the ${ARM_NAME[m.arm]}` : ""}${after.last!.scored ? ` — it scores ${after.last!.scored}` : ""}.`);
  };

  const count = f.endCount(h.line);
  const status = (() => {
    if (net && !net.linked) return RECONNECTING;
    if (winner !== null) return `${winner === 0 ? "You reach" : `${game.names[winner]} reaches`} ${game.target}.`;
    if (h.over) return h.over.blocked ? "Nobody can play: the hand is blocked." : `${h.over.winner === 0 ? "You go" : `${game.names[h.over.winner]} goes`} out.`;
    if (h.turn !== 0) return `${game.names[h.turn]} to play…`;
    if (!h.line.center) return "You lead: play any tile.";
    if (moves.length) return "Your turn: choose a tile, then a lit end.";
    return h.boneyard.length ? "Nothing fits: draw from the boneyard." : "Nothing fits and the boneyard's empty: pass.";
  })();
  const lastLine = (() => {
    const l = h.last;
    if (!l) return null;
    return `${game.names[l.seat]} played ${l.tile.a}-${l.tile.b}${l.scored ? ` and scored ${l.scored}` : ""}.`;
  })();

  return (
    <>
      <CardStage label="All Fives">
        {(L) => {
          const middle = (
            <MeasureBox label="The line">
              {({ w, h: H }) => {
                const s = Math.max(13, Math.min(w >= 600 ? 44 : 34, Math.floor(w / 17), Math.floor(H / 10)));
                const c = h.line.center;
                const centerW = c ? (c.a === c.b ? s * 1.08 : s * 2.08) : s * 2.08;
                const centerH = c ? (c.a === c.b ? s * 2.12 : s * 1.12) : s * 1.12;
                const kH = Math.max(1, Math.floor((w - centerW) / 2 / (s * 2.08 + 2)));
                const kV = Math.max(1, Math.floor((H - centerH) / 2 / (s * 2.12 + 2)));
                const ghost = (arm: f.Arm | null) => {
                  const m = chosenMoves.find((x) => x.arm === arm);
                  if (!m) return null;
                  const vertical = arm === "up" || arm === "down";
                  const end = arm ? f.armEnd(h.line, arm) : null;
                  return (
                    <button
                      key="ghost"
                      type="button"
                      className="ojk-btn"
                      onClick={() => play(m)}
                      aria-label={arm ? `Play the ${m.tile.a}-${m.tile.b} on the ${ARM_NAME[arm]} (${end})` : `Lead the ${m.tile.a}-${m.tile.b}`}
                      style={{
                        width: vertical ? s * 1.08 : s * 2.08,
                        height: vertical ? s * 2.12 : s * 1.12,
                        flex: "none",
                        borderRadius: s * 0.15,
                        border: "2px dashed rgba(242,177,52,0.9)",
                        background: "rgba(242,177,52,0.18)",
                        color: "var(--th-gold, #ffd978)",
                        fontWeight: 800,
                        fontSize: Math.max(11, s * 0.5),
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      {end ?? "▸"}
                    </button>
                  );
                };
                const arm = (which: f.Arm): ReactNode => {
                  const placed = h.line.arms[which];
                  const vertical = which === "up" || which === "down";
                  const g = ghost(which);
                  // Leave room for the lit end (and the "+n" count) when there is one.
                  const k = Math.max(1, (vertical ? kV : kH) - (g ? 1 : 0) - (placed.length > (vertical ? kV : kH) - (g ? 1 : 0) ? 1 : 0));
                  const shown = placed.slice(-k);
                  const hidden = placed.length - shown.length;
                  const tiles = shown.map(({ tile, open }, i) => {
                    const near = tile.a === open ? tile.b : tile.a;
                    const dbl = tile.a === tile.b;
                    // A double sits across the line.
                    if (dbl) return <DominoTile key={i} a={tile.a} b={tile.b} size={s} vertical={!vertical} />;
                    const outFirst = which === "left" || which === "up";
                    return <DominoTile key={i} a={outFirst ? open : near} b={outFirst ? near : open} size={s} vertical={vertical} />;
                  });
                  const more =
                    hidden > 0 ? (
                      <span key="more" style={{ fontSize: 11, opacity: 0.7, flex: "none" }}>
                        +{hidden}
                      </span>
                    ) : null;
                  // Inner (centre-side) first, outward last; left and up run the other way on screen.
                  const inward = [more, ...tiles];
                  const items = which === "left" || which === "up" ? [g, ...inward.slice().reverse()] : [...inward, g];
                  return (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: vertical ? "column" : "row",
                        alignItems: "center",
                        justifyContent: which === "left" || which === "up" ? "flex-end" : "flex-start",
                        gap: 2,
                        width: "100%",
                        height: "100%",
                      }}
                    >
                      {items}
                    </div>
                  );
                };
                return (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gridTemplateRows: "1fr auto 1fr", width: w, height: H, alignItems: "center", justifyItems: "center" }}>
                    <div style={{ gridColumn: 2, gridRow: 1, height: "100%" }}>{arm("up")}</div>
                    <div style={{ gridColumn: 1, gridRow: 2, width: "100%" }}>{arm("left")}</div>
                    <div style={{ gridColumn: 2, gridRow: 2 }} aria-label={c ? `First tile ${c.a}-${c.b}${h.line.spinner ? ", the spinner" : ""}` : "No tiles yet"}>
                      {c ? (
                        <DominoTile a={c.a} b={c.b} size={s} vertical={c.a === c.b} glow={h.line.spinner ? "soft" : undefined} />
                      ) : (
                        (ghost(null) ?? <span style={{ opacity: 0.6, fontSize: 14 }}>The first tile goes here</span>)
                      )}
                    </div>
                    <div style={{ gridColumn: 3, gridRow: 2, width: "100%" }}>{arm("right")}</div>
                    <div style={{ gridColumn: 2, gridRow: 3, height: "100%" }}>{arm("down")}</div>
                  </div>
                );
              }}
            </MeasureBox>
          );
          const panel = (
            <>
              <InfoCard label={`Hand ${game.handNo} · ends ${count}${count && count % 5 === 0 ? " ✓" : ""} · to ${game.target}`} live compact={L.compact}>
                <span>{status}</span>
                {(note || lastLine) && <p style={{ margin: "6px 0 0", color: note ? "var(--th-gold-soft, #ffe3a1)" : "rgba(var(--th-ink-rgb,244,239,224),0.75)", fontSize: 14 }}>{note ?? lastLine}</p>}
              </InfoCard>
              <ButtonRow compact={L.compact}>
                {!net && (
                  <TableButton onClick={coach} disabled={!yourTurn}>
                    Coach
                  </TableButton>
                )}
                <TableButton gold={yourTurn && !moves.length} onClick={drawOrPass} disabled={!yourTurn || !!moves.length}>
                  {h.boneyard.length || !yourTurn || moves.length ? "Draw" : "Pass"}
                </TableButton>
              </ButtonRow>
              <TableLinks
                links={[
                  { label: net ? "Leave table" : "Menu", onClick: onMenu },
                  { label: "Game Hall", onClick: onExit },
                ]}
              />
            </>
          );
          return (
            <CardTableLayout
              layout={L}
              coin={<MenuCoin glyph={FIVES_GLYPH} label="All Fives menu" onClick={onMenu} compact={L.compact} />}
              top={game.names.slice(1).map((name, k) => {
                const i = k + 1;
                return (
                  <OppChip
                    key={i}
                    name={name}
                    sub={`${h.hands[i]!.length} tiles · ${h.scores[i]} pts`}
                    cards={0}
                    active={h.turn === i && !stopped}
                    label={`${name}: ${h.hands[i]!.length} tiles, ${h.scores[i]} points`}
                  />
                );
              })}
              middle={middle}
              hand={
                <DominoHand
                  tiles={mine}
                  width={L.width}
                  landscape={L.mode === "landscape"}
                  look="western"
                  selected={new Set(chosen === null ? [] : [chosen])}
                  playable={yourTurn ? playable : null}
                  onPick={pick}
                  maxSize={L.mode === "landscape" ? 52 : L.width >= 600 ? 56 : 40}
                />
              }
              panel={panel}
              you={
                <SeatBar
                  icon={<DominoSeatIcon />}
                  name="You"
                  sub={`${mine.length} tiles · ${h.scores[0]} pts · ${h.boneyard.length} in the boneyard`}
                  active={yourTurn}
                  label={`You: ${mine.length} tiles, ${h.scores[0]} points, ${h.boneyard.length} in the boneyard`}
                />
              }
            />
          );
        }}
      </CardStage>
      {stopped && (
        <Panel
          label={winner !== null ? "Game over" : "Hand over"}
          glyph={FIVES_GLYPH}
          title={
            winner !== null
              ? winner === 0
                ? "You win!"
                : `${game.names[winner]} wins`
              : h.over!.blocked
                ? `Blocked: ${game.names[h.over!.winner]} scores ${h.over!.points}`
                : `${game.names[h.over!.winner]} ${h.over!.winner === 0 ? "go" : "goes"} out for ${h.over!.points}`
          }
          subtitle={game.names.map((n, i) => `${n} ${h.scores[i]}`).join(" · ")}
          actions={
            winner !== null ? (
              <PanelButton onClick={net ? net.again : onAgain} disabled={!!net && !net.isHost}>
                {net && !net.isHost ? "The host starts again" : "Play again"}
              </PanelButton>
            ) : (
              <PanelButton
                onClick={() => {
                  if (net) net.act("next");
                  else setGame((g) => (g ? { ...g, handNo: g.handNo + 1, hand: f.dealFives(g.names.length, g.hand.scores, g.hand.over!.winner, Math.random) } : g));
                  setChosen(null);
                  setNote(null);
                }}
              >
                Next hand
              </PanelButton>
            )
          }
        >
          <PanelLinks>
            <PanelLink onClick={onMenu}>Menu</PanelLink>
            <PanelLink onClick={onExit}>Game Hall</PanelLink>
          </PanelLinks>
        </Panel>
      )}
    </>
  );
}
