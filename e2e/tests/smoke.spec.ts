import { expect, test } from "@playwright/test";

// Ourjong's 1.0 promises: the menu opens, a local game deals and plays, Pass & Play hides the
// hands, settings stick between launches, and nothing logs an error along the way.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

async function openMahjong(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Open Mahjong" }).click();
}

test("a local game deals a hand you can see", async ({ page }) => {
  await openMahjong(page);
  await page.getByRole("button", { name: "Start Game" }).click();
  // The dice roll first; then the dealer's hand appears.
  await expect(page.getByLabel("Your hand")).toBeVisible();
  await expect(page.getByLabel("Your hand").getByRole("img").first()).toBeVisible();
});

test("Pass & Play shows the privacy screen before a hand", async ({ page }) => {
  await openMahjong(page);
  await page.getByRole("button", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("button", { name: "Deal" }).click();
  await expect(page.getByRole("dialog", { name: /Pass device to/ })).toBeVisible();
});

test("settings are kept between launches", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const sounds = page.getByRole("switch", { name: "Sounds" });
  await expect(sounds).toHaveAttribute("aria-checked", "true");
  await sounds.click();
  await expect(sounds).toHaveAttribute("aria-checked", "false");
  await page.getByRole("radio", { name: "Expert" }).click();

  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("switch", { name: "Sounds" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("radio", { name: "Expert" })).toHaveAttribute("aria-checked", "true");
});

test("the hall keeps a mahjong game to resume", async ({ page }) => {
  await openMahjong(page);
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(page.getByLabel("Your hand")).toBeVisible();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Mahjong menu" }).click();
  await page.getByRole("button", { name: "Back to the Game Hall" }).click();
  await expect(page.getByRole("region", { name: "Continue" })).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByLabel("Your hand")).toBeVisible();
});
