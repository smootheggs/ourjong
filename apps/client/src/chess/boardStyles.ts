import type { ChessBoardId } from "../settings";

/** One chess board look: the squares, their last-move and coach tints, and the frame. */
export interface ChessBoardStyle {
  readonly id: ChessBoardId;
  readonly label: string;
  readonly light: string;
  readonly dark: string;
  readonly lastLight: string;
  readonly lastDark: string;
  readonly hintLight: string;
  readonly hintDark: string;
  /** Coordinates printed on a light square, and on a dark one. */
  readonly coordOnLight: string;
  readonly coordOnDark: string;
  readonly frame: string;
  /** Move dots and capture rings. */
  readonly mark: string;
}

export const CHESS_BOARDS: readonly ChessBoardStyle[] = [
  {
    id: "jade",
    label: "Jade",
    light: "#efe6cf",
    dark: "#2e7d5b",
    lastLight: "#f0d48a",
    lastDark: "#7a8a3a",
    hintLight: "#a9d4f2",
    hintDark: "#3a7fb0",
    coordOnLight: "#2e7d5b",
    coordOnDark: "#cfe8dc",
    frame: "linear-gradient(145deg, #c9971f, #8a5a10)",
    mark: "rgba(15,40,30,0.38)",
  },
  {
    id: "walnut",
    label: "Walnut",
    light: "#f0d9b5",
    dark: "#b58863",
    lastLight: "#f6e58d",
    lastDark: "#c9a443",
    hintLight: "#b7d7ef",
    hintDark: "#6e98b8",
    coordOnLight: "#8a6240",
    coordOnDark: "#f6e8d2",
    frame: "linear-gradient(145deg, #7a4a24, #3f2410)",
    mark: "rgba(60,35,15,0.38)",
  },
  {
    id: "ocean",
    label: "Ocean",
    light: "#e6edf2",
    dark: "#5b88a8",
    lastLight: "#f4e3a1",
    lastDark: "#a7a35a",
    hintLight: "#b9e2d0",
    hintDark: "#3f9a7a",
    coordOnLight: "#4b7593",
    coordOnDark: "#e8f0f5",
    frame: "linear-gradient(145deg, #3c5a72, #1f3242)",
    mark: "rgba(20,40,60,0.38)",
  },
  {
    id: "graphite",
    label: "Graphite",
    light: "#d9d6cf",
    dark: "#6e6a63",
    lastLight: "#efd98f",
    lastDark: "#a48f4e",
    hintLight: "#acd2ee",
    hintDark: "#4e86ae",
    coordOnLight: "#5e5a53",
    coordOnDark: "#eceae4",
    frame: "linear-gradient(145deg, #4a4742, #23211e)",
    mark: "rgba(20,20,20,0.38)",
  },
];

export const chessBoardStyle = (id: ChessBoardId): ChessBoardStyle => CHESS_BOARDS.find((b) => b.id === id) ?? CHESS_BOARDS[0]!;
