import { useCallback, useState } from "react";
import { MahjongApp } from "./MahjongApp";
import { NightApp } from "./night/NightApp";
import { ErrorBoundary } from "./ErrorBoundary";
import { HallScreen } from "./screens/HallScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { KitStyles } from "./ui/kit";
import type { AreaId } from "./hall/games";

/** Where the app is: the hall, a table, or a screen of its own. */
type Area = "hall" | "settings" | "night" | AreaId;

/**
 * Ourjong's Game Hall. Each table keeps its own state while you are elsewhere (mahjong stays
 * mounted but draws nothing), so going back to the hall never loses a hand.
 */
export default function App() {
  const [area, setArea] = useState<Area>("hall");
  const [mahjongInProgress, setMahjongInProgress] = useState(false);
  const [resumeRequest, setResumeRequest] = useState(0);
  const toHall = useCallback(() => setArea("hall"), []);

  return (
    <>
      <KitStyles />
      <MahjongApp active={area === "mahjong"} onExit={toHall} onResumable={setMahjongInProgress} resumeRequest={resumeRequest} />
      <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
        <NightApp active={area === "night"} onExit={toHall} />
      </ErrorBoundary>
      {area !== "mahjong" && area !== "night" && (
        <ErrorBoundary onRecover={toHall} recoverLabel="Back to the Game Hall">
          {area === "hall" && (
            <HallScreen
              onOpen={(id) => setArea(id)}
              onGameNight={() => setArea("night")}
              onSettings={() => setArea("settings")}
              resume={
                mahjongInProgress
                  ? {
                      title: "Mahjong",
                      detail: "A game in progress",
                      onResume: () => {
                        setResumeRequest((n) => n + 1);
                        setArea("mahjong");
                      },
                    }
                  : null
              }
            />
          )}
          {area === "settings" && <SettingsScreen onBack={toHall} />}
        </ErrorBoundary>
      )}
    </>
  );
}
