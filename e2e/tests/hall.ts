import type { Page } from "@playwright/test";

/** Which room of the Game Hall each table is in (tiles is the default). */
const ROOM: Record<string, "Tiles" | "Boards" | "Cards"> = {
  Mahjong: "Tiles",
  "Rummy Tiles": "Tiles",
  Dominoes: "Tiles",
  "Tien Gow": "Tiles",
  Chess: "Boards",
  Go: "Boards",
  Xiangqi: "Boards",
  Shogi: "Boards",
  Backgammon: "Boards",
  Othello: "Boards",
  Checkers: "Boards",
  "Chinese Checkers": "Boards",
  Yacht: "Boards",
  "Big 2": "Cards",
  Spades: "Cards",
  Poker: "Cards",
  Blackjack: "Cards",
  Skat: "Cards",
  "Dou Dizhu": "Cards",
  Euchre: "Cards",
  Bridge: "Cards",
  Doppelkopf: "Cards",
  "Gin Rummy": "Cards",
  Baccarat: "Cards",
};

/** Opens a table from the Game Hall: its room's tab first, then the table. */
export async function openTable(page: Page, name: string): Promise<void> {
  const room = ROOM[name];
  if (room) await page.getByRole("tab", { name: new RegExp(`^${room}`) }).click();
  await page.getByRole("button", { name: `Open ${name}` }).click();
}
