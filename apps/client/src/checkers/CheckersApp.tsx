import { checkersDuel } from "@ourjong/duels";
import { checkers as ck } from "@ourjong/boardgames";
import { BoardOptions } from "../ui/BoardOptions";
import { DuelApp } from "../ui/duel/DuelApp";
import type { DuelRules, DuelSide } from "../ui/duel/DuelApp";
import { botClient } from "../ui/duel/botClient";
import { CheckersBoard, CheckersPiece } from "./CheckersBoard";

const askBot = botClient(
  () => new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
  () => import("./botWorker"),
);

const end = (g: ck.CheckersGame, winner: DuelSide | null, reason: string): ck.CheckersGame => (g.ending ? g : { ...g, ending: { winner, reason } });
const other = (s: DuelSide): DuelSide => (s === "b" ? "w" : "b");

function moveList(g: ck.CheckersGame): string {
  const out: string[] = [];
  g.moves.forEach((m, i) => out.push(i % 2 === 0 ? `${i / 2 + 1}. ${ck.moveText(m)}` : ck.moveText(m)));
  return out.join(" ");
}

const RULES: DuelRules<ck.CheckersGame, ck.CheckersPosition, ck.CheckersMove> = {
  newGame: ck.newGame,
  current: ck.current,
  turn: (pos) => pos.turn,
  play: ck.move,
  takeBack: ck.takeBack,
  ending: (g) => g.ending,
  resign: (g, side) => end(g, other(side), "resignation"),
  agreeDraw: (g) => end(g, null, "agreement"),
  timeOut: (g, side) => end(g, other(side), "time"),
  plies: (g) => g.moves.length,
  lastMove: (g) => g.moves[g.moves.length - 1] ?? null,
  check: () => false,
  moveList,
  fen: ck.toText,
  fromText: (pos, text) => ck.legalMoves(pos).find((m) => ck.moveText(m) === text) ?? null,
  toText: ck.moveText,
  record: (g, names) => `Black: ${names.b}\nRed: ${names.w}\n\n${moveList(g)}\n`,
  endReasons: { "no moves": "No moves left", "fifty moves": "Fifty moves without progress", repetition: "Repetition", resignation: "By resignation", agreement: "By agreement", time: "On time" },
  undoable: (reason) => reason === "no moves" || reason === "repetition",
};

/** Checkers (American rules): black against red, against the bot or Pass & Play. */
export function CheckersApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  return (
    <DuelApp<ck.CheckersGame, ck.CheckersPosition, ck.CheckersMove>
      active={active}
      onExit={onExit}
      onResumable={onResumable}
      title="Checkers"
      glyph="◉"
      rules={RULES}
      duel={checkersDuel}
      sideNames={{ b: "Black", w: "Red" }}
      first="b"
      askBot={askBot}
      Board={CheckersBoard}
      aspect={1}
      seatIcon={(side) => (
        <svg viewBox="-5 -5 10 10" width="100%" height="100%" aria-hidden="true">
          <CheckersPiece black={side === "b"} king={false} r={4.2} />
        </svg>
      )}
      BoardOptions={({ onClose }) => <BoardOptions game="checkers" onClose={onClose} />}
      howItPlays={[
        "Black moves first. Men move one square diagonally forward onto the dark squares.",
        "Jump an enemy piece diagonally to capture it. If you can jump, you must, and keep jumping while the same piece can.",
        "Tap a piece, then where it lands; for a multiple jump, tap each landing (or just the last).",
        "A man that reaches the far row is crowned king and may move and jump backwards too.",
        "You win when your opponent can't move. Fifty moves each with no capture and no man moved, or a position repeated three times, is a draw.",
      ]}
    />
  );
}
