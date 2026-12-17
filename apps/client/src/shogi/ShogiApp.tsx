import { shogiDuel } from "@ourjong/duels";
import { agreeDraw, current, fromUsi, kifu, move, moveList, newGame, resign, takeBack, timeOut, toSfen, toUsi } from "@ourjong/shogi";
import type { Game, Move, Position } from "@ourjong/shogi";
import { BoardOptions } from "../ui/BoardOptions";
import { DuelApp } from "../ui/duel/DuelApp";
import type { DuelRules } from "../ui/duel/DuelApp";
import { botClient } from "../ui/duel/botClient";
import { ShogiBoard, ShogiSeatIcon } from "./ShogiBoard";

const askBot = botClient(
  () => new Worker(new URL("./botWorker.ts", import.meta.url), { type: "module" }),
  () => import("./botWorker"),
);

/** Shogi's sides as the shared table names them: "b" is sente (first), "w" gote. */
const RULES: DuelRules<Game, Position, Move> = {
  newGame: () => newGame(),
  current,
  turn: (pos) => pos.turn,
  play: move,
  takeBack,
  ending: (g) => g.ending,
  resign,
  agreeDraw,
  timeOut,
  plies: (g) => g.moves.length,
  lastMove: (g) => g.moves[g.moves.length - 1]?.move ?? null,
  check: (g) => g.moves[g.moves.length - 1]?.check ?? false,
  moveList,
  fen: toSfen,
  fromText: fromUsi,
  toText: toUsi,
  record: (g, names) => `先手：${names.b}\n後手：${names.w}\n開始局面：${g.start}\n\n${kifu(g)}\n\n${moveList(g)}\n`,
  endReasons: {
    checkmate: "Checkmate",
    "perpetual check": "Perpetual check loses",
    resignation: "By resignation",
    time: "On time",
    repetition: "Sennichite: the same position four times",
    agreement: "By agreement",
  },
  undoable: (reason) => reason === "checkmate" || reason === "perpetual check" || reason === "repetition",
};

/** Shogi, Japanese chess: sente against gote, against the bot or Pass & Play. */
export function ShogiApp({ active, onExit, onResumable }: { active: boolean; onExit: () => void; onResumable?: (resumable: boolean) => void }) {
  return (
    <DuelApp<Game, Position, Move>
      active={active}
      onExit={onExit}
      onResumable={onResumable}
      title="Shogi"
      glyph="将"
      rules={RULES}
      duel={shogiDuel}
      sideNames={{ b: "Sente", w: "Gote" }}
      first="b"
      askBot={askBot}
      Board={ShogiBoard}
      aspect={{ portrait: 0.71, landscape: 1.2 }}
      seatIcon={(side) => <ShogiSeatIcon gote={side === "w"} />}
      BoardOptions={({ onClose }) => <BoardOptions game="shogi" onClose={onClose} />}
      howItPlays={[
        "Tap a piece, then a square. Sente (at the bottom) moves first; pieces point the way they move.",
        "What you capture joins your hand. Tap a piece in your hand, then an empty square, to drop it back in as your own.",
        "In the far three ranks most pieces may promote (the board asks); a pawn, lance or knight that could never move again must.",
        "No two of your unpromoted pawns on one file, and you may not checkmate by dropping a pawn.",
        "Promoted pawns, lances, knights and silvers move like golds; a promoted bishop or rook adds one step in the other directions.",
        "Checkmate wins. The same position four times is a draw, unless one side checked every move: then that side loses.",
      ]}
    />
  );
}
