import { useCallback, useMemo, useState } from "react";
import type { ComponentType } from "react";
import { MahjongApp } from "./MahjongApp";
import { NightApp } from "./night/NightApp";
import { RummyApp } from "./rummy/RummyApp";
import { ChessApp } from "./chess/ChessApp";
import { GoApp } from "./go/GoApp";
import { XiangqiApp } from "./xiangqi/XiangqiApp";
import { ShogiApp } from "./shogi/ShogiApp";
import { BackgammonApp } from "./backgammon/BackgammonApp";
import { DominoesApp } from "./dominoes/DominoesApp";
import { OthelloApp } from "./othello/OthelloApp";
import { TienGowApp } from "./tiengow/TienGowApp";
import { CheckersApp } from "./checkers/CheckersApp";
import { YachtApp } from "./yacht/YachtApp";
import { ChineseCheckersApp } from "./chinese/ChineseCheckersApp";
import { BlackjackApp } from "./cardgames/BlackjackApp";
import { Big2App } from "./cardgames/Big2App";
import { SpadesApp } from "./cardgames/SpadesApp";
import { PokerApp } from "./cardgames/PokerApp";
import { BaccaratApp } from "./cardgames/BaccaratApp";
import { BridgeApp } from "./cardgames/BridgeApp";
import { DoppelkopfApp } from "./cardgames/DoppelkopfApp";
import { DouDizhuApp } from "./cardgames/DouDizhuApp";
import { EuchreApp } from "./cardgames/EuchreApp";
import { GinApp } from "./cardgames/GinApp";
import { SkatApp } from "./cardgames/SkatApp";
import { ErrorBoundary } from "./ErrorBoundary";
import { HallScreen } from "./screens/HallScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { KitStyles } from "./ui/kit";
import { HALL_GAMES } from "./hall/games";
import type { AreaId } from "./hall/games";
import { lanInvite } from "./network/lanHost";
import { pendingTable } from "./network/resume";
import { CardsPreview } from "./ui/cards/CardsPreview";

/** A table that keeps its own game and says when there is one to come back to. */
type TableProps = { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void };

/** Every table but mahjong (which has its own resume and a Wi-Fi invite). */
const TABLES: readonly { id: Exclude<AreaId, "mahjong">; App: ComponentType<TableProps>; detail: string }[] = [
  { id: "rummy", App: RummyApp, detail: "A round in progress" },
  { id: "dominoes", App: DominoesApp, detail: "A game in progress" },
  { id: "tiengow", App: TienGowApp, detail: "A game in progress" },
  { id: "chess", App: ChessApp, detail: "A game in progress" },
  { id: "go", App: GoApp, detail: "A game in progress" },
  { id: "xiangqi", App: XiangqiApp, detail: "A game in progress" },
  { id: "shogi", App: ShogiApp, detail: "A game in progress" },
  { id: "backgammon", App: BackgammonApp, detail: "A match in progress" },
  { id: "othello", App: OthelloApp, detail: "A game in progress" },
  { id: "checkers", App: CheckersApp, detail: "A game in progress" },
  { id: "yacht", App: YachtApp, detail: "A game in progress" },
  { id: "chinese", App: ChineseCheckersApp, detail: "A game in progress" },
  { id: "big2", App: Big2App, detail: "A game in progress" },
  { id: "spades", App: SpadesApp, detail: "A game in progress" },
  { id: "poker", App: PokerApp, detail: "Your chips are on the table" },
  { id: "blackjack", App: BlackjackApp, detail: "Your chips are on the table" },
  { id: "skat", App: SkatApp, detail: "A game in progress" },
  { id: "doudizhu", App: DouDizhuApp, detail: "A game in progress" },
  { id: "euchre", App: EuchreApp, detail: "A game in progress" },
  { id: "bridge", App: BridgeApp, detail: "A Chicago in progress" },
  { id: "doppelkopf", App: DoppelkopfApp, detail: "A game in progress" },
  { id: "gin", App: GinApp, detail: "A game in progress" },
  { id: "baccarat", App: BaccaratApp, detail: "Your chips are on the table" },
];

