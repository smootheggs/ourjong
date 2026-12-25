import { useCallback, useEffect, useMemo, useState } from "react";
import {
  EMPTY_MATCH,
  EMPTY_WHO_AM_I,
  WORD_PACKS,
  dealTurn,
  newCrossword,
  newFishbowl,
  newMindMeld,
  newWhoAmIRound,
  recordRound,
  recordWhoAmI,
  seededRng,
  startRound,
  syncPlayers,
  usedWordsOf,
  wordsFrom,
  wordsSeen,
  writeRound,
} from "@ourjong/night";
import type { Bank, CrosswordGame, FishbowlGame, MindMeldGame, ImposterMatch, ImposterRound, NightPlayer, Rng, WhoAmIMatch, WhoAmIRound } from "@ourjong/night";
import { Screen } from "../ui/kit";
import type { Felt } from "../ui/theme";
import { NIGHT_CSS } from "./parts";
import { browserStore, loadNightPrefs, saveNightPrefs } from "./nightStore";
import type { NightPrefs } from "./nightStore";
import { newKit } from "./kit";
import type { KitState } from "./kit";
import { NightHome } from "./screens/NightHome";
import { PlayersScreen } from "./screens/PlayersScreen";
import { PacksScreen } from "./screens/PacksScreen";
import { KitScreen } from "./screens/KitScreen";
import { NEW_SCORER, ScorerScreen } from "./screens/ScorerScreen";
import type { ScorerState } from "./screens/ScorerScreen";
import { CrosswordScreen } from "./screens/CrosswordScreen";
import { TycoonScreen } from "./screens/TycoonScreen";
import { loadTycoonPrefs, saveTycoonPrefs } from "./tycoonStore";
import type { TycoonPrefs } from "./tycoonStore";
import { DEFAULT_IMPOSTER, ImposterRoundScreen, ImposterSetup } from "./screens/ImposterScreens";
import type { ImposterSettings } from "./screens/ImposterScreens";
import { TonightScreen } from "./screens/TonightScreen";
import { WhoAmIPlay, WhoAmISetup } from "./screens/WhoAmIScreens";
import { MindMeldPlay, MindMeldSetup } from "./screens/MindMeldScreens";
import { DEFAULT_FISHBOWL, FishbowlPlay, FishbowlSetup, FishbowlSlips } from "./screens/FishbowlScreens";
import type { FishbowlSettings } from "./screens/FishbowlScreens";
import "@fontsource/caveat/latin-500.css";
import "@fontsource/caveat/latin-ext-500.css";
import "@fontsource/caveat/latin-700.css";
import "@fontsource/caveat/latin-ext-700.css";

type NightView =
  | "home"
  | "players"
  | "packs"
  | "kit"
  | "imposter-setup"
  | "imposter"
  | "whoami-setup"
  | "whoami"
  | "mindmeld-setup"
  | "mindmeld"
  | "fishbowl-setup"
  | "fishbowl"
  | "tonight"
  | "scorer"
  | "crossword"
  | "tycoon";

/** Where a screen sends "back" to, and what to show after setting up players. */
const BACK: Record<NightView, NightView> = {
  home: "home",
  players: "home",
  packs: "home",
  kit: "home",
  "imposter-setup": "home",
  imposter: "imposter-setup",
  "whoami-setup": "home",
  whoami: "whoami-setup",
  "mindmeld-setup": "home",
  mindmeld: "mindmeld-setup",
  "fishbowl-setup": "home",
  fishbowl: "fishbowl-setup",
  tonight: "home",
  scorer: "home",
  crossword: "home",
  tycoon: "home",
};

/** A fresh, unguessable seed per round. */
function freshRng(): Rng {
  const bytes = new Uint32Array(2);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    bytes[0] = Math.floor(Math.random() * 2 ** 32);
    bytes[1] = Math.floor(Math.random() * 2 ** 32);
  }
  return seededRng(`${Date.now()}-${bytes[0]}-${bytes[1]}`);
}

