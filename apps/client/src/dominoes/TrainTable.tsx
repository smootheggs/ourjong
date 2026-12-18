import { useEffect, useState } from "react";
import { train as t } from "@ourjong/dominoes";
import type { Domino } from "@ourjong/dominoes";
import { chime, haptic } from "../feedback";
import { clack } from "../sfx";
import { Panel, PanelButton, PanelLink, PanelLinks } from "../ui/Panel";
import { ButtonRow, InfoCard, SeatBar, TableButton, TableLinks } from "../ui/TableParts";
import { CardStage, CardTableLayout, MenuCoin, OppChip } from "../ui/cards/CardTable";
import { DominoHand, MeasureBox } from "../ui/dominoes/DominoHand";
import { DominoSeatIcon, DominoTile } from "../ui/dominoes/DominoTile";
import { RECONNECTING } from "../ui/duel/together";
import type { DominoNet } from "./net";

export const TRAIN_GLYPH = "⁙";

export interface TrainGame {
  readonly names: readonly string[];
  readonly level: t.TrainLevel;
  /** The engine of each round, in order (12 down). */
  readonly engines: readonly number[];
  readonly index: number;
  readonly round: t.TrainRound;
  readonly totals: readonly number[];
  /** Each finished round's scores. */
  readonly history: readonly (readonly number[])[];
}

export function newTrainGame(names: readonly string[], level: t.TrainLevel, rounds: number): TrainGame {
  const engines = Array.from({ length: rounds }, (_, i) => t.ENGINE_TOP - i);
  return { names, level, engines, index: 0, round: t.dealTrain(names.length, engines[0]!, 0, Math.random), totals: names.map(() => 0), history: [] };
}

export const trainFinished = (g: TrainGame) => g.history.length === g.engines.length;

/**
 * Mexican Train on the table: the engine on the left, one row per train — yours first, the
 * Mexican train last — showing the newest tiles. Choose a tile, then tap the train to put it on
 * (or tap the tile again when it fits only one).
 */
