/**
 * The tables in the Game Hall, in the order the menu shows them. A game that hasn't shipped yet
 * is listed with when it arrives, so the hall reads like the roadmap.
 */
export type AreaId =
  | "mahjong"
  | "rummy"
  | "dominoes"
  | "tiengow"
  | "chess"
  | "go"
  | "xiangqi"
  | "shogi"
  | "backgammon"
  | "othello"
  | "checkers"
  | "chinese"
  | "yacht"
  | "blackjack"
  | "big2"
  | "spades"
  | "poker"
  | "skat"
  | "gin"
  | "euchre"
  | "bridge"
  | "doudizhu"
  | "baccarat"
  | "doppelkopf";

/** The hall's three rooms: tile games, board games and card games. */
export type HallFamily = "tiles" | "boards" | "cards";
export const FAMILIES: readonly { id: HallFamily; label: string }[] = [
  { id: "tiles", label: "Tiles" },
  { id: "boards", label: "Boards" },
  { id: "cards", label: "Cards" },
];

export interface HallGame {
  readonly id: AreaId;
  readonly family: HallFamily;
  /** The coin's glyph. */
  readonly glyph: string;
  readonly name: string;
  /** The game's own name, in serif under the English one. */
  readonly native: string;
  readonly blurb: string;
  readonly chips: readonly string[];
  /** Playable in this build. */
  readonly available: boolean;
  /** Shown instead of the status line while it isn't available. */
  readonly arrives?: string;
}

