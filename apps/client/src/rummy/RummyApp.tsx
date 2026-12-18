import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { botTurn, commitTurn, drawTile, moveTiles, newGame, nextRound, rackPenalty, splitIfPossible, startDraft, tidyTable } from "@ourjong/rummy";
import type { Destination, Draft, RummyState } from "@ourjong/rummy";
import { getSettings } from "../settings";
import { haptic, chime } from "../feedback";
import { clack } from "../sfx";
import type { FloatingEmoji } from "../ui/QuickChat";
import { Panel, PanelButton, PanelLink, PanelLinks } from "../ui/Panel";
import { OVERLAY_CSS } from "../ui/overlay";
import { INK, INK_DIM, SANS } from "../ui/theme";
import { RummySetupScreen } from "./RummySetupScreen";
import { RummyTable } from "./RummyTable";
import type { LastMove, RackSort } from "./RummyTable";
import { botReaction, defaultSetup, peopleIn, seatConfigs } from "./model";
import type { RummySetup } from "./model";
import { RummyCoin } from "./RummyTile";
import { useSeatPlay } from "../ui/seats/together";
import { useBubble } from "../ui/bubble";
import { encodeTurn, rummySeats } from "@ourjong/seats";

/** How long a bot "thinks" before its move shows, so people can follow the table. */
const BOT_PAUSE_MS = 900;

function freshSeed(): string {
  const bytes = new Uint32Array(2);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    bytes[0] = Math.floor(Math.random() * 2 ** 32);
    bytes[1] = Math.floor(Math.random() * 2 ** 32);
  }
  return `${Date.now().toString(36)}-${bytes[0]!.toString(36)}${bytes[1]!.toString(36)}`;
}

/**
 * Rummy Tiles: the setup, the table, Pass & Play's hand-over screen and the end of each round.
 * The game is held here in memory, so it waits while you visit the hall and is gone when the app
 * closes. Mounted all the time (like mahjong); off screen it draws nothing and the bots wait.
 */
