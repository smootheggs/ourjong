import { useCallback, useEffect, useState } from "react";
import { getSettings } from "../settings";
import { GameMenu, MenuChoice } from "../ui/GameMenu";
import { Panel, PanelButton, RuleList } from "../ui/Panel";
import { FIVES_GLYPH, FivesTable, fivesWinner, newFivesGame } from "./FivesTable";
import type { FivesGame } from "./FivesTable";
import { TrainTable, newTrainGame, trainFinished } from "./TrainTable";
import type { TrainGame } from "./TrainTable";
import { FIVES_TARGETS, TRAIN_ROUNDS, fivesSeats, trainSeats } from "@ourjong/seats";
import { useSeatPlay } from "../ui/seats/together";
import type { SeatPlay } from "../ui/seats/together";
import type { DominoNet } from "./net";

type Variant = "train" | "fives";
type Level = 1 | 2 | 3;
const LEVELS = { 1: "Novice", 2: "Intermediate", 3: "Expert" } as const;
const BOTS = ["Ada", "Bo", "Cleo"];
const GLYPH = "⁙";

const RULES: Record<Variant, readonly string[]> = {
  train: [
    "Double-twelve tiles. Each round a double sits in the hub — the engine: 12-12 first, then one lower each round.",
    "Everyone has a train of their own leading from the hub, and there's the public Mexican train (★).",
    "On your turn put one matching tile on your own train, the Mexican train, or any open train (⚑).",
    "Nothing fits? Draw one. If it still doesn't fit, pass: your train opens (⚑) for everyone until you play on it again.",
    "Play a double and you go again; nobody may play elsewhere until it's covered.",
    "The round ends when someone goes out, or nobody can move. Pips left in hand count against you (double blank 50). Low total wins.",
  ],
  fives: [
    "Double-six tiles, seven each (five each with four players). The heaviest double leads the first hand; the winner leads the next.",
    "Match a tile to an open end. A double played first is the spinner: once both its sides are covered, its top and bottom open too.",
    "After your play, if the ends add up to a multiple of five, you score it. A double at an end counts both halves.",
    "Nothing fits? Draw until something does. With the boneyard empty, pass.",
    "Go out and score the others' pips, rounded to five. If nobody can move, the lightest hand scores the rest's pips less its own.",
    "First to the target wins.",
  ],
};

/**
 * The dominoes table: Mexican Train or All Fives, you against one to three bots. Each variant keeps
 * its own game, so switching in the menu doesn't lose one.
 */
