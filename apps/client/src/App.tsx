import { useCallback, useState } from "react";
import { MahjongApp } from "./MahjongApp";
import { NightApp } from "./night/NightApp";
import { RummyApp } from "./rummy/RummyApp";
import { ChessApp } from "./chess/ChessApp";
import { GoApp } from "./go/GoApp";
import { XiangqiApp } from "./xiangqi/XiangqiApp";
import { ShogiApp } from "./shogi/ShogiApp";
import { ErrorBoundary } from "./ErrorBoundary";
import { HallScreen } from "./screens/HallScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { KitStyles } from "./ui/kit";
import type { AreaId } from "./hall/games";
import { lanInvite } from "./network/lanHost";
import { CardsPreview } from "./ui/cards/CardsPreview";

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
  // A guest who scanned a host's code goes straight to that mahjong table.
  const [area, setArea] = useState<Area>(() => (lanInvite() ? "mahjong" : "hall"));
  const [mahjongInProgress, setMahjongInProgress] = useState(false);
  const [rummyInProgress, setRummyInProgress] = useState(false);
  const [chessInProgress, setChessInProgress] = useState(false);
  const [goInProgress, setGoInProgress] = useState(false);
  const [xiangqiInProgress, setXiangqiInProgress] = useState(false);
  const [shogiInProgress, setShogiInProgress] = useState(false);
  const [resumeRequest, setResumeRequest] = useState(0);
  const toHall = useCallback(() => setArea("hall"), []);

  return (
    <>
      <KitStyles />
      <MahjongApp active={area === "mahjong"} onExit={toHall} onResumable={setMahjongInProgress} resumeRequest={resumeRequest} />
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <NightApp active={area === "night"} onExit={toHall} />
      </ErrorBoundary>
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <RummyApp active={area === "rummy"} onExit={toHall} onResumable={setRummyInProgress} />
      </ErrorBoundary>
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <ChessApp active={area === "chess"} onExit={toHall} onResumable={setChessInProgress} />
      </ErrorBoundary>
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <GoApp active={area === "go"} onExit={toHall} onResumable={setGoInProgress} />
      </ErrorBoundary>
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <XiangqiApp active={area === "xiangqi"} onExit={toHall} onResumable={setXiangqiInProgress} />
      </ErrorBoundary>
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <ShogiApp active={area === "shogi"} onExit={toHall} onResumable={setShogiInProgress} />
      </ErrorBoundary>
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
                      },
                    ]
                  : []),
                ...(rummyInProgress ? [{ id: "rummy" as const, title: "Rummy Tiles", detail: "A round in progress", onResume: () => setArea("rummy") }] : []),
                ...(chessInProgress ? [{ id: "chess" as const, title: "Chess", detail: "A game in progress", onResume: () => setArea("chess") }] : []),
                ...(goInProgress ? [{ id: "go" as const, title: "Go", detail: "A game in progress", onResume: () => setArea("go") }] : []),
                ...(xiangqiInProgress ? [{ id: "xiangqi" as const, title: "Xiangqi", detail: "A game in progress", onResume: () => setArea("xiangqi") }] : []),
                ...(shogiInProgress ? [{ id: "shogi" as const, title: "Shogi", detail: "A game in progress", onResume: () => setArea("shogi") }] : []),
              ]}
            />
          )}
          {area === "settings" && <SettingsScreen onBack={toHall} />}
        </ErrorBoundary>
      )}
    </>
  );
}