export const HALL_GAMES: readonly HallGame[] = [
  {
    id: "mahjong",
    family: "tiles",
    glyph: "麻",
    name: "Mahjong",
    native: "麻將",
    blurb: "Hong Kong Old Style, Taiwanese 16-tile or Japanese Riichi, with bots at three strengths, a coach and Pass & Play.",
    chips: ["香港", "台灣", "立直"],
    available: true,
  },
  {
    id: "rummy",
    family: "tiles",
    glyph: "7",
    name: "Rummy Tiles",
    native: "Runs & sets",
    blurb: "Runs and groups, a first meld of 30, and a table you rearrange as you go.",
    chips: ["Pass & Play", "Bots"],
    available: true,
  },
  {
    id: "dominoes",
    family: "tiles",
    glyph: "⁙",
    name: "Dominoes",
    native: "Mexican Train · All Fives",
    blurb: "Double-twelve trains from the hub, or double-six with the fives scored as you go. One to three bots.",
    chips: ["Mexican Train", "All Fives"],
    available: true,
  },
  {
    id: "tiengow",
    family: "tiles",
    glyph: "天",
    name: "Tien Gow",
    native: "天九 · Chinese dominoes",
    blurb: "The trick game of thirty-two Chinese dominoes: Heaven, Earth, Man and the Supreme pair. Three bots and a coach.",
    chips: ["4 players", "Bots"],
    available: true,
  },
  {
    id: "chess",
    family: "boards",
    glyph: "♞",
    name: "Chess",
    native: "國際象棋",
    blurb: "Every rule, clocks if you want them, three bot strengths and a coach. Pass & Play too.",
    chips: ["Novice", "Intermediate", "Expert"],
    available: true,
  },
  {
    id: "go",
    family: "boards",
    glyph: "碁",
    name: "Go",
    native: "圍棋 · 囲碁",
    blurb: "9, 13 or 19 lines, a bot at three strengths and a coach. Capture, surround, and count the board at the end.",
    chips: ["9×9", "13×13", "19×19"],
    available: true,
  },
  {
    id: "xiangqi",
    family: "boards",
    glyph: "象",
    name: "Xiangqi",
    native: "象棋",
    blurb: "Chinese chess: chariots, cannons and the river between. Three bot strengths, a coach and Pass & Play.",
    chips: ["紅 vs 黑", "Bots", "Pass & Play"],
    available: true,
  },
  {
    id: "shogi",
    family: "boards",
    glyph: "将",
    name: "Shogi",
    native: "将棋",
    blurb: "Japanese chess: captured pieces change sides and drop back in. Three bot strengths, a coach and Pass & Play.",
    chips: ["Drops", "Bots", "Pass & Play"],
    available: true,
  },
  {
    id: "backgammon",
    family: "boards",
    glyph: "⚄",
    name: "Backgammon",
    native: "Race & cube",
    blurb: "The race round the board: hits, the bar, bearing off, and the doubling cube in matches to 3, 5 or 7.",
    chips: ["Cube", "Bots", "Pass & Play"],
    available: true,
  },
  {
    id: "othello",
    family: "boards",
    glyph: "◐",
    name: "Othello",
    native: "Reversi",
    blurb: "Outflank and turn: sixty-four squares, corners worth gold. Three bot strengths and a coach.",
    chips: ["Bots", "Pass & Play"],
    available: true,
  },
  {
    id: "checkers",
    family: "boards",
    glyph: "◉",
    name: "Checkers",
    native: "Draughts",
    blurb: "American checkers: forced jumps, multiple jumps and kings. Three bot strengths and a coach.",
    chips: ["Bots", "Pass & Play"],
    available: true,
  },
  {
    id: "chinese",
    family: "boards",
    glyph: "跳",
    name: "Chinese Checkers",
    native: "跳棋",
    blurb: "Hop marbles across the star to the point opposite: two to six players, four boards, long hops if you like.",
    chips: ["2–6 players", "Bots"],
    available: true,
  },
  {
    id: "yacht",
    family: "boards",
    glyph: "⚅",
    name: "Yacht",
    native: "Five dice",
    blurb: "The dice game Yahtzee grew from: three rolls a turn, twelve boxes to fill, solo or against bots.",
    chips: ["Dice", "1–4 players"],
    available: true,
  },
  {
    id: "big2",
    family: "cards",
    glyph: "鋤",
    name: "Big 2",
    native: "鋤大D",
    blurb: "Hong Kong's climbing game: beat the last play or pass, twos are high, first out wins.",
    chips: ["4 players", "Bots"],
    available: true,
  },
  {
    id: "doudizhu",
    family: "cards",
    glyph: "地",
    name: "Dou Dizhu",
    native: "斗地主",
    blurb: "Fight the landlord: bid to play alone against two, bombs and rockets double the stake.",
    chips: ["3 players", "Bots"],
    available: true,
  },
  {
    id: "spades",
    family: "cards",
    glyph: "♠",
    name: "Spades",
    native: "Bid & tricks",
    blurb: "Partners bid their tricks, spades always trump, and bags come back to bite.",
    chips: ["Partners", "Bots"],
    available: true,
  },
  {
    id: "euchre",
    family: "cards",
    glyph: "♣J",
    name: "Euchre",
    native: "Bowers high",
    blurb: "Order up or name trump, the jacks on top, and go alone for four. First side to ten.",
    chips: ["Partners", "Bots"],
    available: true,
  },
  {
    id: "bridge",
    family: "cards",
    glyph: "♠♥",
    name: "Bridge",
    native: "Contract bridge",
    blurb: "Bid with the box, declare or defend, and play both hands when your side wins the contract. Chicago scoring.",
    chips: ["Partners", "Chicago"],
    available: true,
  },
  {
    id: "skat",
    family: "cards",
    glyph: "♦",
    name: "Skat",
    native: "Reizen & Stiche",
    blurb: "Germany's great three-hander — bid, take the skat, declare and make 61 — and Offiziersskat for two.",
    chips: ["3 players", "2 players"],
    available: true,
  },
  {
    id: "doppelkopf",
    family: "cards",
    glyph: "♣Q",
    name: "Doppelkopf",
    native: "Re gegen Kontra",
    blurb: "Every card twice, the ♣ queens find their partners in secret, and 121 wins. Foxes and Charlie count.",
    chips: ["4 players", "Bots"],
    available: true,
  },
  {
    id: "gin",
    family: "cards",
    glyph: "G",
    name: "Gin Rummy",
    native: "Knock & gin",
    blurb: "Draw, discard and meld against one bot; knock at ten, go gin for the bonus, watch for the undercut.",
    chips: ["2 players", "Bots"],
    available: true,
  },
  {
    id: "poker",
    family: "cards",
    glyph: "♣",
    name: "Poker",
    native: "Texas hold'em",
    blurb: "No-limit hold'em as a sit-and-go against up to five bots, blinds rising until one stack is left.",
    chips: ["No limit", "Bots"],
    available: true,
  },
  {
    id: "blackjack",
    family: "cards",
    glyph: "21",
    name: "Blackjack",
    native: "Twenty-one",
    blurb: "You against the dealer from a six-deck shoe, with a coach that knows basic strategy.",
    chips: ["Shoe", "Coach"],
    available: true,
  },
  {
    id: "baccarat",
    family: "cards",
    glyph: "百",
    name: "Baccarat",
    native: "Punto banco",
    blurb: "Player, Banker or Tie from an eight-deck shoe, the third-card rules dealt for you, and the road on the wall.",
    chips: ["Shoe", "Chips"],
    available: true,
  },
];

/** Game Night's own entry: available from 1.2. */
export const GAME_NIGHT = {
  glyph: "夜",
  name: "Game Night",
  blurb: "Dice, score pads, a mahjong scorer, Crossword Tiles and a Property Tycoon bank; Imposter and Who Am I?",
  available: true,
  arrives: "",
} as const;
