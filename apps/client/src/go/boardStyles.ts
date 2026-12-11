import type { GoBoardId } from "../settings";

/** One Go board look: the wood (or slate, or paper), its lines and its rim. */
export interface GoBoardStyle {
  readonly id: GoBoardId;
  readonly label: string;
  readonly surface: string;
  readonly line: string;
  /** The board's edge, under it. */
  readonly rim: string;
}

export const GO_BOARDS: readonly GoBoardStyle[] = [
  { id: "kaya", label: "Kaya", surface: "linear-gradient(150deg, #e8c47e 0%, #d9ab5c 55%, #c8954a 100%)", line: "#3b2a12", rim: "#8a5a22" },
  { id: "walnut", label: "Walnut", surface: "linear-gradient(150deg, #b98552 0%, #9c6a3c 55%, #7f532c 100%)", line: "#231508", rim: "#4a2e14" },
  { id: "slate", label: "Slate", surface: "linear-gradient(150deg, #c6d0d6 0%, #b1bdc4 55%, #9aa7af 100%)", line: "#26303a", rim: "#5f6c75" },
  { id: "paper", label: "Paper", surface: "linear-gradient(150deg, #f6eed8 0%, #efe4c6 100%)", line: "#4a3d28", rim: "#bfae86" },
];

export const goBoardStyle = (id: GoBoardId): GoBoardStyle => GO_BOARDS.find((b) => b.id === id) ?? GO_BOARDS[0]!;

/** Column letters on a Go board: A to T without I, as on every Go board. */
export const GO_LETTERS = "ABCDEFGHJKLMNOPQRST";
