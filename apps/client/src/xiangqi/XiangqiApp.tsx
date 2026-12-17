import { xiangqiDuel } from "@ourjong/duels";
import { agreeDraw, current, fromIccs, move, moveList, newGame, resign, takeBack, timeOut, toFen, toIccs } from "@ourjong/xiangqi";
import type { Game, Move, Position } from "@ourjong/xiangqi";
import { getSettings } from "../settings";
import { BoardOptions } from "../ui/BoardOptions";
import { DuelApp } from "../ui/duel/DuelApp";
import type { DuelRules } from "../ui/duel/DuelApp";
import { botClient } from "../ui/duel/botClient";
import { XiangqiBoard, XiangqiSeatIcon } from "./XiangqiBoard";

const askBot = botClient(
  () => new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
  () => import("./botWorker"),
);

const RULES: DuelRules<Game, Position, Move> = {
  newGame: () => newGame(),
  current,
  turn: (pos) => pos.turn,
  play: move,
  takeBack,
  ending: (g) => (g.ending ? { winner: g.ending.result === "1-0" ? "w" : g.ending.result === "0-1" ? "b" : null, reason: g.ending.reason } : null),
  resign,
  agreeDraw,
  timeOut,
  plies: (g) => g.moves.length,
  lastMove: (g) => g.moves[g.moves.length - 1]?.move ?? null,
  check: (g) => g.moves[g.moves.length - 1]?.check ?? false,
  moveList: (g) => moveList(g, getSettings().xiangqiNotation),
  fen: toFen,
  fromText: fromIccs,
  toText: toIccs,
  record: (g, names) => `[Red "${names.w}"]\n[Black "${names.b}"]\n[Result "${g.ending?.result ?? "*"}"]\n[FEN "${g.start}"]\n\n${moveList(g, "wxf")}\n\n${moveList(g, "chinese")}\n`,
  endReasons: {
    checkmate: "Checkmate",
    stalemate: "No move left (that loses in xiangqi)",
    "perpetual check": "Perpetual check loses",
    resignation: "By resignation",
    time: "On time",
    repetition: "Repetition",
    "no captures": "Sixty moves without a capture",
    "insufficient material": "Neither side can attack",
    agreement: "By agreement",
  },
  undoable: (reason) => reason === "checkmate" || reason === "stalemate" || reason === "perpetual check" || reason === "repetition",
};

/** Xiangqi, Chinese chess: red against black, against the bot or Pass & Play. */
export function XiangqiApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  return (
    <DuelApp<Game, Position, Move>
      active={active}
      onExit={onExit}
      onResumable={onResumable}
      title="Xiangqi"
      glyph="象"
      rules={RULES}
      duel={xiangqiDuel}
      sideNames={{ w: "Red", b: "Black" }}
      first="w"
      askBot={askBot}
      Board={XiangqiBoard}
      aspect={0.905}
      seatIcon={(side) => <XiangqiSeatIcon black={side === "b"} />}
      BoardOptions={({ onClose }) => <BoardOptions game="xiangqi" onClose={onClose} />}
      howItPlays={[
        "Tap a piece to see where it can go, then tap the point. Red moves first.",
        "Pieces stand on the points. The general (帥/將) and advisors stay in the palace; elephants never cross the river.",
        "A horse is blocked by a piece beside it; an elephant by a piece in the middle of its step.",
        "The cannon moves like a chariot but captures by jumping exactly one piece.",
        "Soldiers go straight ahead, and sideways too once over the river.",
        "The two generals may never face each other on an open file.",
        "Checkmate wins, and so does leaving the other side no move at all. Checking forever loses; any other repetition is a draw.",
      ]}
    />
  );
}
