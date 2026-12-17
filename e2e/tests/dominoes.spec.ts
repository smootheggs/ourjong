import { expect, test } from "@playwright/test";
import { openTable } from "./hall";
import type { Page } from "@playwright/test";

// Dominoes and Tien Gow (2.7): the coach finds a play, a tile goes down, the bots answer.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

/** Waits for your turn (the Coach button wakes up). */
async function myTurn(page: Page) {
  await expect(page.getByRole("button", { name: "Coach" })).toBeEnabled({ timeout: 20_000 });
}

test("mexican train: play the coach's tile on a train, and the bots follow", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Dominoes");
  await page.getByRole("radio", { name: /Mexican Train/ }).click();
  await page.getByRole("radio", { name: "2", exact: true }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(page.getByLabel("Engine 12-12")).toBeVisible();
  const hand = page.getByRole("group", { name: "Your tiles" }).getByRole("button");
  await expect(hand).toHaveCount(15);
  await myTurn(page);
  await page.getByRole("button", { name: "Coach" }).click();
  const target = page.getByRole("button", { name: /Play here$/ });
  if (await target.count()) {
    await target.first().click();
    await expect(hand).toHaveCount(14);
  } else {
    await page.getByRole("button", { name: "Draw" }).click();
    await expect(hand).toHaveCount(16);
  }
  // The bot takes its turn and it comes back to you.
  await myTurn(page);
  await expect(page.getByText(/Ada (played|drew|passed)/)).toBeVisible();
});

test("all fives: lead a tile, then the menu keeps the game to resume", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Dominoes");
  await page.getByRole("radio", { name: /All Fives/ }).click();
  await page.getByRole("radio", { name: "2", exact: true }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  const hand = page.getByRole("group", { name: "Your tiles" }).getByRole("button");
  await expect(hand).toHaveCount(7);
  const ghost = page.getByRole("button", { name: /^(Lead the|Play the) / });
  for (let i = 0; i < 20; i++) {
    await myTurn(page);
    await page.getByRole("button", { name: "Coach" }).click();
    if (await ghost.count()) break;
    await page.getByRole("button", { name: "Draw" }).click();
  }
  await ghost.first().click();
  await expect(page.getByLabel(/^First tile/)).toBeVisible();
  await page.getByRole("button", { name: "All Fives menu" }).click();
  await page.getByRole("button", { name: /Resume/ }).click();
  await expect(page.getByLabel(/^First tile/)).toBeVisible();
});

test("tien gow: the coach's lead, played face up", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Tien Gow");
  await page.getByRole("button", { name: "Start Game" }).click();
  const hand = page.getByRole("group", { name: "Your tiles" }).getByRole("button");
  await expect(hand).toHaveCount(8);
  await myTurn(page);
  await page.getByRole("button", { name: "Coach" }).click();
  const chosen = await page.getByRole("group", { name: "Your tiles" }).getByRole("button", { pressed: true }).count();
  expect(chosen).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(hand).toHaveCount(8 - chosen);
  await expect(page.getByLabel(/^You: /)).toBeVisible();
});