export function RummyApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const [setup, setSetup] = useState<RummySetup>(() => defaultSetup(getSettings().botLevel));
  const [view, setView] = useState<"setup" | "table">("setup");
  const [localGame, setGame] = useState<RummyState | null>(null);
  const table = useSeatPlay(rummySeats, { title: "Rummy Tiles", glyph: "牌", hint: "Two to four devices, bots in empty seats", summary: () => `Runs and groups · first meld 30` });
  const online = table.online;
  const sharedView = table.together.view;
  // Across devices: the room's names, you first (the other seats are marked bots: players to watch).
  // Seated at a table across devices, only the host's game is ever shown: never this device's own
  // game, which would let you play on alone while the table waits (and the bots play "them").
  const atTable = table.together.target !== null;
  const game: RummyState | null = online && sharedView ? { ...sharedView, seats: sharedView.seats.map((s, i) => ({ ...s, name: table.together.names[i] ?? s.name })) } : atTable ? null : localGame;
  const linked = !online || table.together.connected;
  const [draft, setDraft] = useState<Draft | null>(null);
  /** The seat whose rack is on screen, once its player has said it's them. */
  const [shown, setShown] = useState<number | null>(null);
  const [orders, setOrders] = useState<Record<number, readonly number[]>>({});
  /** Each person's rack layout, kept for the whole game. */
  const [sorts, setSorts] = useState<Record<number, RackSort>>({});
  const [emojis, setEmojis] = useState<Partial<Record<number, FloatingEmoji>>>({});
  const showEmoji = useCallback((seat: number, emoji: string) => {
    setEmojis((current) => ({ ...current, [seat]: { id: (current[seat]?.id ?? 0) + 1, emoji } }));
  }, []);
  const clearEmoji = useCallback((seat: number) => {
    setEmojis((current) => {
      const next = { ...current };
      delete next[seat];
      return next;
    });
  }, []);
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [menu, setMenu] = useState(false);
  // Inside the app on Android: the table floats in a bubble over other apps.
  const bubble = useBubble("Rummy Tiles");
  const [confirmEnd, setConfirmEnd] = useState(false);

  const people = useMemo(() => (game ? peopleIn(game.seats) : []), [game]);
  const shared = people.length > 1;
  const onTurn = game && !game.end ? game.turn : null;
  const personOnTurn = onTurn !== null && people.includes(onTurn);
  // The rack on screen: the person on turn once revealed; with one person, always theirs.
  const me = !shared ? (people[0] ?? 0) : (shown ?? people[0] ?? 0);

  useEffect(() => onResumable?.((localGame !== null && localGame.end === null) || online), [localGame, online, onResumable]);
  useEffect(() => {
    if (online) setView("table");
  }, [online]);
  // Across devices a turn ends when the host says so: the draft goes once the turn has moved on.
  const onlineTurn = online && game ? `${game.round}|${game.turnCount}|${game.turn}` : "";
  useEffect(() => {
    if (online) {
      setDraft(null);
      setDeadline(null);
      setSending(null);
      awaiting.current = null;
    }
  }, [online, onlineTurn]);
  // A turn sent to the host: "Sending…" until the table moves on. If the host turns it down, or
  // nothing comes back, the sets stay where they are and the player hears why.
  const [sending, setSending] = useState<number | null>(null);
  const refused = table.together.net.refused;
  /** A draw or a turn went to the host and the table hasn't moved on yet. */
  const awaiting = useRef<"turn" | "draw" | null>(null);
  useEffect(() => {
    const what = awaiting.current;
    if (!refused || !online || !what) return;
    awaiting.current = null;
    setSending(null);
    setNotice(what === "turn" ? `Not taken by the table: ${refused.message}. Your sets are still out: tap Done again, or Undo.` : `Not taken by the table: ${refused.message}. Tap Draw again.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refused]);
  useEffect(() => {
    if (sending === null) return undefined;
    const id = setTimeout(() => {
      setSending(null);
      setNotice("Your turn hasn't reached the table yet. Check the Wi-Fi, then tap Done again.");
    }, 6_000);
    return () => clearTimeout(id);
  }, [sending]);

  /* ---------- Starting ---------- */

  const deal = () => {
    const g = newGame(seatConfigs(setup), freshSeed());
    setGame(g);
    setOrders({});
    setSorts({});
    setLastMove(null);
    setShown(null);
    setDraft(null);
    setView("table");
  };
  const nextRoundNow = () => {
    if (!game) return;
    if (online) return table.act("next");
    setGame(nextRound(game, freshSeed()));
    setOrders({});
    setLastMove(null);
    setShown(null);
    setDraft(null);
  };

  /* ---------- Turns ---------- */

  // A person's turn starts when their rack is on screen: the draft opens and the clock starts.
  useEffect(() => {
    if (!active || !game || game.end || !personOnTurn) return;
    if (shared && shown !== game.turn) return;
    if (draft === null) {
      setDraft(startDraft(game));
      setDeadline(setup.timer > 0 && !online ? Date.now() + setup.timer * 1000 : null);
    }
  }, [active, game, personOnTurn, shared, shown, draft, setup.timer]);

  const describe = (before: RummyState, after: RummyState, played: readonly number[]): string => {
    const seat = before.seats[before.turn]!;
    if (played.length > 0) {
      const first = !seat.melded ? " (first meld)" : "";
      return `${seat.name} played ${played.length} tile${played.length === 1 ? "" : "s"}${first}.`;
    }
    return after.seats[before.turn]!.rack.length > seat.rack.length ? `${seat.name} drew a tile.` : `${seat.name} passed.`;
  };

  const finishTurn = useCallback(
    (before: RummyState, after: RummyState, played: readonly number[]) => {
      setGame(after);
      setDraft(null);
      setDeadline(null);
      setLastMove({ seat: before.turn, played, text: describe(before, after, played) });
      if (shared) setShown(null);
      if (after.end) chime();
      // Now and then a bot reacts, with the same quick-chat emoji people use.
      const reaction = botReaction(before, after, played.length, Math.random);
      if (reaction) setTimeout(() => showEmoji(reaction.seat, reaction.emoji), 350);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shared, showEmoji],
  );

  // Bots move on their own, one at a time, while the table is on screen.
  useEffect(() => {
    if (online || atTable || !active || view !== "table" || !game || game.end || menu) return;
    const seat = game.seats[game.turn]!;
    if (!seat.bot) return;
    const id = setTimeout(() => {
      const plan = botTurn(game, seat.bot!);
      if (plan) {
        const played = seat.rack.filter((t) => !plan.rack.some((u) => u.id === t.id)).map((t) => t.id);
        clack(played.length > 2 ? "shuffle" : "double");
        finishTurn(game, commitTurn(game, plan), played);
      } else {
        clack("soft");
        finishTurn(game, drawTile(game), []);
      }
    }, BOT_PAUSE_MS);
    return () => clearTimeout(id);
  }, [active, view, game, menu, finishTurn]);

  const draw = useCallback(() => {
    if (!game || !draft || !linked) return;
    haptic(15);
    clack("soft");
    if (online) {
      awaiting.current = "draw";
      return table.act("draw");
    }
    finishTurn(game, drawTile(game), []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, draft, finishTurn, online, linked]);

  const done = () => {
    if (!linked) return setNotice("Reconnecting to the table… your sets stay out until it's back.");
    if (!game || !draft || sending !== null) return;
    try {
      const after = commitTurn(game, draft);
      if (online) {
        haptic([10, 40, 10]);
        clack("double");
        setSending(Date.now());
        awaiting.current = "turn";
        return table.act(encodeTurn(draft.table));
      }
      const played = game.seats[game.turn]!.rack.filter((t) => !draft.rack.some((u) => u.id === t.id)).map((t) => t.id);
      haptic([10, 40, 10]);
      clack("double");
      finishTurn(game, after, played);
    } catch {
      // checkTurn already greys out Done; a race with the clock lands here, and the clock wins.
    }
  };

  // The turn clock: time up undoes the turn and draws a tile.
  useEffect(() => {
    if (deadline === null || !active || atTable) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [deadline, active]);
  useEffect(() => {
    if (deadline !== null && now >= deadline && draft && game && !game.end && !atTable) {
      finishTurn(game, drawTile(game), []);
      setLastMove((m) => (m ? { ...m, text: `Time's up: ${game.seats[game.turn]!.name}'s turn was undone and a tile drawn.` } : m));
    }
  }, [now, deadline, draft, game, finishTurn]);
  // Away in the hall, the clock stops: coming back starts the turn's clock again.
  useEffect(() => {
    if (active && draft && setup.timer > 0 && !atTable) setDeadline(Date.now() + setup.timer * 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const move = (tileIds: readonly number[], to: Destination) => {
    if (!game || !draft) return;
    let next = moveTiles(game, draft, tileIds, to);
    // A tile dropped into the middle of a run splits it into two runs, when that makes two sets.
    if (to.kind === "set" && next !== draft) next = splitIfPossible(next, to.setId);
    if (next !== draft) {
      haptic(8);
      clack(to.kind === "rack" ? "soft" : tileIds.length > 2 ? "shuffle" : "place");
    }
    setDraft(next);
  };
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return undefined;
    const id = setTimeout(() => setNotice(null), notice.length > 60 ? 8000 : 3500);
    return () => clearTimeout(id);
  }, [notice]);
  const tidy = () => {
    if (!game || !draft) return;
    const r = tidyTable(game, draft);
    if (r.outcome === "tidied" || r.outcome === "partial") {
      setDraft(r.draft);
      clack("shuffle");
      haptic(10);
    }
    setNotice(
      r.outcome === "tidied"
        ? "Tidied: every set on the table is complete"
        : r.outcome === "partial"
          ? `Tidied what fits: ${r.loose} tile${r.loose === 1 ? "" : "s"} still to place`
          : r.outcome === "nothing"
            ? "Nothing to tidy"
            : "Those tiles can't make sets yet",
    );
  };
  const sort = (by: "runs" | "groups") => {
    clack("soft");
    setSorts((s) => ({ ...s, [me]: by }));
  };

  const leaveTable = () => {
    table.leave();
    setDraft(null);
    setMenu(false);
    setView("setup");
  };
  const closeMenu = () => {
    setMenu(false);
    setConfirmEnd(false);
  };

  if (!active) return null;
  if (table.lobby) return table.lobby;

  if ((view === "setup" && !online) || !game) {
    return <RummySetupScreen setup={setup} onSetup={setSetup} onDeal={deal} onHall={onExit} onResume={localGame && !localGame.end ? () => setView("table") : null} onTogether={table.openLobby} />;
  }

  // Pass & Play: a person's turn, but their rack isn't up yet.
  const handOver = shared && personOnTurn && shown !== game.turn;

  return (
    <>
      {handOver ? (
        <HandOver name={game.seats[game.turn]!.name} lastMove={lastMove?.text ?? null} onShow={() => setShown(game.turn)} onMenu={() => setMenu(true)} />
      ) : (
        <RummyTable
          game={game}
          draft={personOnTurn && game.turn === me ? draft : null}
          me={me}
          hideRack={shared && shown === null}
          rackOrder={orders[me] ?? []}
          sortBy={sorts[me] ?? null}
          emojis={emojis}
          onEmoji={(emoji) => showEmoji(me, emoji)}
          onEmojiDone={clearEmoji}
          lastMove={lastMove}
          deadline={deadline}
          timerMs={setup.timer * 1000}
          now={now}
          onMove={move}
          onSort={sort}
          onUndo={() => game && setDraft(startDraft(game))}
          onTidy={tidy}
          notice={notice ?? (sending !== null ? "Sending your turn to the table…" : null)}
          onDraw={draw}
          onDone={done}
          onMenu={() => setMenu(true)}
          onBubble={bubble.link?.onClick}
        />
      )}

      {bubble.card}
      {game.end && <RoundEnd game={game} onNext={nextRoundNow} onSetup={online ? leaveTable : () => setView("setup")} onHall={online ? leaveTable : onExit} />}

      {menu && (
        <Panel
          label="Rummy menu"
          mark={<RummyCoin size={44} />}
          title="Rummy Tiles"
          subtitle={`Round ${game.round} · ${game.pool.length} tiles in the pool`}
          onDismiss={closeMenu}
          actions={<PanelButton onClick={closeMenu}>Keep playing</PanelButton>}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <PanelButton
              variant="pass"
              onClick={() => {
                setMenu(false);
                onExit();
              }}
            >
              Back to the Game Hall
            </PanelButton>
            {bubble.link && (
              <PanelButton
                variant="pass"
                onClick={() => {
                  setMenu(false);
                  bubble.link!.onClick();
                }}
              >
                Float in a bubble
              </PanelButton>
            )}
            {!online && (
              <PanelButton
                variant="pass"
                onClick={() => {
                  setMenu(false);
                  setView("setup");
                }}
              >
                Setup and how it plays
              </PanelButton>
            )}
            {online && (
              <PanelButton
                variant="pass"
                onClick={() => {
                  setMenu(false);
                  leaveTable();
                }}
              >
                Leave the table
              </PanelButton>
            )}
            {!online && (
              <PanelButton
                variant="pass"
                onClick={() => {
                  if (!confirmEnd) return setConfirmEnd(true);
                  setMenu(false);
                  setConfirmEnd(false);
                  setGame(null);
                  setDraft(null);
                  setView("setup");
                }}
              >
                <span style={confirmEnd ? { color: "var(--th-danger, #fecaca)" } : undefined}>{confirmEnd ? "Tap again to end the game" : "End this game"}</span>
              </PanelButton>
            )}
          </div>
        </Panel>
      )}
    </>
  );
}

/** Pass & Play's privacy screen, in the menu's look: the rack stays hidden until its owner taps. */
function HandOver({ name, lastMove, onShow, onMenu }: { name: string; lastMove: string | null; onShow: () => void; onMenu: () => void }) {
  return (
    <main
      role="dialog"
      aria-modal="true"
      aria-label={`Pass the tablet to ${name}`}
      style={{
        position: "fixed",
        inset: 0,
        boxSizing: "border-box",
        background: "var(--th-room, radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%)), var(--th-room-base, #12382d)",
        color: INK,
        fontFamily: SANS,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "clamp(12px, 2.4vmin, 22px)",
        padding: "max(24px, var(--safe-top)) max(24px, var(--safe-right)) max(24px, var(--safe-bottom)) max(24px, var(--safe-left))",
        textAlign: "center",
      }}
    >
      <style>{OVERLAY_CSS}</style>
      <div style={{ position: "absolute", top: "max(14px, var(--safe-top))", left: "max(16px, var(--safe-left))" }}>
        <RummyCoin onClick={onMenu} label="Rummy menu" size={48} />
      </div>
      <p style={{ margin: 0, fontSize: "0.8rem", fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.66)" }}>Pass the tablet to</p>
      <h1
        style={{
          margin: 0,
          maxWidth: "100%",
          overflowWrap: "anywhere",
          fontSize: "clamp(2rem, 8.5vmin, 4.2rem)",
          fontWeight: 800,
          letterSpacing: "0.08em",
          lineHeight: 1.1,
          color: "var(--th-cream, #f7f1de)",
          textShadow: "0 4px 24px rgba(var(--th-lo-rgb, 0,0,0), 0.45)",
        }}
      >
        {name}
      </h1>
      {lastMove && <p style={{ margin: 0, fontSize: 15, color: INK_DIM }}>{lastMove}</p>}
      <button type="button" className="ourjong-btn ourjong-btn-next" onClick={onShow} style={{ minWidth: "min(300px, 100%)", marginTop: 8 }}>
        I'm {name}: show my tiles
      </button>
    </main>
  );
}

/** The end of a round: who won, how, and the running scores. */
function RoundEnd({ game, onNext, onSetup, onHall }: { game: RummyState; onNext: () => void; onSetup: () => void; onHall: () => void }) {
  const end = game.end!;
  const winner = game.seats[end.winner]!;
  const order = game.seats.map((s, i) => ({ s, i })).sort((a, b) => game.scores[b.i]! - game.scores[a.i]!);
  const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  return (
    <Panel
      label="Round over"
      mark={<RummyCoin size={52} />}
      title={end.reason === "out" ? `${winner.name} went out!` : `${winner.name} wins the round`}
      subtitle={end.reason === "out" ? `Round ${game.round}: an empty rack.` : `Round ${game.round}: the pool ran dry and nobody could play, so the lowest rack wins.`}
      actions={<PanelButton onClick={onNext}>Next round</PanelButton>}
    >
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 15, fontVariantNumeric: "tabular-nums" }}>
        <thead>
          <tr style={{ color: INK_DIM, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.12em" }}>
            <th style={{ textAlign: "left", padding: "4px 0", fontWeight: 700 }}>Player</th>
            <th style={{ textAlign: "right", fontWeight: 700 }}>Left</th>
            <th style={{ textAlign: "right", fontWeight: 700 }}>Round</th>
            <th style={{ textAlign: "right", fontWeight: 700 }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {order.map(({ s, i }) => (
            <tr key={i} style={{ borderTop: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.08)" }}>
              <td style={{ padding: "8px 0", textAlign: "left", fontWeight: i === end.winner ? 700 : 500 }}>{s.name}</td>
              <td style={{ textAlign: "right", color: INK_DIM }}>{rackPenalty(s.rack)}</td>
              <td style={{ textAlign: "right", color: game.roundScores![i]! > 0 ? "var(--th-ok, #bbf7d0)" : game.roundScores![i]! < 0 ? "var(--th-danger, #fecaca)" : INK }}>
                {signed(game.roundScores![i]!)}
              </td>
              <td style={{ textAlign: "right", fontWeight: 700 }}>{signed(game.scores[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <PanelLinks>
        <PanelLink onClick={onSetup}>New game</PanelLink>
        <PanelLink onClick={onHall}>Game Hall</PanelLink>
      </PanelLinks>
    </Panel>
  );
}
