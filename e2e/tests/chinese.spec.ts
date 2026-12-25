import { expect, test } from "@playwright/test";
import { openTable } from "./hall";

// 2.18: Chinese Checkers against a bot, its board styles; chess piece sets; the tight "More".

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("chinese checkers: a step, the bot's reply, undo and the board styles", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Chinese Checkers");
  await page.getByRole("radio", { name: "2 players" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  const board = page.getByRole("group", { name: "The star board" });
  await expect(board.getByRole("button", { name: /^Ruby marble/ })).toHaveCount(10);
  await expect(board.getByRole("button", { name: /^Sapphire marble/ })).toHaveCount(10);
  // A front marble steps out of the home triangle.
  await board
    .getByRole("button", { name: /^Ruby marble, row 14,/ })
    .first()
    .click();
  const row13 = board.getByRole("button", { name: /^Empty hole, row 13,/ });
  for (let i = 0; i < (await row13.count()); i++) {
    await row13.nth(i).click({ force: true });
    if ((await board.getByRole("button", { name: /^Ruby marble, row 13,/ }).count()) > 0) break;
  }
  await expect(board.getByRole("button", { name: /^Ruby marble, row 13,/ })).toHaveCount(1);
  // Sapphire answers by leaving the top triangle.
  await expect(board.getByRole("button", { name: /^Sapphire marble, row ([5-9]|1\d),/ })).toHaveCount(1, { timeout: 10_000 });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(board.getByRole("button", { name: /^Ruby marble, row 13,/ })).toHaveCount(0);

  const more = page.getByRole("button", { name: "More", exact: true });
  if (await more.isVisible()) await more.click();
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await page.getByRole("radio", { name: /Old tin/ }).click();
  await expect(page.getByRole("radio", { name: /Old tin/ })).toHaveAttribute("aria-checked", "true");
});

test("chess: the piece sets", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Chess");
  await page.getByRole("button", { name: "Start" }).click();
  const more = page.getByRole("button", { name: "More", exact: true });
  if (await more.isVisible()) await more.click();
  await page.getByRole("button", { name: "Board", exact: true }).click();
  const pieces = page.getByRole("radiogroup", { name: "Pieces" });
  await expect(pieces.getByRole("radio")).toHaveCount(4);
  await pieces.getByRole("radio", { name: /Modern/ }).click();
  await expect(pieces.getByRole("radio", { name: /Modern/ })).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await openTable(page, "Chess");
  await page.getByRole("button", { name: "Start" }).click();
  if (await more.isVisible()) await more.click();
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await expect(page.getByRole("radiogroup", { name: "Pieces" }).getByRole("radio", { name: /Modern/ })).toHaveAttribute("aria-checked", "true");
});

test.describe("a square-ish screen", () => {
  test.use({ viewport: { width: 600, height: 700 } });
  test("the Go board takes the room and the links sit behind More", async ({ page }) => {
    await page.goto("/");
    await openTable(page, "Go");
    await page.getByRole("button", { name: "Start Game" }).click();
    const box = (await page.locator("main svg").first().boundingBox())!;
    expect(box.width).toBeGreaterThan(470);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "New game" })).toBeVisible();
    await page.getByRole("button", { name: "Back to the game" }).click();
    await expect(page.getByRole("dialog", { name: "More" })).toHaveCount(0);
  });
});