export function DominoesApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  const [variant, setVariant] = useState<Variant>("train");
  const [players, setPlayers] = useState(4);
  const [level, setLevel] = useState<Level>(() => getSettings().botLevel as Level);
  const [rounds, setRounds] = useState(13);
  const [target, setTarget] = useState(150);
  const [trainGame, setTrainGame] = useState<TrainGame | null>(null);
  const [fivesGame, setFivesGame] = useState<FivesGame | null>(null);
  const [view, setView] = useState<"setup" | Variant>("setup");
  const [rules, setRules] = useState(false);
  const [mode, setMode] = useState<"local" | "together">("local");
  const trainNet = useSeatPlay(trainSeats, {
    title: "Mexican Train",
    glyph: GLYPH,
    hint: "Two to four devices",
    choices: (o, set) => <MenuChoice<number> label="Rounds" value={o.rounds ?? 13} onChange={(n) => set({ rounds: n })} options={TRAIN_ROUNDS.map((n) => ({ value: n, label: `${n}` }))} />,
    summary: (o) => `Double-twelve · ${o.rounds ?? 13} rounds, low score wins`,
  });
  const fivesNet = useSeatPlay(fivesSeats, {
    title: "All Fives",
    glyph: FIVES_GLYPH,
    hint: "Two to four devices",
    choices: (o, set) => <MenuChoice<number> label="Game to" value={o.target ?? 150} onChange={(n) => set({ target: n })} options={FIVES_TARGETS.map((n) => ({ value: n, label: `${n}` }))} />,
    summary: (o) => `Double-six · first to ${o.target ?? 150}`,
  });
  // A table across devices: the host's game as this seat sees it, named by the room.
  const netOf = (p: SeatPlay<unknown>): DominoNet => ({ act: p.act, linked: p.together.connected, isHost: p.together.isHost, again: p.together.net.again });
  const named = <G extends { names: readonly string[] }>(p: SeatPlay<G>): G | null => (p.together.view ? { ...p.together.view, names: p.together.names } : null);
  const leaveNet = (p: SeatPlay<unknown>) => {
    p.leave();
    setView("setup");
  };

  const trainLive = !!trainGame && !trainFinished(trainGame);
  const fivesLive = !!fivesGame && fivesWinner(fivesGame) === null;
  useEffect(() => onResumable?.(trainLive || fivesLive || trainNet.online || fivesNet.online), [trainLive, fivesLive, trainNet.online, fivesNet.online, onResumable]);

  const names = (n: number) => ["You", ...BOTS.slice(0, n - 1)];
  const start = useCallback(() => {
    if (variant === "train") setTrainGame(newTrainGame(names(players), level, rounds));
    else setFivesGame(newFivesGame(names(players), level, target));
    setView(variant);
  }, [variant, players, level, rounds, target]);
  const updateTrain = useCallback((f: (g: TrainGame | null) => TrainGame | null) => setTrainGame(f), []);
  const updateFives = useCallback((f: (g: FivesGame | null) => FivesGame | null) => setFivesGame(f), []);

  if (!active) return null;
  if (trainNet.lobby) return trainNet.lobby;
  if (fivesNet.lobby) return fivesNet.lobby;
  const trainOnline = trainNet.online ? named(trainNet) : null;
  if (trainOnline)
    return (
      <TrainTable
        game={trainOnline}
        setGame={() => {}}
        active={active}
        onMenu={() => leaveNet(trainNet as SeatPlay<unknown>)}
        onExit={onExit}
        onAgain={() => {}}
        net={netOf(trainNet as SeatPlay<unknown>)}
      />
    );
  const fivesOnline = fivesNet.online ? named(fivesNet) : null;
  if (fivesOnline)
    return (
      <FivesTable
        game={fivesOnline}
        setGame={() => {}}
        active={active}
        onMenu={() => leaveNet(fivesNet as SeatPlay<unknown>)}
        onExit={onExit}
        onAgain={() => {}}
        net={netOf(fivesNet as SeatPlay<unknown>)}
      />
    );

  if (view === "train" && trainGame)
    return (
      <TrainTable
        game={trainGame}
        setGame={updateTrain}
        active={active}
        onMenu={() => setView("setup")}
        onExit={onExit}
        onAgain={() => setTrainGame(newTrainGame(trainGame.names, trainGame.level, trainGame.engines.length))}
      />
    );
  if (view === "fives" && fivesGame)
    return (
      <FivesTable
        game={fivesGame}
        setGame={updateFives}
        active={active}
        onMenu={() => setView("setup")}
        onExit={onExit}
        onAgain={() => setFivesGame(newFivesGame(fivesGame.names, fivesGame.level, fivesGame.target))}
      />
    );

  const resumable = variant === "train" ? trainLive : fivesLive;
  return (
    <>
      <GameMenu
        label="Dominoes"
        glyph={variant === "train" ? GLYPH : FIVES_GLYPH}
        title={variant === "train" ? "Mexican Train" : "All Fives"}
        tagline={variant === "train" ? `Double-twelve · ${rounds} rounds, low score wins` : `Double-six · score the fives, first to ${target}`}
        primary={
          <MenuChoice<Variant>
            label="Game"
            showLabel={false}
            value={variant}
            onChange={setVariant}
            options={[
              { value: "train", label: "Mexican Train", hint: "Trains from the hub" },
              { value: "fives", label: "All Fives", hint: "Score the ends" },
            ]}
          />
        }
        startLabel="Start Game"
        onStart={mode === "together" ? (variant === "train" ? trainNet.openLobby : fivesNet.openLobby) : start}
        onResume={resumable ? () => setView(variant) : null}
        onHall={onExit}
        links={[{ label: "How it plays", onClick: () => setRules(true) }]}
      >
        <MenuChoice<"local" | "together">
          label="Table"
          showLabel={false}
          value={mode}
          onChange={setMode}
          options={[
            { value: "local", label: "Local Play", hint: "You and the bots" },
            { value: "together", label: "Play Together", hint: "Two to four devices" },
          ]}
        />
        {mode === "local" && (
          <>
            <MenuChoice<number>
              label="Players"
              value={players}
              onChange={setPlayers}
              options={[2, 3, 4].map((n) => ({ value: n, label: `${n}`, hint: n === 2 ? "You and a bot" : `You and ${n - 1} bots` }))}
            />
            {variant === "train" ? (
              <MenuChoice<number>
                label="Rounds"
                value={rounds}
                onChange={setRounds}
                options={[
                  { value: 13, label: "13", hint: "12-12 down to 0-0" },
                  { value: 7, label: "7", hint: "12-12 down to 6-6" },
                  { value: 3, label: "3", hint: "A quick game" },
                ]}
              />
            ) : (
              <MenuChoice<number> label="Game to" value={target} onChange={setTarget} options={[100, 150, 250].map((n) => ({ value: n, label: `${n}` }))} />
            )}
            <MenuChoice<Level> label="AI difficulty" value={level} onChange={setLevel} options={([1, 2, 3] as const).map((l) => ({ value: l, label: LEVELS[l] }))} />
          </>
        )}
      </GameMenu>
      {rules && (
        <Panel
          label={`How ${variant === "train" ? "Mexican Train" : "All Fives"} plays`}
          glyph={GLYPH}
          title="How it plays"
          onDismiss={() => setRules(false)}
          actions={<PanelButton onClick={() => setRules(false)}>Got it</PanelButton>}
        >
          <RuleList items={RULES[variant]} />
        </Panel>
      )}
    </>
  );
}
