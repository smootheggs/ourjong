import { othelloDuel } from "@ourjong/duels";
import { othello as ot } from "@ourjong/boardgames";
import { BoardOptions } from "../ui/BoardOptions";
import { DuelApp } from "../ui/duel/DuelApp";
import type { DuelRules, DuelSide } from "../ui/duel/DuelApp";
import { botClient } from "../ui/duel/botClient";
import { OthelloBoard, OthelloDisc } from "./OthelloBoard";

const askBot = botClient(
  () => new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
  () => import("./botWorker"),
);

const end = (g: ot.OthelloGame, winner: DuelSide | null, reason: string): ot.OthelloGame => (g.ending ? g : { ...g, ending: { winner, reason } });
const other = (s: DuelSide): DuelSide => (s === "b" ? "w" : "b");

const RULES: DuelRules<ot.OthelloGame, ot.OthelloPosition, number> = {
  newGame: ot.newGame,
  current: ot.current,
  turn: (pos) => pos.turn,
  play: ot.move,
  takeBack: ot.takeBack,
  ending: (g) => g.ending,
  resign: (g, side) => end(g, other(side), "resignation"),
  agreeDraw: (g) => end(g, null, "agreement"),
  timeOut: (g, side) => end(g, other(side), "time"),
  plies: (g) => g.moves.filter((m) => m >= 0).length,
  lastMove: (g) => [...g.moves].reverse().find((m) => m >= 0) ?? null,
  check: () => false,
  moveList: (g) => {
    const c = ot.count(ot.current(g));
    return `${g.moves.map(ot.squareName).join(" ")}${g.moves.length ? " · " : ""}● ${c.b} ○ ${c.w}`;
  },
  fen: ot.toText,
  fromText: (_pos, text) => (text === "pass" ? -1 : ot.squareOf(text)),
  toText: ot.squareName,
  record: (g, names) => `Black: ${names.b}\nWhite: ${names.w}\n\n${g.moves.map(ot.squareName).join(" ")}\n`,
  endReasons: { resignation: "By resignation", agreement: "By agreement", time: "On time" },
  undoable: () => true,
};

/** Othello (Reversi): black against white, against the bot or Pass & Play. */
export function OthelloApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  return (
    <DuelApp<ot.OthelloGame, ot.OthelloPosition, number>
      active={active}
      onExit={onExit}
      onResumable={onResumable}
      title="Othello"
      glyph="◐"
      rules={RULES}
      duel={othelloDuel}
      sideNames={{ b: "Black", w: "White" }}
      first="b"
      askBot={askBot}
      Board={OthelloBoard}
      aspect={1}
      seatIcon={(side) => (
        <svg viewBox="-5 -5 10 10" width="100%" height="100%" aria-hidden="true">
          <OthelloDisc black={side === "b"} r={4.4} />
        </svg>
      )}
      BoardOptions={({ onClose }) => <BoardOptions game="othello" onClose={onClose} />}
      howItPlays={[
        "Black moves first. Place a disc so that it traps a straight line of the other colour (across, up or diagonally) between it and one of yours.",
        "Every disc you trap turns over to your colour. A move must trap at least one.",
        "With no move you pass, automatically. When neither side can move, the game ends.",
        "Most discs wins. Corners can never be turned back, so they are worth a lot.",
      ]}
    />
  );
}
