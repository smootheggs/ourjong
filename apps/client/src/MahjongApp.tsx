import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { RULE_SETS, initializeGame, processAction } from "@ourjong/engine";
import type { GameAction, GameState, SeatIndex } from "@ourjong/engine";
import { GameTable } from "./components/GameTable";
import { Lobby } from "./components/Lobby";
import { ReferenceGuide } from "./components/ReferenceGuide";
import { PlayerSetupScreen } from "./components/PlayerSetup";
import { TutorialSandbox } from "./components/TutorialSandbox";
import { SessionProvider, resolveNames, useSession, useSessionStore } from "./session";
import type { SeatNames } from "./session";
import { DIFFICULTIES } from "./difficulty";
import { getSettings, updateSettings, useSettings } from "./settings";
import type { MahjongRules } from "./settings";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ErrorBoundary } from "./ErrorBoundary";
import { KitStyles } from "./ui/kit";
import type { BotLevel } from "@ourjong/engine";
import { INITIAL_DICE_FLOW, diceKeyOf, diceReducer, startRoll } from "./diceFlow";
import { useMultiplayer } from "./network/useMultiplayer";
import type { NetTarget } from "./network/useMultiplayer";
import { lanInvite, playTogetherAvailable } from "./network/lanHost";
import { onlineServer } from "./network/server";
import { resumeTarget } from "./network/resume";
import { useBubble } from "./ui/bubble";
import { DEFAULT_SEAT_SETUP, PassAndPlayTable, SeatSetupScreen, humanSeatsOf } from "./components/PassAndPlay";
import type { SeatSetup } from "./components/PassAndPlay";

/**
 * Thin wrapper over the engine's pure reducer. The engine throws on illegal moves,
 * so the wrapper keeps the previous state instead of crashing the UI.
 */
type AppAction = GameAction | { type: "new-game"; seed: string; names?: SeatNames; rules?: MahjongRules };

function gameReducer(state: GameState, action: AppAction): GameState {
  // Starting from the menu always deals a fresh game.
  if (action.type === "new-game") return createInitialState(action.seed, action.names, action.rules);
  try {
    return processAction(state, action);
  } catch (error) {
    console.warn("Rejected action:", action, error);
    return state;
  }
}

/** A new shuffle seed: unguessable and different on every call. */
function freshSeed(): string {
  const bytes = new Uint32Array(2);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    bytes[0] = Math.floor(Math.random() * 2 ** 32);
    bytes[1] = Math.floor(Math.random() * 2 ** 32);
  }
  return `${Date.now().toString(36)}-${bytes[0].toString(36)}${bytes[1].toString(36)}`;
}

/** The engine's rule set for each choice in Settings. */
const ENGINE_RULES = { hk: RULE_SETS["hk-old-style"], tw: RULE_SETS.taiwanese, jp: RULE_SETS.riichi } as const;

/** The menu's two rule sets, as the tagline and the picker name them. */
export const RULES_CHOICES: readonly { id: MahjongRules; label: string; native: string; tagline: string; hint: string }[] = [
  { id: "hk", label: "Hong Kong", native: "香港", tagline: "Hong Kong Old Style Mahjong", hint: "13 tiles, fan scoring, 3 fan to win" },
  { id: "tw", label: "Taiwanese", native: "台灣", tagline: "Taiwanese 16-tile Mahjong", hint: "16 tiles, flowers, tai scoring, any hand wins" },
  { id: "jp", label: "Riichi", native: "立直", tagline: "Japanese Riichi Mahjong", hint: "13 tiles, riichi and dora, han and fu, a yaku to win" },
];

function createInitialState(seed: string = freshSeed(), names?: SeatNames, rules: MahjongRules = "hk"): GameState {
  return initializeGame(ENGINE_RULES[rules], "demo-game", ["p1", "p2", "p3", "p4"], seed, names);
}

/** "menu" is the landing screen; the rest are the pages the top bar switches between. */
type View = "menu" | "setup" | "players" | "play" | "guide" | "tutorial" | "settings";
// "online" is Play Together: other devices on this Wi-Fi, or a game server (components/Lobby).
type Mode = "local" | "hotseat" | "online";

const MODES: readonly { id: Mode; label: string; hint: string }[] = [
  { id: "local", label: "Local Play", hint: "You and three computer players" },
  { id: "hotseat", label: "Pass & Play", hint: "Share one device, with bots in any empty seat" },
  { id: "online", label: "Play Together", hint: "Phones on this Wi-Fi, or online through a game server" },
];

export interface MahjongAppProps {
  /** Whether mahjong is on screen. Off screen it keeps its game (and pauses it) but draws nothing. */
  readonly active: boolean;
  /** Back to the Game Hall. */
  readonly onExit: () => void;
  /** Tells the hall whether there is a game to resume. */
  readonly onResumable?: (resumable: boolean) => void;
  /** Changes each time the hall's Resume is tapped: go straight back to the table. */
  readonly resumeRequest?: number;
}

/**
 * Mahjong: its menu, the tables, the guide and the puzzles. The session (names, the ledger switch
 * and the ledger) is held here in React state only, so it outlives every hand and round and is
 * gone when the app closes.
 */
export function MahjongApp(props: MahjongAppProps) {
  const store = useSessionStore();
  return (
    <SessionProvider value={store}>
      <AppBody {...props} />
    </SessionProvider>
  );
}

