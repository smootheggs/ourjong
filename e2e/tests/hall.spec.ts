import { expect, test } from "@playwright/test";
import { openTable } from "./hall";

// The Game Hall (2.8): games in progress on the Continue shelf, ended with ✕; every room fits.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("a game in progress can be ended from the hall", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Othello");
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("button", { name: "Othello menu" }).click();
  await page.getByRole("button", { name: /^(Game Hall|Back to the Game Hall)$/ }).click();
  const shelf = page.getByRole("region", { name: "Continue" });
  await expect(shelf.getByRole("button", { name: "Resume Othello" })).toBeVisible();
  await shelf.getByRole("button", { name: "End Othello" }).click();
  // It asks once: Keep leaves it be.
  await shelf.getByRole("button", { name: "Keep" }).click();
  await expect(shelf.getByRole("button", { name: "Resume Othello" })).toBeVisible();
  await shelf.getByRole("button", { name: "End Othello" }).click();
  await shelf.getByRole("button", { name: "End Othello for good" }).click();
  await expect(page.getByRole("region", { name: "Continue" })).toHaveCount(0);
  // The table starts afresh: its menu has nothing to resume.
  await openTable(page, "Othello");
  await expect(page.getByRole("button", { name: /Resume/ })).toHaveCount(0);
});

test("every room fits on a phone on its side, with tiles you can read", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 370 });
  await page.goto("/");
  for (const room of ["Tiles", "Boards", "Cards"]) {
    await page.getByRole("tab", { name: new RegExp(`^${room}`) }).click();
    const over = await page.evaluate(() => document.querySelector("main")!.scrollHeight - document.querySelector("main")!.clientHeight);
    expect(over).toBeLessThanOrEqual(1);
    for (const tile of await page.getByRole("tabpanel").getByRole("button").all()) {
      const box = (await tile.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(36);
      expect(box.y + box.height).toBeLessThanOrEqual(370);
    }
  }
});