/**
 * Game Night: helpers for the board games on your table and party games to pass around.
 * Tonight's players, scores and rounds live here in memory; only the word packs (and the group,
 * when you choose to save it) are kept on the device.
 */
export function NightApp({ active, onExit }: { active: boolean; onExit: () => void }) {
  const [prefs, setPrefs] = useState<NightPrefs>(() => loadNightPrefs(browserStore()));
  const [players, setPlayersState] = useState<readonly NightPlayer[]>(() => prefs.group);
  const [view, setView] = useState<NightView>("home");
  const [returnTo, setReturnTo] = useState<NightView>("home");
  const [kit, setKit] = useState<KitState>(() =>
    newKit(
      prefs.group.map((p) => p.id),
      prefs.dice,
    ),
  );
  const [firstPlayer, setFirstPlayer] = useState<number | null>(null);
  const [imposterSettings, setImposterSettings] = useState<ImposterSettings>(DEFAULT_IMPOSTER);
  const [round, setRound] = useState<ImposterRound | null>(null);
  const [match, setMatch] = useState<ImposterMatch>(EMPTY_MATCH);
  const [revealSeat, setRevealSeat] = useState(0);
  const [guesser, setGuesser] = useState<string | null>(null);
  const [whoMs, setWhoMs] = useState(60_000);
  const [whoRound, setWhoRound] = useState<WhoAmIRound | null>(null);
  const [whoMatch, setWhoMatch] = useState<WhoAmIMatch>(EMPTY_WHO_AM_I);
  const [meld, setMeld] = useState<MindMeldGame | null>(null);
  const [fish, setFish] = useState<FishbowlGame | null>(null);
  const [fishSettings, setFishSettings] = useState<FishbowlSettings>(DEFAULT_FISHBOWL);
  const [fishDeal, setFishDeal] = useState(0);
  const [whoDeal, setWhoDeal] = useState(0);
  const [scorer, setScorer] = useState<ScorerState>(NEW_SCORER);
  const [crossword, setCrossword] = useState<CrosswordGame>(() => newCrossword(Math.max(2, prefs.group.length)));
  const [tycoonPrefs, setTycoonPrefs] = useState<TycoonPrefs>(() => loadTycoonPrefs(browserStore()));
  const [bank, setBank] = useState<Bank | null>(null);
  useEffect(() => saveTycoonPrefs(browserStore(), tycoonPrefs), [tycoonPrefs]);
  const rng = useMemo(() => freshRng(), []);

  useEffect(() => saveNightPrefs(browserStore(), prefs), [prefs]);
  // The dice you set up become the next night's dice too.
  useEffect(() => setPrefs((p) => (p.dice.join() === kit.dice.join() ? p : { ...p, dice: kit.dice })), [kit.dice]);

  const setPlayers = useCallback((next: readonly NightPlayer[]) => {
    setPlayersState(next);
    setKit((k) => ({
      ...k,
      pad: syncPlayers(
        k.pad,
        next.map((p) => p.id),
      ),
      turn: 0,
      wheel: { target: null, turns: k.wheel.turns },
    }));
    setFirstPlayer(null);
    setPrefs((p) => (p.saveGroup ? { ...p, group: next } : p));
    // A different table: the crossword game starts over; the scorer forgets who sat where.
    setCrossword((c) => (c.players === Math.max(2, next.length) ? c : newCrossword(Math.max(2, next.length))));
    setScorer((s) => ({ ...s, table: [], winner: null, discarder: null, dealer: null }));
  }, []);

  const updateKit = useCallback((update: (k: KitState) => KitState) => setKit(update), []);
  const words = useMemo(() => wordsFrom(new Set(prefs.packIds)), [prefs.packIds]);
  const packNames = WORD_PACKS.filter((p) => prefs.packIds.includes(p.id)).map((p) => p.name);

  const go = (next: NightView) => {
    setReturnTo(view);
    setView(next);
  };

  const dealImposter = () => {
    const seat = firstPlayer ?? revealSeat;
    const r = startRound(
      { playerIds: players.map((p) => p.id), imposters: imposterSettings.imposters, tellCategory: imposterSettings.tellCategory, talkMs: imposterSettings.talkMs },
      words,
      usedWordsOf(match),
      seat,
      rng,
    );
    setRound(r);
    setRevealSeat(seat + 1);
    setFirstPlayer(null);
    setView("imposter");
  };

  const finishRound = useCallback((r: ImposterRound) => setMatch((m) => recordRound(m, r)), []);
  const finishWho = useCallback((r: WhoAmIRound) => setWhoMatch((m) => recordWhoAmI(m, r)), []);

  const dealWho = (who: string) => {
    setGuesser(who);
    setWhoRound(newWhoAmIRound(who, words, wordsSeen(whoMatch), whoMs, rng));
    setWhoDeal((n) => n + 1);
    setView("whoami");
  };
  const nextGuesser = () => {
    const i = players.findIndex((p) => p.id === guesser);
    const next = players[(i + 1) % Math.max(1, players.length)];
    if (next) dealWho(next.id);
  };
  const activeGuesser = guesser !== null && players.some((p) => p.id === guesser) ? guesser : (players[0]?.id ?? null);

  if (!active) return null;

  const startMeld = () => {
    setMeld(dealTurn(newMindMeld(players.map((p) => p.id)), rng));
    setView("mindmeld");
  };
  const startFish = () => {
    setFish(
      newFishbowl(
        players.map((p) => p.id),
        fishSettings.rounds,
        fishSettings.turnMs,
      ),
    );
    setFishDeal((n) => n + 1);
    setView("fishbowl");
  };
  const felt: Felt =
    view === "imposter-setup" || view === "imposter"
      ? "rose"
      : view === "whoami-setup" || view === "whoami"
        ? "violet"
        : view === "mindmeld-setup" || view === "mindmeld"
          ? "teal"
          : view === "fishbowl-setup" || view === "fishbowl"
            ? "lagoon"
            : "night";
  const wide = view === "kit" || (view === "tycoon" && bank !== null) || view === "whoami" || (view === "imposter" && round !== null && round.phase.type !== "reveal" && round.phase.type !== "talk");
  const firstName = players.length > 0 ? (players[(firstPlayer ?? revealSeat) % players.length]?.name ?? null) : null;

  return (
    <Screen felt={felt} stars maxWidth={wide ? 1240 : view === "home" ? 820 : 560} label="Game Night">
      <style>{NIGHT_CSS}</style>
      {view === "home" && (
        <NightHome
          players={players}
          firstPlayer={firstPlayer !== null ? (players[firstPlayer] ?? null) : null}
          onBack={onExit}
          onPlayers={() => go("players")}
          onKit={() => go("kit")}
          onScorer={() => go("scorer")}
          onCrossword={() => go("crossword")}
          onTycoon={() => go("tycoon")}
          bankOpen={bank !== null}
          onImposter={() => go("imposter-setup")}
          onWhoAmI={() => go("whoami-setup")}
          onMindMeld={() => go("mindmeld-setup")}
          onFishbowl={() => go("fishbowl-setup")}
          onPacks={() => go("packs")}
          onTonight={() => go("tonight")}
        />
      )}
      {view === "players" && (
        <PlayersScreen
          players={players}
          onPlayers={setPlayers}
          saveGroup={prefs.saveGroup}
          groupName={prefs.groupName}
          onSaveGroup={(on) => setPrefs((p) => ({ ...p, saveGroup: on, group: on ? players : [] }))}
          onGroupName={(groupName) => setPrefs((p) => ({ ...p, groupName }))}
          onDone={() => setView(returnTo === "players" ? "home" : returnTo)}
        />
      )}
      {view === "packs" && <PacksScreen packIds={prefs.packIds} onPackIds={(packIds) => setPrefs((p) => ({ ...p, packIds }))} onBack={() => setView(returnTo === "packs" ? "home" : returnTo)} />}
      {view === "scorer" && (
        <ScorerScreen
          players={players}
          state={scorer}
          onState={setScorer}
          onRecord={(byPlayer) => {
            const written = writeRound(kit.pad, byPlayer);
            setKit((k) => ({ ...k, pad: written.pad }));
            return written.round;
          }}
          onBack={() => setView("home")}
          onPlayers={() => go("players")}
        />
      )}
      {view === "tycoon" && (
        <TycoonScreen players={players} prefs={tycoonPrefs} onPrefs={setTycoonPrefs} bank={bank} onBank={setBank} rng={rng} onBack={() => setView("home")} onPlayers={() => go("players")} />
      )}
      {view === "crossword" && <CrosswordScreen players={players} game={crossword} onGame={setCrossword} onBack={() => setView("home")} onPlayers={() => go("players")} />}
      {view === "kit" && <KitScreen players={players} kit={kit} onKit={updateKit} rng={rng} onBack={() => setView("home")} onFirstPlayer={setFirstPlayer} onPlayers={() => go("players")} />}
      {view === "imposter-setup" && (
        <ImposterSetup
          players={players}
          wordCount={words.length}
          packNames={packNames}
          settings={imposterSettings}
          onSettings={setImposterSettings}
          firstName={firstName}
          onStart={dealImposter}
          onPacks={() => go("packs")}
          onPlayers={() => go("players")}
          onBack={() => setView("home")}
        />
      )}
      {view === "imposter" && round !== null && (
        <ImposterRoundScreen
          round={round}
          onRound={setRound}
          players={players}
          match={match}
          onFinish={finishRound}
          onNextRound={dealImposter}
          onQuit={() => {
            setRound(null);
            setView(BACK.imposter);
          }}
        />
      )}
      {view === "whoami-setup" && (
        <WhoAmISetup
          players={players}
          guesser={activeGuesser}
          onGuesser={setGuesser}
          durationMs={whoMs}
          onDuration={setWhoMs}
          packNames={packNames}
          wordCount={words.length}
          scores={whoMatch.scores}
          onStart={() => activeGuesser && dealWho(activeGuesser)}
          onPacks={() => go("packs")}
          onPlayers={() => go("players")}
          onBack={() => setView("home")}
        />
      )}
      {view === "whoami" && whoRound !== null && (
        <WhoAmIPlay
          key={whoDeal}
          round={whoRound}
          onRound={setWhoRound}
          guesserName={players.find((p) => p.id === whoRound.guesser)?.name ?? ""}
          match={whoMatch}
          players={players}
          onFinish={finishWho}
          onNext={nextGuesser}
          onQuit={() => {
            setWhoRound(null);
            setView(BACK.whoami);
          }}
        />
      )}
      {view === "mindmeld-setup" && <MindMeldSetup players={players} onStart={startMeld} onPlayers={() => go("players")} onBack={() => setView("home")} />}
      {view === "mindmeld" && meld !== null && (
        <MindMeldPlay
          game={meld}
          onGame={setMeld}
          onDeal={() => setMeld((g) => (g ? dealTurn(g, rng) : g))}
          players={players}
          onQuit={() => {
            setMeld(null);
            setView(BACK.mindmeld);
          }}
        />
      )}
      {view === "fishbowl-setup" && (
        <FishbowlSetup players={players} settings={fishSettings} onSettings={setFishSettings} onStart={startFish} onPlayers={() => go("players")} onBack={() => setView("home")} />
      )}
      {view === "fishbowl" && fish !== null && fish.phase === "slips" && (
        <FishbowlSlips
          key={fishDeal}
          game={fish}
          onGame={setFish}
          players={players}
          slipsEach={fishSettings.slipsEach}
          words={words}
          rng={rng}
          onQuit={() => {
            setFish(null);
            setView(BACK.fishbowl);
          }}
        />
      )}
      {view === "fishbowl" && fish !== null && fish.phase !== "slips" && (
        <FishbowlPlay
          game={fish}
          onGame={setFish}
          players={players}
          rng={rng}
          onAgain={startFish}
          onQuit={() => {
            setFish(null);
            setView(BACK.fishbowl);
          }}
        />
      )}
      {view === "tonight" && <TonightScreen players={players} imposter={match} whoAmI={whoMatch} pad={kit.pad} onBack={() => setView("home")} />}
    </Screen>
  );
}
