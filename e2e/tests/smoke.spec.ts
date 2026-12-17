import { expect, test } from "@playwright/test";
import { openTable } from "./hall";

// SlothLynx's (Ourjong's) 1.0 promises: the menu opens, a local game deals and plays, Pass & Play hides the
// hands, settings stick between launches, and nothing logs an error along the way.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

/** On a phone, Settings shows one part at a time (Look, Table, About): open the one wanted. */
async function settingsTab(page: import("@playwright/test").Page, name: "Look" | "Table" | "About") {
  const tab = page.getByRole("tab", { name });
  if (await tab.count()) await tab.click();
}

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
  await settingsTab(page, "Table");
  const sounds = page.getByRole("switch", { name: "Sounds" });
  await expect(sounds).toHaveAttribute("aria-checked", "true");
  await sounds.click();
  await expect(sounds).toHaveAttribute("aria-checked", "false");
  await page.getByRole("radio", { name: "Expert" }).click();

  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await settingsTab(page, "Table");
  await expect(page.getByRole("switch", { name: "Sounds" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("radio", { name: "Expert" })).toHaveAttribute("aria-checked", "true");
});

test("the theme changes the room, is kept, and can follow the phone", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).not.toHaveAttribute("data-theme", /./);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "OLED black" }).click();
  await expect(html).toHaveAttribute("data-theme", "oled");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");

  // Kept, and on before the app's own code runs (no flash of felt).
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "oled");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("radio", { name: "OLED black" })).toHaveAttribute("aria-checked", "true");

  // Match the phone: White by day, OLED black at night.
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("switch", { name: "Match the phone" }).click();
  await expect(html).toHaveAttribute("data-theme", "white");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "oled");

  // Back to the felt.
  await page.getByRole("radio", { name: "Felt" }).click();
  await expect(page.getByRole("switch", { name: "Match the phone" })).toHaveAttribute("aria-checked", "false");
  await expect(html).not.toHaveAttribute("data-theme", /./);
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

test("Taiwanese deals sixteen-tile hands and keeps the choice", async ({ page }) => {
  await openMahjong(page);
  await page.getByRole("radio", { name: /Taiwanese/ }).click();
  await expect(page.getByText("Taiwanese 16-tile Mahjong")).toBeVisible();
  await page.getByRole("button", { name: "Start Game" }).click();
  const hand = page.getByLabel("Your hand");
  await expect(hand.getByRole("img").first()).toBeVisible();
  await expect(page.locator(".ourjong-stage")).toHaveAttribute("data-hand", "16");
  // Sixteen tiles, seventeen while the dealer holds the draw.
  await expect.poll(async () => hand.getByRole("img").count()).toBeGreaterThanOrEqual(16);
  expect(await hand.getByRole("img").count()).toBeLessThanOrEqual(17);
  // No flower stays in a hand: they go to the rack beside the melds.
  await expect(hand.getByRole("img", { name: /flower|season/i })).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "Open Mahjong" }).click();
  await expect(page.getByRole("radio", { name: /Taiwanese/ })).toHaveAttribute("aria-checked", "true");
});

test("Riichi deals a table with 東一局, a dora indicator and 25,000 each", async ({ page }) => {
  await openMahjong(page);
  await page.getByRole("radio", { name: /Riichi/ }).click();
  await expect(page.getByText("Japanese Riichi Mahjong")).toBeVisible();
  await page.getByRole("button", { name: "Start Game" }).click();
  const hand = page.getByLabel("Your hand");
  await expect(hand.getByRole("img").first()).toBeVisible();
  await expect(page.getByText("東一局")).toBeVisible();
  await expect(page.getByLabel("Dora indicators").getByRole("img")).toHaveCount(1);
  await expect(page.getByText("0 honba · 0 sticks")).toBeVisible();
  await expect.poll(async () => hand.getByRole("img").count()).toBeGreaterThanOrEqual(13);
  await expect(page.getByLabel(/score 25,000/).first()).toBeAttached();
});

test("the guide explains Riichi and lists the yaku", async ({ page }) => {
  await openMahjong(page);
  await page.getByRole("button", { name: "Reference Guide" }).click();
  await page.getByRole("button", { name: "Japanese Riichi" }).click();
  await expect(page.getByText("一盃口", { exact: true })).toBeVisible();
  await expect(page.getByText("Riichi 立直").first()).toBeVisible();
});

test("the hall and every game menu fit on the screen without scrolling", async ({ page }) => {
  const fits = async () => {
    const over = await page.evaluate(() => {
      let worst = 0;
      for (const el of document.querySelectorAll("main")) worst = Math.max(worst, el.scrollHeight - el.clientHeight);
      return Math.max(worst, document.scrollingElement!.scrollHeight - innerHeight);
    });
    expect(over).toBeLessThanOrEqual(1);
  };
  await page.goto("/");
  await fits();
  for (const room of ["Tiles", "Boards", "Cards"]) {
    await page.getByRole("tab", { name: new RegExp(`^${room}`) }).click();
    await fits();
  }
  for (const name of [
    "Mahjong",
    "Rummy Tiles",
    "Dominoes",
    "Tien Gow",
    "Chess",
    "Go",
    "Xiangqi",
    "Shogi",
    "Backgammon",
    "Othello",
    "Checkers",
    "Yacht",
    "Big 2",
    "Dou Dizhu",
    "Spades",
    "Euchre",
    "Bridge",
    "Skat",
    "Doppelkopf",
    "Gin Rummy",
    "Poker",
    "Blackjack",
    "Baccarat",
  ]) {
    await page.goto("/");
    await openTable(page, name);
    await fits();
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Open Game Night" }).click();
  await fits();
});