export function TrainTable({
  game,
  setGame,
  active,
  onMenu,
  onExit,
  onAgain,
  net,
}: {
  net?: DominoNet;
  game: TrainGame;
  setGame: (f: (g: TrainGame | null) => TrainGame | null) => void;
  active: boolean;
  onMenu: () => void;
  onExit: () => void;
  onAgain: () => void;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const r = game.round;
  const players = game.names.length;
  const done = !!r.over;
  const settled = game.history.length > game.index;

  // Bots move one step at a time: draw, then play or pass.
  useEffect(() => {
    if (net || !active || done || r.turn === 0) return;
    const id = setTimeout(
      () => {
        setGame((g) => {
          if (!g || g.round.over || g.round.turn === 0) return g;
          const rr = g.round;
          const m = t.trainBot(rr, g.level, Math.random);
          let next: t.TrainRound;
          if (m) {
            next = t.playTrain(rr, m);
            clack("place");
          } else if (t.canDraw(rr)) next = t.drawTrain(rr);
          else next = t.passTrain(rr);
          return { ...g, round: next };
        });
      },
      r.drawn ? 450 : 700,
    );
    return () => clearTimeout(id);
  }, [active, done, r, setGame]);

  // Score the round once it ends.
  useEffect(() => {
    if (!done || settled) return;
    chime();
    if (net) return;
    setGame((g) => {
      if (!g || g.history.length > g.index) return g;
      const scores = g.round.hands.map(t.handScore);
      return { ...g, history: [...g.history, scores], totals: g.totals.map((x, i) => x + scores[i]!) };
    });
  }, [done, settled, setGame]);

  const mine = r.hands[0]!;
  const yourTurn = r.turn === 0 && !done && (!net || net.linked);
  const moves = yourTurn ? t.trainMoves(r) : [];
  const playable = new Set(moves.map((m) => m.tile.id));
  const chosenMoves = chosen === null ? [] : moves.filter((m) => m.tile.id === chosen);
  const trainName = (i: number) => (r.trains[i]!.owner < 0 ? "Mexican train" : i === 0 ? "your train" : `${game.names[i]}'s train`);

  const play = (m: t.TrainMove) => {
    if (net) net.act(`play ${m.tile.id} ${m.train}`);
    else setGame((g) => (g ? { ...g, round: t.playTrain(g.round, m) } : g));
    setChosen(null);
    setNote(null);
    clack("place");
    haptic(8);
  };
  const pick = (tile: Domino) => {
    if (chosen === tile.id) {
      const options = moves.filter((m) => m.tile.id === tile.id);
      if (options.length === 1) return play(options[0]!);
      if (options.length > 1) setNote(`Tap a train for the ${tile.a}-${tile.b}.`);
      else setChosen(null);
      return;
    }
    setChosen(tile.id);
    if (yourTurn && !playable.has(tile.id)) setNote(`The ${tile.a}-${tile.b} doesn't fit anywhere yet.`);
    else setNote(null);
  };
  const tapTrain = (i: number) => {
    const m = chosenMoves.find((x) => x.train === i);
    if (m) play(m);
  };
  const drawOrPass = () => {
    if (net) net.act(t.canDraw(r) ? "draw" : "pass");
    else if (t.canDraw(r)) setGame((g) => (g ? { ...g, round: t.drawTrain(g.round) } : g));
    else if (t.canPass(r)) setGame((g) => (g ? { ...g, round: t.passTrain(g.round) } : g));
    setChosen(null);
    setNote(null);
    clack("soft");
  };
  const coach = () => {
    const m = t.trainBot(r, 3, Math.random);
    if (!m) return setNote(t.canDraw(r) ? "Nothing fits: draw a tile." : "Nothing fits: pass.");
    setChosen(m.tile.id);
    setNote(`Play the ${m.tile.a}-${m.tile.b} on ${trainName(m.train)}.`);
  };

  const status = (() => {
    if (net && !net.linked) return RECONNECTING;
    if (done) return r.over!.out !== null ? `${r.over!.out === 0 ? "You go" : `${game.names[r.over!.out]} goes`} out.` : "Nobody can play: the round is blocked.";
    if (r.open !== null) {
      const who = r.turn === 0 ? "You must" : `${game.names[r.turn]} must`;
      return `${who} cover the double on ${trainName(r.open)}.`;
    }
    if (r.turn !== 0) return `${game.names[r.turn]} to play…`;
    if (moves.length) return "Your turn: choose a tile, then a train.";
    return t.canDraw(r) ? "Nothing fits: draw from the boneyard." : "Nothing fits: pass, and your train opens.";
  })();
  const lastLine = (() => {
    const l = r.last;
    if (!l || done) return null;
    const who = game.names[l.seat];
    const own = l.seat === 0 ? "your own train" : "their own train";
    if (l.kind === "play") return `${who} played ${l.tile!.a}-${l.tile!.b} on ${l.train === t.mexican(r) ? "the Mexican train" : l.train === l.seat ? own : trainName(l.train!)}.`;
    if (l.kind === "draw") return `${who} drew a tile.`;
    return `${who} passed.`;
  })();

  const finished = trainFinished(game);
  const winner = finished ? game.totals.indexOf(Math.min(...game.totals)) : null;

  return (
    <>
      <CardStage label="Mexican Train">
        {(L) => {
          const landscape = L.mode === "landscape";
          const middle = (
            <MeasureBox label="Trains">
              {({ w, h }) => {
                const rows = r.trains.length;
                const s = Math.max(12, Math.min(w >= 600 ? 42 : 34, Math.floor(w / 16), Math.floor((h - 8) / (rows * 1.45))));
                const labelW = Math.min(110, Math.max(80, Math.round(w * 0.16)));
                const engineW = s * 1.4;
                const room = w - labelW - engineW - 16;
                const step = s * 2.16 + 3;
                const fit = Math.max(1, Math.floor(room / step) - 1);
                return (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                    <div aria-label={`Engine ${r.engine.a}-${r.engine.b}`} style={{ flex: "none", width: engineW, display: "flex", justifyContent: "center" }}>
                      <DominoTile a={r.engine.a} b={r.engine.b} size={s * 1.2} vertical look="train" />
                    </div>
                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: Math.round(s * 0.2) }}>
                      {r.trains.map((tr, i) => {
                        const target = chosenMoves.some((m) => m.train === i);
                        const open = tr.owner < 0 || tr.marker;
                        const shown = tr.tiles.slice(-fit);
                        const hidden = tr.tiles.length - shown.length;
                        const end = t.trainEnd(r, i);
                        const name = tr.owner < 0 ? "Mexican" : i === 0 ? "You" : game.names[i]!;
                        return (
                          <button
                            key={i}
                            type="button"
                            className="ojk-btn"
                            onClick={() => tapTrain(i)}
                            disabled={!target}
                            aria-label={`${tr.owner < 0 ? "Mexican train" : i === 0 ? "Your train" : `${name}'s train`}: ${tr.tiles.length} tiles, ends ${end}${tr.owner >= 0 && tr.marker ? ", open" : ""}${r.open === i ? ", double to cover" : ""}${target ? ". Play here" : ""}`}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 3,
                              minHeight: s * 1.4,
                              padding: "2px 6px",
                              borderRadius: 10,
                              border: `1px solid ${target ? "rgba(242,177,52,0.85)" : r.open === i ? "rgba(242,177,52,0.5)" : "rgba(var(--th-hi-rgb,255,255,255),0.08)"}`,
                              background: target ? "rgba(242,177,52,0.14)" : "rgba(0,0,0,0.12)",
                              color: "inherit",
                              cursor: target ? "pointer" : "default",
                              textAlign: "left",
                              opacity: 1,
                            }}
                          >
                            <span style={{ width: labelW - 12, flex: "none", fontSize: s < 18 ? 12 : 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {open && tr.owner >= 0 ? "⚑ " : tr.owner < 0 ? "★ " : ""}
                              {name}
                            </span>
                            {hidden > 0 && <span style={{ fontSize: 11, opacity: 0.7, flex: "none", marginRight: 2 }}>+{hidden}</span>}
                            {shown.map(({ tile, open: o }, k) => {
                              const near = tile.a === o ? tile.b : tile.a;
                              const dbl = tile.a === tile.b;
                              return dbl ? <DominoTile key={k} a={tile.a} b={tile.b} size={s * 0.66} vertical look="train" /> : <DominoTile key={k} a={near} b={o} size={s} look="train" />;
                            })}
                            {target && <span style={{ marginLeft: 4, fontSize: 18, color: "var(--th-gold, #ffd978)", flex: "none" }}>◂ {end}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }}
            </MeasureBox>
          );
          const drawLabel = t.canDraw(r) ? "Draw" : t.canPass(r) ? "Pass" : "Draw";
          const panel = (
            <>
              <InfoCard label={`Round ${game.index + 1} of ${game.engines.length} · engine ${r.engine.a}`} live compact={L.compact}>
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
                  {drawLabel}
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
              coin={<MenuCoin glyph={TRAIN_GLYPH} label="Mexican Train menu" onClick={onMenu} compact={L.compact} />}
              top={game.names.slice(1).map((name, k) => {
                const i = k + 1;
                return (
                  <OppChip
                    key={i}
                    name={name}
                    sub={`${r.hands[i]!.length} tiles · ${game.totals[i]} pts`}
                    cards={0}
                    active={r.turn === i && !done}
                    label={`${name}: ${r.hands[i]!.length} tiles, ${game.totals[i]} points`}
                  />
                );
              })}
              middle={middle}
              hand={
                <DominoHand tiles={mine} width={L.width} landscape={landscape} look="train" selected={new Set(chosen === null ? [] : [chosen])} playable={yourTurn ? playable : null} onPick={pick} />
              }
              panel={panel}
              you={
                <SeatBar
                  icon={<DominoSeatIcon />}
                  name="You"
                  sub={`${mine.length} tiles · ${game.totals[0]} pts · ${r.boneyard.length} in the boneyard`}
                  active={yourTurn}
                  label={`You: ${mine.length} tiles, ${game.totals[0]} points, ${r.boneyard.length} in the boneyard`}
                />
              }
            />
          );
        }}
      </CardStage>
      {done && settled && (
        <Panel
          label={finished ? "Game over" : "Round over"}
          glyph={TRAIN_GLYPH}
          title={finished ? (winner === 0 ? "You win!" : `${game.names[winner!]} wins`) : `Round ${game.index + 1} done`}
          subtitle={game.names.map((n, i) => `${n} ${game.history[game.index]![i]} (total ${game.totals[i]})`).join(" · ")}
          actions={
            finished ? (
              <PanelButton onClick={net ? net.again : onAgain} disabled={!!net && !net.isHost}>
                {net && !net.isHost ? "The host starts again" : "Play again"}
              </PanelButton>
            ) : (
              <PanelButton
                onClick={() => {
                  if (net) net.act("next");
                  else setGame((g) => (g ? { ...g, index: g.index + 1, round: t.dealTrain(players, g.engines[g.index + 1]!, g.index + 1, Math.random) } : g));
                  setChosen(null);
                  setNote(null);
                }}
              >
                Next round · engine {game.engines[game.index + 1]}
              </PanelButton>
            )
          }
        >
          <p style={{ margin: 0, fontSize: 14, opacity: 0.8 }}>Low score wins. Tiles left in hand count their pips; the double blank counts 50.</p>
          <PanelLinks>
            <PanelLink onClick={onMenu}>Menu</PanelLink>
            <PanelLink onClick={onExit}>Game Hall</PanelLink>
          </PanelLinks>
        </Panel>
      )}
    </>
  );
}
