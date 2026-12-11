import { expect, test } from "@playwright/test";
import { openTable } from "./hall";
import type { Page } from "@playwright/test";

// Go 2.0: a stone against the bot, Pass & Play captures, and counting after two passes.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const point = (page: Page, name: string) => page.getByRole("group", { name: /Go board/ }).getByRole("button", { name: new RegExp(`^${name},`) });

async function openGo(page: Page) {
  await page.goto("/");
  await openTable(page, "Go");
  await expect(page.getByRole("heading", { name: "Go", exact: true })).toBeVisible();
}

test("a stone against the bot, and the bot answers", async ({ page }) => {
  await openGo(page);
  await page.getByRole("radio", { name: "Novice" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await point(page, "E5").click();
  await expect(point(page, "E5")).toHaveAccessibleName("E5, black stone");
  await expect(page.getByRole("heading", { name: "Your move" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("group", { name: /Go board/ }).getByRole("button", { name: /white stone/ })).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(point(page, "E5")).toHaveAccessibleName("E5, empty");
});

test("Pass & Play: a capture, then two passes count the board", async ({ page }) => {
  await openGo(page);
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  // Black surrounds the white stone at B8.
  for (const p of ["A8", "B8", "B9", "J1", "C8", "J2", "B7"]) await point(page, p).click();
  await expect(point(page, "B8")).toHaveAccessibleName("B8, empty");
  await expect(page.getByText("1 captured")).toBeVisible();
  await page.getByRole("button", { name: "Pass", exact: true }).click();
  await page.getByRole("button", { name: "Pass", exact: true }).click();
  const count = page.getByRole("region", { name: "Counting" });
  await expect(count).toContainText("Counting · 終局");
  await expect(count).toContainText(/(Black|White) by \d/);
  await page.getByRole("button", { name: "Agree to the count" }).click();
  await expect(page.getByRole("dialog", { name: "Game over" })).toContainText(/[BW]\+\d/);
});

test("a 19×19 board has 361 points", async ({ page }) => {
  await openGo(page);
  await page.getByRole("radio", { name: "19×19" }).click();
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("group", { name: "Go board, 19 by 19" }).getByRole("button")).toHaveCount(361);
  await point(page, "Q16").click();
  await expect(point(page, "Q16")).toHaveAccessibleName("Q16, black stone");
});
