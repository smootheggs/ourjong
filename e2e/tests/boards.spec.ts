import { expect, test } from "@playwright/test";
import { openTable } from "./hall";
import type { Page } from "@playwright/test";

// Othello, checkers and Yacht (2.7): a move and the bot's reply, undo, Pass & Play, and a turn of dice.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const square = (page: Page, board: string, name: string) => page.getByRole("group", { name: board }).getByRole("button", { name: new RegExp(`^${name}(,|$)`) });

test("othello: a move flips a disc, the bot replies, undo takes both back", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Othello");
  await page.getByRole("radio", { name: "Novice" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(square(page, "Othello board", "d3")).toHaveAccessibleName(/can play here/);
  await square(page, "Othello board", "d3").click();
  await expect(square(page, "Othello board", "d4")).toHaveAccessibleName(/black/);
  const moves = page.getByRole("region", { name: "Moves" });
  await expect(moves).toContainText(/d3 \S\d/, { timeout: 10_000 });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(square(page, "Othello board", "d3")).toHaveAccessibleName(/can play here/);
});

test("checkers: Pass & Play, a jump is forced", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Checkers");
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  const move = async (from: number, to: number) => {
    await square(page, "Checkers board", `${from}`).click();
    await square(page, "Checkers board", `${to}`).click();
  };
  await move(11, 15);
  await move(22, 18);
  // Black must take: the man on 9 has nowhere to go, the man on 15 jumps to 22.
  await square(page, "Checkers board", "9").click();
  await expect(page.getByRole("group", { name: "Checkers board" }).getByRole("button", { name: /can move here/ })).toHaveCount(0);
  await square(page, "Checkers board", "15").click();
  await expect(square(page, "Checkers board", "22")).toHaveAccessibleName(/can move here/);
  await square(page, "Checkers board", "22").click();
  await expect(page.getByRole("region", { name: "Moves" })).toContainText("15x22");
  await expect(square(page, "Checkers board", "18")).toHaveAccessibleName("18");
});

test("yacht: roll, keep a die, and score in a box", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Yacht");
  await page.getByRole("radio", { name: "Solo" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await page.getByRole("button", { name: /^Die 1:/ }).click();
  await expect(page.getByRole("button", { name: /^Die 1: \d, kept/ })).toBeVisible();
  await page.getByRole("button", { name: /^Roll again/ }).click();
  await page.getByRole("button", { name: /^Score \d+ in Choice$/ }).click();
  await expect(page.getByRole("button", { name: "Roll", exact: true })).toBeEnabled();
  await expect(page.getByRole("table", { name: "Score sheet" })).toContainText(/Choice\s*\d+/);
});
