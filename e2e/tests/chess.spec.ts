import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Chess 1.8: a game against the bot by tapping squares, undo, the coach, Pass & Play with a
// clock, and resigning.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const square = (page: Page, name: string) => page.getByRole("group", { name: "Chess board" }).getByRole("button", { name: new RegExp(`^${name}\\b`) });

async function openChess(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Chess/ }).first().click();
  await expect(page.getByRole("heading", { name: "Chess" })).toBeVisible();
}

test("e4 by tapping, the bot replies, and undo takes both back", async ({ page }) => {
  await openChess(page);
  await page.getByRole("radio", { name: "Novice" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await square(page, "e2").click();
  await expect(square(page, "e4")).toHaveAccessibleName(/can move here/);
  await square(page, "e4").click();
  await expect(square(page, "e4")).toHaveAccessibleName("e4, white pawn");
  const moves = page.getByRole("region", { name: "Moves" });
  await expect(moves).toContainText("1. e4");
  // The bot answers as Black.
  await expect(moves).toContainText(/1\. e4 \S+/, { timeout: 10_000 });
  await expect(page.getByText("White · to move")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(square(page, "e2")).toHaveAccessibleName("e2, white pawn");
  await expect(moves).toContainText("White to start");
});

test("the coach lights a move with a reason", async ({ page }) => {
  await openChess(page);
  await page.getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: "Coach" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Coach\. \S/ })).toBeVisible({ timeout: 10_000 });
});

test("Pass & Play with a clock, then a resignation", async ({ page }) => {
  await openChess(page);
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("radio", { name: "5 min" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("timer", { name: /White's clock 5:00/ })).toBeVisible();
  await square(page, "e2").click();
  await square(page, "e4").click();
  await square(page, "e7").click();
  await square(page, "e5").click();
  await expect(page.getByRole("region", { name: "Moves" })).toContainText("1. e4 e5");
  await expect(page.getByText("Open Game", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Resign" }).click();
  await page.getByRole("dialog", { name: "Resign?" }).getByRole("button", { name: "Resign" }).click();
  const end = page.getByRole("dialog", { name: "Game over" });
  await expect(end).toContainText("Black wins");
  await expect(end).toContainText("0-1 · by resignation");
});

test("fool's mate ends the game", async ({ page }) => {
  await openChess(page);
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  for (const [from, to] of [["f2", "f3"], ["e7", "e5"], ["g2", "g4"], ["d8", "h4"]] as const) {
    await square(page, from).click();
    await square(page, to).click();
  }
  const end = page.getByRole("dialog", { name: "Game over" });
  await expect(end).toContainText("Black wins");
  await expect(end).toContainText("by checkmate");
  await end.getByRole("button", { name: "Game Hall" }).click();
  await expect(page.getByRole("button", { name: /Chess/ }).first()).toBeVisible();
});

test("board options change the board at once and are kept", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open Chess" }).click();
  await page.getByRole("button", { name: "Board" }).click();
  const options = page.getByRole("dialog", { name: "Chess board options" });
  await options.getByRole("radio", { name: "Walnut" }).click();
  await options.getByRole("switch", { name: /Coordinates/ }).click();
  await options.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  const a1 = page.getByRole("button", { name: /^a1/ });
  await expect(a1).toHaveCSS("background-color", "rgb(181, 136, 99)");
  await expect(a1).not.toContainText("1");

  await page.reload();
  await page.getByRole("button", { name: "Open Chess" }).click();
  await page.getByRole("button", { name: "Board" }).click();
  await expect(page.getByRole("radio", { name: "Walnut" })).toHaveAttribute("aria-checked", "true");
});