/** `?preview=cards` opens the deck sheet instead of the hall (for checking the cards by eye). */
const PREVIEW = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("preview");

/** Where the app is: the hall, a table, or a screen of its own. */
type Area = "hall" | "settings" | "night" | AreaId;

/**
 * SlothLynx's Game Hall. Each table keeps its own state while you are elsewhere (mahjong stays
 * mounted but draws nothing), so going back to the hall never loses a hand.
 */
export default function App() {
  return PREVIEW === "cards" ? <CardsPreview /> : <Hall />;
}

function Hall() {
  // A guest who scanned a host's code goes straight to that table (mahjong, or the board game named).
  const [area, setArea] = useState<Area>(() => {
    const invite = lanInvite();
    // Or Android closed the app mid-game a moment ago: back to that table.
    const game = invite ? invite.game : pendingTable()?.game;
    if (!invite && !game) return "hall";
    // Dominoes' two games share one table in the hall, as do Skat and Offiziersskat.
    const area = game === "train" || game === "fives" ? "dominoes" : game === "offiziers" ? "skat" : game;
    const table = TABLES.find((t) => t.id === area);
    return table ? table.id : "mahjong";
  });
  const [mahjongInProgress, setMahjongInProgress] = useState(false);
  const [resumeRequest, setResumeRequest] = useState(0);
  const [inProgress, setInProgress] = useState<Partial<Record<AreaId, boolean>>>({});
  // One stable "resumable" callback per table, so a table's effects don't re-run on every render.
  const reporters = useMemo(
    () => Object.fromEntries(TABLES.map((t) => [t.id, (on: boolean) => setInProgress((m) => (m[t.id] === on ? m : { ...m, [t.id]: on }))])) as Record<string, (on: boolean) => void>,
    [],
  );
  const toHall = useCallback(() => setArea("hall"), []);
  // Ending a game from the hall starts its table afresh: a new key mounts a new table, with no game.
  const [epochs, setEpochs] = useState<Partial<Record<AreaId, number>>>({});
  const endGame = useCallback((id: AreaId) => {
    setEpochs((e) => ({ ...e, [id]: (e[id] ?? 0) + 1 }));
    if (id === "mahjong") {
      setMahjongInProgress(false);
      setResumeRequest(0);
    } else setInProgress((m) => ({ ...m, [id]: false }));
  }, []);

  return (
    <>
      <KitStyles />
      <MahjongApp key={`mahjong-${epochs.mahjong ?? 0}`} active={area === "mahjong"} onExit={toHall} onResumable={setMahjongInProgress} resumeRequest={resumeRequest} />
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <NightApp active={area === "night"} onExit={toHall} />
      </ErrorBoundary>
      {TABLES.map(({ id, App: Table }) => (
        <ErrorBoundary key={id} onRecover={toHall} recoverLabel="Back to the Game Hall">
          <Table key={epochs[id] ?? 0} active={area === id} onExit={toHall} onResumable={reporters[id]} />
        </ErrorBoundary>
      ))}
      {(area === "hall" || area === "settings") && (
        <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
          {area === "hall" && (
            <HallScreen
              onOpen={(id) => setArea(id)}
              onGameNight={() => setArea("night")}
              onSettings={() => setArea("settings")}
              resumes={[
                ...(mahjongInProgress
                  ? [
                      {
                        id: "mahjong" as const,
                        title: "Mahjong",
                        detail: "A game in progress",
                        onResume: () => {
                          setResumeRequest((n) => n + 1);
                          setArea("mahjong");
                        },
                        onEnd: () => endGame("mahjong"),
                      },
                    ]
                  : []),
                ...TABLES.filter((t) => inProgress[t.id]).map((t) => ({
                  id: t.id,
                  title: HALL_GAMES.find((g) => g.id === t.id)!.name,
                  detail: t.detail,
                  onResume: () => setArea(t.id),
                  onEnd: () => endGame(t.id),
                })),
              ]}
            />
          )}
          {area === "settings" && <SettingsScreen onBack={toHall} />}
        </ErrorBoundary>
      )}
    </>
  );
}
