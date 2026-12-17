import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Rummy Tiles 1.5: deal against bots, move tiles by tapping and by dragging, undo, draw,
// and Pass & Play's hand-over screen.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

async function dealAgainstOneBot(page: Page) {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Rummy Tiles/ })
    .first()
    .click();
  await page.getByRole("radio", { name: "2 players" }).click();
  await page.getByRole("button", { name: "Deal" }).click();
  await expect(page.getByRole("region", { name: "Your rack" })).toBeVisible();
}

const rackTiles = (page: Page) => page.getByRole("region", { name: "Your rack" }).locator("[data-tile]");
const tableTiles = (page: Page) => page.getByRole("region", { name: "The table" }).locator("[data-tile]");

test("a rack of 14, a tile tapped onto the table, then undone", async ({ page }) => {
  await dealAgainstOneBot(page);
  await expect(rackTiles(page)).toHaveCount(14);
  await rackTiles(page).first().click();
  await page.getByRole("button", { name: "Make a new set" }).click();
  await expect(tableTiles(page)).toHaveCount(1);
  await expect(rackTiles(page)).toHaveCount(13);
  await expect(page.getByText("Not a set yet: three tiles at least")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Done/ })).toBeDisabled();
  await page.getByRole("button", { name: "Undo turn" }).click();
  await expect(tableTiles(page)).toHaveCount(0);
  await expect(rackTiles(page)).toHaveCount(14);
});

test("a tile dragged to a new set", async ({ page }) => {
  await dealAgainstOneBot(page);
  const tile = rackTiles(page).nth(2);
  const from = (await tile.boundingBox())!;
  const to = (await page.getByRole("button", { name: /drag tiles here/i }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y - 40, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(tableTiles(page)).toHaveCount(1);
});

test("several tiles selected become one set; the sort frames what the rack could play", async ({ page }) => {
  await dealAgainstOneBot(page);
  for (const i of [0, 1, 2]) await rackTiles(page).nth(i).click();
  await expect(page.getByRole("toolbar", { name: "Selected tiles" })).toContainText("3 selected");
  await page.getByRole("button", { name: "Make a new set" }).click();
  await expect(page.getByRole("region", { name: "The table" }).getByRole("group")).toHaveCount(1);
  await expect(tableTiles(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Undo turn" }).click();

  await page.getByRole("button", { name: /7 8 9/ }).click();
  await expect(page.getByRole("button", { name: /7 8 9/ })).toHaveAttribute("aria-pressed", "true");
  await expect(rackTiles(page)).toHaveCount(14);
  // Any framed set can go down in one tap.
  const play = page.getByRole("button", { name: "Play this set on the table" });
  if ((await play.count()) > 0) {
    await play.first().click();
    expect(await tableTiles(page).count()).toBeGreaterThanOrEqual(3);
  }
});

test("a dragged tile dropped on bare felt starts a new set", async ({ page }) => {
  await dealAgainstOneBot(page);
  const tile = rackTiles(page).nth(4);
  const from = (await tile.boundingBox())!;
  const felt = (await page.getByRole("region", { name: "The table" }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y - 30, { steps: 4 });
  await page.mouse.move(felt.x + felt.width * 0.6, felt.y + felt.height * 0.6, { steps: 8 });
  await page.mouse.up();
  await expect(tableTiles(page)).toHaveCount(1);
});

test("quick chat floats an emoji over your rack", async ({ page }) => {
  await dealAgainstOneBot(page);
  await page.getByRole("button", { name: "Quick chat" }).click();
  await page.getByRole("menuitem", { name: "Send 👏" }).click();
  await expect(page.locator(".rt-emoji")).toHaveText("👏");
});

test("drawing passes the turn to the bot and back", async ({ page }) => {
  await dealAgainstOneBot(page);
  await page.getByRole("button", { name: "Draw a tile" }).click();
  await expect(page.getByRole("button", { name: "Draw a tile" })).toBeDisabled();
  // The bot thinks for a moment, then it's our turn again with one more tile (or fewer, never 14).
  await expect(page.getByRole("button", { name: "Draw a tile" })).toBeEnabled({ timeout: 5000 });
  await expect(rackTiles(page)).toHaveCount(15);
  await expect(page.getByText(/Bot · \w+ (drew a tile|played \d+ tiles?)/)).toBeVisible();
});

test("Pass & Play hides the rack until its owner taps", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Rummy Tiles/ })
    .first()
    .click();
  await page.getByRole("radio", { name: "2 players" }).click();
  await page.getByLabel("Seat 1 name").fill("Ava");
  await page.getByRole("radiogroup", { name: "Seat 2" }).getByRole("radio", { name: "Person" }).click();
  await page.getByLabel("Seat 2 name").fill("Mum");
  await page.getByRole("button", { name: "Deal" }).click();
  await expect(page.getByRole("dialog", { name: "Pass the tablet to Ava" })).toBeVisible();
  await page.getByRole("button", { name: "I'm Ava: show my tiles" }).click();
  await expect(rackTiles(page)).toHaveCount(14);
  await page.getByRole("button", { name: "Draw a tile" }).click();
  await expect(page.getByRole("dialog", { name: "Pass the tablet to Mum" })).toBeVisible();
  await expect(rackTiles(page)).toHaveCount(0);
});

test("the hall offers to resume a round", async ({ page }) => {
  await dealAgainstOneBot(page);
  await page.getByRole("button", { name: "Rummy menu" }).click();
  await page.getByRole("button", { name: "Back to the Game Hall" }).click();
  await page.getByRole("button", { name: "Resume Rummy Tiles" }).click();
  await expect(page.getByRole("region", { name: "Your rack" })).toBeVisible();
});

test("Tidy: tells you when there's nothing to tidy, and brings loose tiles together", async ({ page }) => {
  await dealAgainstOneBot(page);
  // Nothing on the table yet: the button waits for a set that isn't complete.
  await expect(page.getByRole("button", { name: /^Tidy the table/ })).toBeDisabled();
  await rackTiles(page).first().click();
  await page.getByRole("button", { name: "Make a new set" }).click();
  await rackTiles(page).first().click();
  await page.getByRole("button", { name: "Make a new set" }).click();
  await expect(tableTiles(page)).toHaveCount(2);
  await page.getByRole("button", { name: /^Tidy the table/ }).click();
  // Two tiles can't make a set: it says so and leaves them where they are.
  await expect(page.getByRole("status").filter({ hasText: /can't make sets yet|Tidied/ })).toBeVisible();
  await expect(tableTiles(page)).toHaveCount(2);
});

test("a phone on its side: the buttons stand down the right, the table keeps its height", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 370 });
  await dealAgainstOneBot(page);
  const table = (await page.getByRole("region", { name: "The table" }).boundingBox())!;
  const done = (await page.getByRole("button", { name: /^Done/ }).boundingBox())!;
  expect(done.x).toBeGreaterThan(table.x + table.width);
  expect(table.height).toBeGreaterThan(150);
  // The rack is one row that scrolls sideways.
  const rack = (await page.getByRole("region", { name: "Your rack" }).boundingBox())!;
  expect(rack.height).toBeLessThan(110);
});