function AppBody({ active, onExit, onResumable, resumeRequest = 0 }: MahjongAppProps) {
  const { session, dispatch: sessionDispatch } = useSession();
  // The local game lives here, so opening the guide never loses your hand. The table itself
  // is unmounted while the guide is open, which pauses the bots until you come back.
  const [state, dispatchToEngine] = useReducer(gameReducer, undefined, () => createInitialState());

  // "Next Hand" is the engine's own "round-advance": it keeps or passes the dealership, moves
  // the round wind on and ends the match after the last hand. The reducer must stay pure, so the
  // fresh shuffle seed is picked here, before the action is dispatched.
  const dispatch = useCallback((action: GameAction) => {
    if (action.type === "system" && action.event === "round-advance" && action.payload?.seed === undefined) {
      const seed = freshSeed();
      dispatchToEngine({ ...action, payload: { ...action.payload, seed } });
      return;
    }
    dispatchToEngine(action);
  }, []);
  // Opened from a host's code (a guest's phone): straight to Play Together, joining that table.
  // A board game's invite (?game=chess) is that table's, not mahjong's.
  const [invite] = useState(() => {
    const i = lanInvite();
    return i && !i.game ? { code: i.code, url: i.url } : null;
  });
  // Android closed the app mid-game a moment ago: straight back to the same table.
  const [resumed] = useState(() => (invite ? null : resumeTarget("mahjong")));
  const [view, setView] = useState<View>(invite || resumed ? "play" : "menu");

  // The opening dice. Each time a hand is dealt the engine works out the roll first; the table
  // then plays the dice onto exactly those numbers and the game waits until they settle.
  const [dice, dispatchDice] = useReducer(diceReducer, INITIAL_DICE_FLOW);
  useLayoutEffect(() => {
    if (state.phase.type !== "setup" || dice.key === diceKeyOf(state)) return;
    dispatchDice(startRoll(state)); // before the first paint, so nothing flashes unrolled
  }, [state, dice.key]);
  const [mode, setMode] = useState<Mode>(invite || resumed ? "online" : "local");
  // Whether a local or Pass & Play game has been dealt this session (the hall offers to resume it).
  const [dealt, setDealt] = useState(false);
  // The kind of game that is actually running (the menu's choice only applies to the next one).
  const [gameMode, setGameMode] = useState<Mode>(invite || resumed ? "online" : "local");
  // Play Together: where the link goes (null until a way to play is picked in the lobby).
  const [netTarget, setNetTarget] = useState<NetTarget | null>(resumed);
  // Pass & Play: who sits where (edited on the setup screen), and whose hand is on screen now.
  const [seatSetup, setSeatSetup] = useState<SeatSetup>(DEFAULT_SEAT_SETUP);
  const [hotseatView, setHotseatView] = useState<SeatIndex>(0);
  // Local-play aids. They live in the top bar and are handed to the table.
  const [coachOn, setCoachOn] = useState(() => getSettings().coachDefault);
  const [peekOn, setPeekOn] = useState(false);
  // How strong the bots are. One setting for the whole app, remembered between visits; the tables
  // read it live, so changing it mid-game applies from the bots' next move.
  const { botLevel, mahjongRules, serverUrl } = useSettings();
  const setMahjongRules = useCallback((rules: MahjongRules) => updateSettings({ mahjongRules: rules }), []);
  const setBotLevel = useCallback((level: BotLevel) => updateSettings({ botLevel: level }), []);
  // Emoji floating over each seat (absolute seat numbers). `id` changes on every send so the
  // same emoji can be sent twice in a row and restart its animation.
  const [emojis, setEmojis] = useState<Partial<Record<number, { id: number; emoji: string }>>>({});
  const showEmoji = useCallback((seat: number, emoji: string) => {
    setEmojis((current) => ({ ...current, [seat]: { id: (current[seat]?.id ?? 0) + 1, emoji } }));
  }, []);
  const clearEmoji = useCallback((seat: number) => {
    setEmojis((current) => {
      const { [seat]: _gone, ...rest } = current;
      return rest;
    });
  }, []);

  // The socket exists only in Multiplayer mode, and it survives switching to the guide or the
  // tutorial, so you stay seated at the table while you look something up.
  const online = useMultiplayer(mode === "online" ? netTarget : null, showEmoji);
  const seated = online.gameState !== null && online.mySeat !== null;

  // Online: tell the server (it relays to everyone else) and show it over your own seat at once.
  // Local: just your own seat, which is always East.
  const handleEmojiClick = (emoji: string) => {
    if (gameMode === "online") {
      if (online.mySeat === null) return;
      online.sendEmoji(emoji);
      showEmoji(online.mySeat, emoji);
    } else if (gameMode === "hotseat") {
      showEmoji(hotseatView, emoji);
    } else {
      showEmoji(0, emoji);
    }
  };

  // Leaving a running game gives up the seat, so it takes two taps.
  const [confirmLeave, setConfirmLeave] = useState(false);
  useEffect(() => {
    if (!confirmLeave) return undefined;
    const id = setTimeout(() => setConfirmLeave(false), 3000);
    return () => clearTimeout(id);
  }, [confirmLeave]);

  const leaveTable = () => {
    if (!confirmLeave) {
      setConfirmLeave(true);
      return;
    }
    setConfirmLeave(false);
    online.leave();
  };

  // Start Game: a local game is dealt fresh each time (the dice roll with it); a multiplayer
  // game goes to the lobby. Resume picks the local game up where it was left.
  const startGame = () => {
    if (mode === "hotseat") {
      setView("setup");
      return;
    }
    if (mode === "online") setGameMode("online");
    if (mode === "local") {
      setCoachOn(getSettings().coachDefault);
      setDealt(true);
      dispatchToEngine({ type: "new-game", seed: freshSeed(), names: resolveNames(session.names), rules: getSettings().mahjongRules });
      sessionDispatch({ type: "clear-ledger" });
      setGameMode("local");
    }
    setView("play");
  };
  // Pass & Play: the seats are chosen, deal a fresh game.
  const dealHotseat = () => {
    setDealt(true);
    dispatchToEngine({ type: "new-game", seed: freshSeed(), names: resolveNames(session.names), rules: getSettings().mahjongRules });
    sessionDispatch({ type: "clear-ledger" });
    setGameMode("hotseat");
    setView("play");
  };
  // Every finished hand goes into the ledger (when it is on). Recording is idempotent, so this can
  // run on every change of state: a hand that is already in the ledger is not added again.
  useEffect(() => {
    if (state.phase.type === "hand-end") sessionDispatch({ type: "record-hand", state });
  }, [state, session.ledgerOn, sessionDispatch]);

  const resumable = mode === "online" ? seated : dealt && gameMode === mode;
  const anyGame = dealt || seated;
  useEffect(() => {
    onResumable?.(anyGame);
  }, [anyGame, onResumable]);

  useEffect(() => {
    if (resumeRequest > 0) setView("play");
  }, [resumeRequest]);

  // Off screen: the game is kept (every hook above), the table is unmounted, so the bots pause.
  if (!active) return null;

  if (view === "menu") {
    return (
      <div style={styles.app}>
        <style>{GLOBAL_CSS}</style>
        <MainMenu
          mode={mode}
          onMode={setMode}
          onStart={startGame}
          onResume={resumable ? () => setView("play") : null}
          onOpen={setView}
          botLevel={botLevel}
          onBotLevel={setBotLevel}
          rules={mahjongRules}
          onRules={setMahjongRules}
          onHall={onExit}
        />
      </div>
    );
  }

  if (view === "settings") {
    return (
      <div style={styles.app}>
        <style>{GLOBAL_CSS}</style>
        <KitStyles />
        <ErrorBoundary onRecover={() => setView("menu")}>
          <SettingsScreen onBack={() => setView("menu")} />
        </ErrorBoundary>
      </div>
    );
  }

  if (view === "players") {
    return (
      <div style={styles.app}>
        <style>{GLOBAL_CSS}</style>
        <PlayerSetupScreen
          names={session.names}
          onName={(seat, name) => sessionDispatch({ type: "set-name", seat, name })}
          ledgerOn={session.ledgerOn}
          onLedger={(on) => sessionDispatch({ type: "set-ledger-on", on })}
          onBack={() => setView("menu")}
        />
      </div>
    );
  }

  if (view === "setup") {
    return (
      <div style={styles.app}>
        <style>{GLOBAL_CSS}</style>
        <SeatSetupScreen value={seatSetup} onChange={setSeatSetup} onDeal={dealHotseat} onBack={() => setView("menu")} />
      </div>
    );
  }

  return (
    <div style={styles.app}>
      {/* The app is a fullscreen canvas: the page itself never scrolls. */}
      <style>{GLOBAL_CSS}</style>
      {view === "play" && !(gameMode === "online" && !seated) && <SocialMenu onEmoji={handleEmojiClick} />}
      {/* No bar and no title: just the coin, floating in the corner, opening the menu. (The
          Play Together lobby has its own way back.) */}
      {!(view === "play" && gameMode === "online" && !seated) && (
        <CornerMenu
          view={view}
          mode={gameMode}
          seated={seated}
          coachOn={coachOn}
          onCoach={setCoachOn}
          peekOn={peekOn}
          onPeek={setPeekOn}
          botLevel={botLevel}
          onBotLevel={setBotLevel}
          confirmLeave={confirmLeave}
          onLeave={leaveTable}
          onGo={setView}
        />
      )}

      <ErrorBoundary onRecover={() => setView("menu")}>
        <main style={view === "play" && !(gameMode === "online" && !seated) ? styles.mainFixed : styles.mainPage}>
          {view === "play" && gameMode === "hotseat" && (
            <PassAndPlayTable
              key={state.random.seed}
              dice={dice}
              onDiceAction={dispatchDice}
              state={state}
              dispatch={dispatch}
              humanSeats={humanSeatsOf(seatSetup)}
              botLevel={botLevel}
              emojis={emojis}
              onEmojiDone={clearEmoji}
              onViewSeat={setHotseatView}
            />
          )}

          {view === "play" && gameMode === "local" && (
            <GameTable
              gameState={state}
              onPlayerAction={dispatch}
              dice={dice}
              onDiceAction={dispatchDice}
              coachOn={coachOn}
              botLevel={botLevel}
              peek={peekOn}
              emojis={emojis}
              onEmojiDone={clearEmoji}
            />
          )}

          {view === "play" &&
            gameMode === "online" &&
            (online.gameState !== null && online.mySeat !== null ? (
              <GameTable
                gameState={online.gameState}
                onPlayerAction={online.sendAction}
                isMultiplayer
                mySeat={online.mySeat}
                clockOffsetMs={online.clockOffsetMs}
                emojis={emojis}
                onEmojiDone={clearEmoji}
                notice={online.status === "disconnected" ? "Connection lost. Reconnecting…" : online.actionError}
              />
            ) : (
              <Lobby
                net={online}
                target={netTarget}
                onTarget={setNetTarget}
                invite={invite}
                serverUrl={onlineServer(serverUrl)}
                onBack={() => setView("menu")}
                onSettings={() => setView("settings")}
              />
            ))}

          {view === "guide" && <ReferenceGuide />}
          {view === "tutorial" && <TutorialSandbox />}
        </main>
      </ErrorBoundary>
    </div>
  );
}

/* ---------- Play-aid switches ---------- */

const BulbIcon = () => (
  <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" />
  </svg>
);
const EyeIcon = () => (
  <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

/** A modern toggle switch: icon, label and a sliding thumb on a small track. */
function Switch({
  label,
  on,
  onChange,
  icon,
  block = false,
}: {
  label: string;
  on: boolean;
  onChange: (next: boolean) => void;
  icon: ReactNode;
  /** A full-width row, for lists. */
  block?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="oj-switch"
      aria-label={label}
      style={{
        ...styles.switchBase,
        ...(on ? styles.switchOn : null),
        ...(block ? styles.switchBlock : null),
      }}
    >
      <span style={styles.switchIcon}>{icon}</span>
      <span className="oj-switch-label" style={block ? { flex: 1, textAlign: "left" } : undefined}>
        {label}
      </span>
      <span className="oj-switch-track" style={on ? { ...styles.switchTrack, ...styles.switchTrackOn } : styles.switchTrack} aria-hidden="true">
        <span style={on ? { ...styles.switchThumb, ...styles.switchThumbOn } : styles.switchThumb} />
      </span>
    </button>
  );
}

/* ---------- The corner coin and its menu ---------- */

const BookIcon = () => (
  <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5zM4 5.5v16M8 7h8" />
  </svg>
);
const PuzzleIcon = () => (
  <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M9 9h.01M15 15h.01M9 15h.01M15 9h.01" />
  </svg>
);
const ExitIcon = () => (
  <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />
  </svg>
);
const HomeIcon = () => (
  <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
  </svg>
);

/**
 * The only chrome on screen during a game: the gold 麻 coin in the top-left corner. Tapping it
 * opens a glass panel with the secondary controls; tapping the coin again, tapping anywhere
 * outside the panel, or pressing Escape closes it.
 */
function CornerMenu({
  view,
  mode,
  seated,
  coachOn,
  onCoach,
  peekOn,
  onPeek,
  botLevel,
  onBotLevel,
  confirmLeave,
  onLeave,
  onGo,
}: {
  view: View;
  mode: Mode;
  seated: boolean;
  coachOn: boolean;
  onCoach: (on: boolean) => void;
  peekOn: boolean;
  onPeek: (on: boolean) => void;
  botLevel: BotLevel;
  onBotLevel: (level: BotLevel) => void;
  confirmLeave: boolean;
  onLeave: () => void;
  onGo: (view: View) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  // Inside the app on Android: float the table in a bubble over other apps.
  const bubble = useBubble("Mahjong");

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  // Going somewhere closes the panel; flipping a switch leaves it open.
  const go = (next: View) => {
    setOpen(false);
    onGo(next);
  };

  const playing = view === "play";
  return (
    <div ref={root} style={styles.cornerRoot}>
      <button
        type="button"
        className="oj-corner-coin"
        style={open ? { ...styles.cornerCoin, ...styles.cornerCoinOpen } : styles.cornerCoin}
        onClick={() => setOpen((on) => !on)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menu"
      >
        麻
      </button>

      {bubble.card}
      {open && (
        <div className="oj-dropdown" style={styles.dropdown} role="menu" aria-label="Game menu">
          {!playing && (
            <button type="button" role="menuitem" className="oj-item" style={styles.item} onClick={() => go("play")}>
              <span style={styles.switchIcon}>
                <HomeIcon />
              </span>
              Back to game
            </button>
          )}
          <button type="button" role="menuitem" className="oj-item" style={view === "guide" ? { ...styles.item, ...styles.itemOn } : styles.item} onClick={() => go("guide")}>
            <span style={styles.switchIcon}>
              <BookIcon />
            </span>
            Reference Guide
          </button>
          <button type="button" role="menuitem" className="oj-item" style={view === "tutorial" ? { ...styles.item, ...styles.itemOn } : styles.item} onClick={() => go("tutorial")}>
            <span style={styles.switchIcon}>
              <PuzzleIcon />
            </span>
            Tutorial Puzzles
          </button>
          {bubble.link && (
            <button
              type="button"
              role="menuitem"
              className="oj-item"
              style={styles.item}
              onClick={() => {
                bubble.link!.onClick();
                setOpen(false);
              }}
            >
              <span style={styles.switchIcon} aria-hidden="true">
                ◍
              </span>
              Bubble
            </button>
          )}

          {playing && mode === "local" && (
            <>
              <div style={styles.itemRule} role="separator" />
              <Switch block label="Coach" on={coachOn} onChange={onCoach} icon={<BulbIcon />} />
              <Switch block label="Peek" on={peekOn} onChange={onPeek} icon={<EyeIcon />} />
            </>
          )}

          {playing && mode !== "online" && (
            <>
              <div style={styles.itemRule} role="separator" />
              <DifficultyPicker value={botLevel} onChange={onBotLevel} compact />
            </>
          )}

          {mode === "online" && seated && (
            <>
              <div style={styles.itemRule} role="separator" />
              <button
                type="button"
                role="menuitem"
                className="oj-item"
                style={{ ...styles.item, ...styles.itemDanger }}
                onClick={() => {
                  onLeave();
                  if (confirmLeave) setOpen(false);
                }}
              >
                <span style={styles.switchIcon}>
                  <ExitIcon />
                </span>
                {confirmLeave ? "Tap again to leave" : "Leave table"}
              </button>
            </>
          )}

          <div style={styles.itemRule} role="separator" />
          <button type="button" role="menuitem" className="oj-item" style={styles.item} onClick={() => go("menu")}>
            <span style={styles.switchIcon}>
              <HomeIcon />
            </span>
            Mahjong menu
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Quick chat ---------- */

const QUICK_EMOJIS = ["👋", "😅", "🀄", "😤", "🙏", "👏", "😂", "🤔"] as const;

const ChatIcon = () => (
  <svg viewBox="0 0 24 24" width="54%" height="54%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 5h16v11H9l-5 4z" />
  </svg>
);

/**
 * The top-right counterpart to the corner coin: a glass chat button that opens a grid of quick
 * emoji. Closes the same ways the main menu does.
 */
function SocialMenu({ onEmoji }: { onEmoji: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  // Shows the emoji over your own seat; sending it to other players comes with the chat backend.
  const handleEmojiClick = (emoji: string) => {
    console.log("Quick chat emoji:", emoji);
    onEmoji(emoji);
    setOpen(false);
  };

  return (
    <div ref={root} style={styles.socialRoot}>
      <button
        type="button"
        className="oj-corner-coin"
        style={open ? { ...styles.socialButton, ...styles.socialButtonOpen } : styles.socialButton}
        onClick={() => setOpen((on) => !on)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Quick chat"
      >
        <ChatIcon />
      </button>

      {open && (
        <div className="oj-dropdown oj-dropdown-right" style={styles.socialDropdown} role="menu" aria-label="Quick chat">
          <div style={styles.emojiGrid}>
            {QUICK_EMOJIS.map((emoji) => (
              <button key={emoji} type="button" role="menuitem" className="oj-emoji" style={styles.emojiButton} onClick={() => handleEmojiClick(emoji)} aria-label={`Send ${emoji}`}>
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- AI difficulty ---------- */

/**
 * Novice / Intermediate / Expert as a segmented control. On the main menu it sits under the game
 * mode; in the in-game menu (`compact`) it is a labelled row that fits the dropdown.
 */
function DifficultyPicker({ value, onChange, compact = false }: { value: BotLevel; onChange: (level: BotLevel) => void; compact?: boolean }) {
  const current = DIFFICULTIES.find((d) => d.level === value) ?? DIFFICULTIES[0];
  return (
    <div style={compact ? styles.diffCompact : styles.diffWrap}>
      <span style={styles.diffLabel} id={compact ? "oj-diff-label-in" : "oj-diff-label"}>
        AI difficulty
      </span>
      <div style={compact ? { ...styles.menuModes, ...styles.diffTrack } : { ...styles.menuModes, marginTop: 0 }} role="radiogroup" aria-labelledby={compact ? "oj-diff-label-in" : "oj-diff-label"}>
        {DIFFICULTIES.map((item) => (
          <button
            key={item.level}
            type="button"
            role="radio"
            aria-checked={value === item.level}
            title={item.hint}
            onClick={() => onChange(item.level)}
            style={{
              ...(value === item.level ? styles.menuModeOn : styles.menuMode),
              ...(compact ? styles.diffOptionCompact : null),
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      {!compact && <span style={styles.diffHint}>{current.hint}</span>}
    </div>
  );
}

/* ---------- Main menu ---------- */

function MainMenu({
  mode,
  onMode,
  onStart,
  onResume,
  onOpen,
  botLevel,
  onBotLevel,
  rules,
  onRules,
  onHall,
}: {
  mode: Mode;
  onMode: (mode: Mode) => void;
  onStart: () => void;
  onResume: (() => void) | null;
  onOpen: (view: View) => void;
  botLevel: BotLevel;
  onBotLevel: (level: BotLevel) => void;
  rules: MahjongRules;
  onRules: (rules: MahjongRules) => void;
  onHall: () => void;
}) {
  const ruleChoice = RULES_CHOICES.find((r) => r.id === rules) ?? RULES_CHOICES[0];
  return (
    <main className="oj-menu" style={styles.menu}>
      <button type="button" className="oj-link" style={styles.menuHall} onClick={onHall} aria-label="Back to the Game Hall">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        Game Hall
      </button>
      <div style={styles.menuRingsClip} aria-hidden="true">
        <div className="oj-menu-rings" style={styles.menuRings} />
      </div>
      <div className="oj-menu-body" style={styles.menuBody}>
        <div className="oj-head">
          <div className="oj-menu-coin" style={styles.menuCoin} aria-hidden="true">
            麻
          </div>
          <h1 style={styles.menuTitle}>Mahjong</h1>
          <p style={styles.menuTagline}>{ruleChoice.tagline}</p>

          <div style={styles.menuRules} role="radiogroup" aria-label="Rules">
            {RULES_CHOICES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={rules === item.id}
                title={item.hint}
                onClick={() => onRules(item.id)}
                style={rules === item.id ? styles.menuModeOn : styles.menuMode}
              >
                <span lang={item.id === "hk" ? "zh-HK" : item.id === "jp" ? "ja" : "zh-TW"} style={styles.menuRuleNative}>
                  {item.native}
                </span>{" "}
                {item.label}
              </button>
            ))}
          </div>

          <button type="button" className="oj-start" style={styles.menuStart} onClick={onStart}>
            Start Game
          </button>
          {onResume && (
            <button type="button" className="oj-link" style={styles.menuResume} onClick={onResume}>
              Resume game
            </button>
          )}
        </div>

        <div className="oj-rest">
          <div style={styles.menuModes} role="group" aria-label="Game mode">
            {MODES.filter((item) => item.id !== "online" || playTogetherAvailable()).map((item) => (
              <button key={item.id} type="button" onClick={() => onMode(item.id)} aria-pressed={mode === item.id} title={item.hint} style={mode === item.id ? styles.menuModeOn : styles.menuMode}>
                {item.label}
              </button>
            ))}
          </div>

          {mode !== "online" && <DifficultyPicker value={botLevel} onChange={onBotLevel} />}

          <div style={styles.menuLinks}>
            <button type="button" className="oj-link" style={styles.menuLink} onClick={() => onOpen("guide")}>
              Reference Guide
            </button>
            <span style={styles.menuDot} aria-hidden="true">
              ·
            </span>
            <button type="button" className="oj-link" style={styles.menuLink} onClick={() => onOpen("tutorial")}>
              Tutorial Puzzles
            </button>
            <span style={styles.menuDot} aria-hidden="true">
              ·
            </span>
            <button type="button" className="oj-link" style={styles.menuLink} onClick={() => onOpen("players")}>
              Players
            </button>
            <span style={styles.menuDot} aria-hidden="true">
              ·
            </span>
            <button type="button" className="oj-link" style={styles.menuLink} onClick={() => onOpen("settings")}>
              Settings
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

const GLOBAL_CSS = `
html, body, #root { margin: 0; padding: 0; width: 100%; max-width: 100%; height: 100%; overflow: hidden; background: var(--th-room-base, #12382d); }
/* The viewport never moves sideways: nothing may widen the page, and no rubber-banding either.
   Panels that really scroll (the guide, puzzles, setup screens) do so inside themselves, and only
   vertically; anything wider than the screen (the menu's rings) is clipped by its own screen. */
html, body { overflow-x: hidden; overscroll-behavior-x: none; position: relative; }
.oj-menu, .oj-menu-body { max-width: 100%; }
*, *::before, *::after { box-sizing: border-box; }
button { font-family: inherit; }

.oj-tab, .oj-switch, .oj-item { transition: background 150ms ease, color 150ms ease, transform 100ms ease; }
.oj-switch:active, .oj-item:active { transform: scale(0.97); }
.oj-corner-coin { transition: transform 140ms ease, box-shadow 140ms ease; }
@media (hover: hover) {
  .oj-corner-coin:hover { transform: scale(1.06); }
  .oj-item:hover { background: rgba(var(--th-hi-rgb, 255,255,255), 0.08) !important; }
}
.oj-corner-coin:active { transform: scale(0.94); }
.oj-corner-coin:focus-visible, .oj-item:focus-visible { outline: 2px solid var(--th-gold-soft, #ffe3a1); outline-offset: 2px; }
.oj-dropdown-right { transform-origin: top right !important; }
.oj-emoji { transition: transform 140ms ease, background 140ms ease, box-shadow 140ms ease; }
@media (hover: hover) {
  .oj-emoji:hover { transform: scale(1.14); background: rgba(var(--th-hi-rgb, 255,255,255), 0.16) !important; box-shadow: 0 0 16px rgba(var(--th-hi-rgb, 255,255,255), 0.22); }
}
.oj-emoji:active { transform: scale(0.94); }
.oj-emoji:focus-visible { outline: 2px solid var(--th-gold-soft, #ffe3a1); outline-offset: 2px; }
.oj-dropdown { transform-origin: top left; animation: oj-drop 160ms cubic-bezier(0.2, 0.9, 0.3, 1.1) both; }
@keyframes oj-drop { from { opacity: 0; transform: translateY(-6px) scale(0.94); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .oj-dropdown { animation: none; } }

/* Main menu */
.oj-head, .oj-rest { display: contents; }
.oj-head > *, .oj-rest > * { animation: oj-rise 700ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.oj-head > *:nth-child(2) { animation-delay: 80ms; }
.oj-head > *:nth-child(3) { animation-delay: 140ms; }
.oj-head > *:nth-child(4) { animation-delay: 220ms; }
.oj-head > *:nth-child(n+5) { animation-delay: 280ms; }
.oj-rest > * { animation-delay: 340ms; }
.oj-rest > *:nth-child(n+2) { animation-delay: 400ms; }
/* A phone on its side: rules and Start on the left, mode and bots on the right. */
@media (max-height: 560px) and (min-width: 640px) {
  .oj-menu-body { flex-direction: row !important; align-items: center !important; max-width: 920px !important; gap: clamp(16px, 4vw, 48px) !important; }
  .oj-head, .oj-rest { display: flex; flex-direction: column; align-items: center; gap: 6px; flex: 1 1 0; min-width: 0; }
}
@keyframes oj-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
.oj-menu-rings { animation: oj-spin 120s linear infinite; }
@keyframes oj-spin { to { transform: translate(-50%, -50%) rotate(360deg); } }
.oj-start { transition: transform 140ms ease, filter 140ms ease, box-shadow 140ms ease; }
@media (hover: hover) { .oj-start:hover { transform: translateY(-2px); filter: brightness(1.07); } }
.oj-start:active { transform: translateY(3px) scale(0.98); box-shadow: 0 1px 0 #9a6410, 0 6px 14px rgba(0,0,0,0.4) !important; }
.oj-start:focus-visible, .oj-link:focus-visible { outline: 2px solid #ffe3a1; outline-offset: 3px; }
.oj-link { transition: color 150ms ease, opacity 150ms ease; }
@media (hover: hover) { .oj-link:hover { color: var(--th-gold-soft, #ffe3a1) !important; } }
@media (prefers-reduced-motion: reduce) {
  .oj-head > *, .oj-rest > *, .oj-menu-rings { animation: none; }
}
`;

const SERIF = '"Noto Serif TC", "Noto Serif CJK TC", "PingFang TC", "Hiragino Mincho ProN", serif';

const styles: Record<string, CSSProperties> = {
  app: {
    // The corner coin's size, and the square of the screen it keeps for itself.
    ["--oj-coin" as string]: "clamp(38px, 10.5vmin, 56px)",
    ["--oj-corner" as string]: "calc(var(--oj-coin) + 14px)",
    position: "fixed",
    inset: 0,
    width: "100%",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    background: "var(--th-room-base, #12382d)",
    color: "var(--th-ink, #f4efe0)",
    fontFamily: "system-ui, sans-serif",
  },
  // A floating glass bar: translucent dark, blurred, with a hairline edge and a soft shadow.
  // Segmented controls: a recessed track with a gold thumb on the active choice.
  // ---- Quick chat ----
  socialRoot: {
    position: "fixed",
    top: "max(8px, var(--safe-top))",
    right: "max(8px, var(--safe-right))",
    zIndex: 50,
  },
  socialButton: {
    width: "var(--oj-coin)",
    height: "var(--oj-coin)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 0,
    borderRadius: "50%",
    border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.18)",
    background: "linear-gradient(180deg, var(--th-glass, rgba(20,40,34,0.7)), var(--th-glass, rgba(8,20,16,0.7)))",
    WebkitBackdropFilter: "blur(12px)",
    backdropFilter: "blur(12px)",
    color: "var(--th-ink, #f4efe0)",
    cursor: "pointer",
    touchAction: "manipulation",
    boxShadow: "0 3px 10px rgba(var(--th-lo-rgb, 0,0,0), 0.45), inset 0 1px 0 rgba(255,255,255,0.12)",
  },
  socialButtonOpen: { borderColor: "rgba(242,177,52,0.6)", color: "var(--th-gold-soft, #ffe3a1)" },
  socialDropdown: {
    position: "absolute",
    top: "calc(100% + 8px)",
    right: 0,
    padding: 8,
    borderRadius: 16,
    background: "linear-gradient(180deg, var(--th-glass, rgba(20,40,34,0.82)), var(--th-glass, rgba(8,20,16,0.82)))",
    WebkitBackdropFilter: "blur(16px) saturate(1.3)",
    backdropFilter: "blur(16px) saturate(1.3)",
    border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14)",
    boxShadow: "0 14px 36px rgba(var(--th-lo-rgb, 0,0,0), 0.5), inset 0 1px 0 rgba(255,255,255,0.1)",
  },
  emojiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 4,
  },
  emojiButton: {
    width: 48,
    height: 48,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 0,
    border: "none",
    borderRadius: 12,
    background: "rgba(var(--th-hi-rgb, 255,255,255), 0.05)",
    fontSize: "1.75rem",
    lineHeight: 1,
    cursor: "pointer",
    touchAction: "manipulation",
  },
  // ---- Corner coin and its menu ----
  cornerRoot: {
    position: "fixed",
    top: "max(8px, var(--safe-top))",
    left: "max(8px, var(--safe-left))",
    zIndex: 50,
  },
  cornerCoin: {
    width: "var(--oj-coin)",
    height: "var(--oj-coin)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 0,
    border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.18)",
    borderRadius: "50%",
    background: "linear-gradient(180deg, #ffd978, #e09a1d)",
    color: "#3a2400",
    fontFamily: SERIF,
    fontWeight: 900,
    fontSize: "calc(var(--oj-coin) * 0.54)",
    lineHeight: 1,
    cursor: "pointer",
    touchAction: "manipulation",
    boxShadow: "0 3px 10px rgba(var(--th-lo-rgb, 0,0,0), 0.45), inset 0 1px 0 rgba(255,255,255,0.55)",
  },
  cornerCoinOpen: { boxShadow: "0 0 0 3px rgba(242,177,52,0.4), 0 3px 10px rgba(var(--th-lo-rgb, 0,0,0), 0.45), inset 0 1px 0 rgba(255,255,255,0.55)" },
  dropdown: {
    position: "absolute",
    top: "calc(100% + 8px)",
    left: 0,
    minWidth: "min(240px, calc(100vw - 24px))",
    maxHeight: "calc(100vh - 80px)",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 2,
    padding: 6,
    borderRadius: 16,
    background: "linear-gradient(180deg, var(--th-glass, rgba(20,40,34,0.82)), var(--th-glass, rgba(8,20,16,0.82)))",
    WebkitBackdropFilter: "blur(16px) saturate(1.3)",
    backdropFilter: "blur(16px) saturate(1.3)",
    border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14)",
    boxShadow: "0 14px 36px rgba(var(--th-lo-rgb, 0,0,0), 0.5), inset 0 1px 0 rgba(255,255,255,0.1)",
    color: "var(--th-ink, #f4efe0)",
  },
  item: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    minHeight: 44,
    padding: "0 14px 0 12px",
    border: "none",
    borderRadius: 11,
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.9)",
    fontFamily: "inherit",
    fontSize: "0.95rem",
    fontWeight: 600,
    textAlign: "left",
    cursor: "pointer",
    touchAction: "manipulation",
    whiteSpace: "nowrap",
  },
  itemOn: { background: "rgba(242,177,52,0.16)", color: "var(--th-gold-soft, #ffe3a1)" },
  itemDanger: { color: "var(--th-danger, #fecaca)" },
  itemRule: { height: 1, margin: "4px 8px", background: "rgba(var(--th-hi-rgb, 255,255,255), 0.1)" },
  switchBlock: {
    width: "100%",
    minHeight: 44,
    justifyContent: "flex-start",
    border: "none",
    borderRadius: 11,
    background: "transparent",
    boxShadow: "none",
    fontSize: "0.95rem",
    padding: "0 14px 0 12px",
  },
  // ---- Main menu ----
  menu: {
    position: "relative",
    flex: "1 1 0",
    minHeight: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflowX: "clip", // the decorative rings are wider than a portrait tablet: clip them, never scroll
    overflowY: "auto",
    padding: "clamp(16px, 4vmin, 48px)",
    background: "var(--th-room, radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%))",
  },
  // The rings are bigger than a portrait tablet. This box clips them, and clipped overflow cannot be scrolled to.
  menuRingsClip: { position: "absolute", inset: 0, overflow: "clip", pointerEvents: "none" },
  menuRings: {
    position: "absolute",
    left: "50%",
    top: "42%",
    width: "min(120vmin, 1100px)",
    height: "min(120vmin, 1100px)",
    transform: "translate(-50%, -50%)",
    borderRadius: "50%",
    border: "1px solid rgba(242,177,52,0.14)",
    boxShadow: "inset 0 0 0 clamp(40px, 9vmin, 110px) rgba(var(--th-lo-rgb, 0,0,0), 0.04), 0 0 0 clamp(40px, 9vmin, 110px) rgba(242,177,52,0.04)",
    pointerEvents: "none",
  },
  menuBody: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "clamp(8px, 1.8vmin, 16px)",
    textAlign: "center",
    maxWidth: "100%",
  },
  menuCoin: {
    width: "clamp(56px, 13vmin, 112px)",
    height: "clamp(56px, 13vmin, 112px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "50%",
    background: "linear-gradient(180deg, #ffd978, #e09a1d)",
    color: "#3a2400",
    fontFamily: SERIF,
    fontWeight: 900,
    fontSize: "clamp(1.8rem, 6.5vmin, 3.6rem)",
    lineHeight: 1,
    boxShadow: "0 10px 30px rgba(var(--th-lo-rgb, 0,0,0), 0.45), 0 0 0 clamp(4px, 1vmin, 8px) rgba(242,177,52,0.18), inset 0 2px 0 rgba(255,255,255,0.55)",
  },
  menuTitle: {
    margin: "clamp(4px, 1.2vmin, 12px) 0 0",
    fontSize: "clamp(2rem, 8.5vmin, 4.2rem)",
    fontWeight: 800,
    letterSpacing: "0.16em",
    paddingLeft: "0.16em",
    lineHeight: 1.05,
    color: "var(--th-cream, #f7f1de)",
    textShadow: "0 4px 24px rgba(var(--th-lo-rgb, 0,0,0), 0.45)",
  },
  menuTagline: {
    margin: 0,
    fontSize: "clamp(0.68rem, 1.9vmin, 0.95rem)",
    letterSpacing: "0.32em",
    paddingLeft: "0.32em",
    textTransform: "uppercase",
    opacity: 0.6,
  },
  menuStart: {
    marginTop: "clamp(14px, 4vmin, 40px)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "clamp(200px, 34vmin, 300px)",
    minHeight: "clamp(48px, 8vmin, 64px)",
    padding: "0 clamp(28px, 6vmin, 56px)",
    border: "1.5px solid rgba(var(--th-hi-rgb, 255,255,255), 0.65)",
    borderRadius: 16,
    background: "linear-gradient(180deg, #ffe08a 0%, #f6b73c 48%, #de8a14 100%)",
    color: "#3a2300",
    fontSize: "clamp(1rem, 2.8vmin, 1.35rem)",
    fontWeight: 800,
    letterSpacing: "0.08em",
    lineHeight: 1,
    cursor: "pointer",
    touchAction: "manipulation",
    textShadow: "0 1px 0 rgba(var(--th-hi-rgb, 255,255,255), 0.5)",
    boxShadow: "0 5px 0 #9a6410, 0 12px 26px rgba(var(--th-lo-rgb, 0,0,0), 0.4), inset 0 1px 0 rgba(255,255,255,0.7)",
  },
  menuResume: {
    border: "none",
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.75)",
    fontSize: "clamp(0.8rem, 2vmin, 1rem)",
    fontWeight: 600,
    letterSpacing: "0.04em",
    cursor: "pointer",
    padding: "4px 8px",
  },
  menuRules: {
    display: "flex",
    gap: 3,
    padding: 3,
    marginBottom: "clamp(4px, 1.2vmin, 12px)",
    borderRadius: 9999,
    background: "rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
    boxShadow: "inset 0 1px 3px rgba(var(--th-lo-rgb, 0,0,0), 0.4)",
  },
  menuRuleNative: { fontFamily: '"Noto Serif TC", "Songti TC", serif', fontWeight: 600 },
  menuModes: {
    display: "flex",
    gap: 3,
    padding: 3,
    marginTop: "clamp(6px, 1.6vmin, 16px)",
    borderRadius: 9999,
    background: "rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
    boxShadow: "inset 0 1px 3px rgba(var(--th-lo-rgb, 0,0,0), 0.4)",
  },
  menuMode: {
    minHeight: "clamp(32px, 5vmin, 42px)",
    padding: "0 clamp(12px, 2.6vmin, 22px)",
    border: "none",
    borderRadius: 9999,
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.75)",
    fontSize: "clamp(0.8rem, 1.9vmin, 1rem)",
    fontWeight: 700,
    cursor: "pointer",
    touchAction: "manipulation",
    whiteSpace: "nowrap",
    transition: "background 150ms ease, color 150ms ease",
  },
  menuModeOn: {
    minHeight: "clamp(32px, 5vmin, 42px)",
    padding: "0 clamp(12px, 2.6vmin, 22px)",
    border: "none",
    borderRadius: 9999,
    background: "var(--th-pick, rgba(244,239,224,0.94))",
    color: "var(--th-pick-ink, #12382d)",
    fontSize: "clamp(0.8rem, 1.9vmin, 1rem)",
    fontWeight: 700,
    cursor: "pointer",
    touchAction: "manipulation",
    whiteSpace: "nowrap",
    boxShadow: "0 2px 6px rgba(var(--th-lo-rgb, 0,0,0), 0.3)",
    transition: "background 150ms ease, color 150ms ease",
  },
  diffWrap: { display: "flex", flexDirection: "column", alignItems: "center", gap: 6, marginTop: "clamp(6px, 1.6vmin, 14px)", maxWidth: "100%" },
  diffCompact: { display: "flex", flexDirection: "column", gap: 6, padding: "6px 8px 8px" },
  diffLabel: { fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(var(--th-ink-rgb, 244,239,224), 0.6)" },
  diffTrack: { marginTop: 0, width: "100%" },
  diffOptionCompact: { flex: "1 1 auto", minWidth: 0, padding: "0 8px", fontSize: "0.78rem", letterSpacing: 0 },
  // Two lines tall whatever the hint says, so picking a difficulty never moves what is below it.
  diffHint: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxSizing: "content-box",
    height: "2.7em",
    maxWidth: 280,
    padding: "0 12px",
    fontSize: "0.8rem",
    lineHeight: 1.35,
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.6)",
    textAlign: "center",
  },
  menuLinks: { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6, marginTop: "clamp(4px, 1.2vmin, 12px)" },
  menuLink: {
    border: "none",
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.6)",
    fontSize: "clamp(0.74rem, 1.7vmin, 0.92rem)",
    fontWeight: 600,
    letterSpacing: "0.06em",
    cursor: "pointer",
    padding: "6px 8px",
  },
  menuDot: { opacity: 0.35 },
  menuHall: {
    position: "absolute",
    top: "max(10px, var(--safe-top))",
    left: "max(10px, var(--safe-left))",
    zIndex: 2,
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    padding: "0 12px 0 6px",
    border: "none",
    borderRadius: 999,
    background: "transparent",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.8)",
    fontSize: "0.95rem",
    fontWeight: 600,
    cursor: "pointer",
  },
  switchBase: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: "clamp(32px, 4.4vmin, 44px)",
    padding: "0 clamp(8px, 1.4vmin, 14px) 0 clamp(10px, 1.6vmin, 16px)",
    borderRadius: 9999,
    border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14)",
    background: "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.02))",
    color: "rgba(var(--th-ink-rgb, 244,239,224), 0.75)",
    fontFamily: "inherit",
    fontSize: "clamp(0.78rem, 1.6vmin, 1rem)",
    fontWeight: 700,
    letterSpacing: "0.03em",
    lineHeight: 1,
    cursor: "pointer",
    touchAction: "manipulation",
    whiteSpace: "nowrap",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
    transition: "background 160ms ease, color 160ms ease, border-color 160ms ease",
  },
  switchOn: {
    borderColor: "rgba(242,177,52,0.55)",
    background: "linear-gradient(180deg, rgba(242,177,52,0.22), rgba(242,177,52,0.08))",
    color: "var(--th-gold-soft, #ffe3a1)",
  },
  switchIcon: { display: "inline-flex", alignItems: "center", fontSize: "1.05em" },
  switchTrack: {
    position: "relative",
    width: 34,
    height: 18,
    flex: "none",
    borderRadius: 9999,
    background: "rgba(var(--th-lo-rgb, 0,0,0), 0.4)",
    boxShadow: "inset 0 1px 3px rgba(var(--th-lo-rgb, 0,0,0), 0.5)",
    transition: "background 160ms ease",
  },
  switchTrackOn: { background: "linear-gradient(180deg, #ffd978, #e8a21f)" },
  switchThumb: {
    position: "absolute",
    top: 2,
    left: 2,
    width: 14,
    height: 14,
    borderRadius: "50%",
    background: "var(--th-ink, #f4efe0)",
    boxShadow: "0 1px 3px rgba(var(--th-lo-rgb, 0,0,0), 0.5)",
    transition: "transform 180ms cubic-bezier(0.3, 1.4, 0.5, 1)",
  },
  switchThumbOn: { transform: "translateX(16px)" },
  // The game table fills <main> exactly and never scrolls; the Guide and Tutorial pages scroll
  // inside their own <main>, so the nav stays put and the page itself never moves.
  mainFixed: {
    flex: "1 1 0",
    minHeight: 0,
    minWidth: 0,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  },
  // Pages that scroll (the guide, the puzzles, the lobby) start below the corner coin.
  mainPage: {
    paddingTop: "var(--oj-corner)",
    flex: "1 1 0",
    minHeight: 0,
    minWidth: 0,
    overflowX: "hidden",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
  },
};
