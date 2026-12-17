import { expect, test } from "@playwright/test";
import { openTable } from "./hall";
import type { Page } from "@playwright/test";

// The 2.7 card tables: gin rummy, euchre, bridge, dou dizhu, baccarat, doppelkopf and offiziersskat.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

async function start(page: Page, name: string, setup?: () => Promise<void>) {
  await page.goto("/");
  await openTable(page, name);
  await setup?.();
  await page.getByRole("button", { name: /^(Start Game|Sit down)$/ }).click();
}

const hand = (page: Page) => page.getByRole("group", { name: /^Your hand/ }).getByRole("button");
const coach = (page: Page) => page.getByRole("button", { name: "Coach" });

test("gin rummy: draw from the stock and throw a card", async ({ page }) => {
  await start(page, "Gin Rummy");
  await expect(hand(page)).toHaveCount(10);
  const stock = page.getByRole("button", { name: /^Stock, \d+ cards: draw/ });
  await expect(stock).toBeVisible({ timeout: 15_000 });
  await stock.click();
  await expect(hand(page)).toHaveCount(11);
  await coach(page).click();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(hand(page)).toHaveCount(10);
  await expect(page.getByText(/Ada (is drawing|is thinking)|Your turn/)).toBeVisible();
});

test("euchre: the bidding comes round, and a card reaches the trick", async ({ page }) => {
  await start(page, "Euchre");
  await expect(page.getByLabel(/^Upcard: /)).toBeVisible();
  // Follow the coach until a card is played (or the hand moves on).
  for (let i = 0; i < 30; i++) {
    await expect(coach(page)).toBeEnabled({ timeout: 20_000 });
    await coach(page).click();
    const note = (await page.getByRole("status").last().textContent()) ?? "";
    if (/would pass/.test(note)) {
      await page.getByRole("button", { name: "Pass", exact: true }).first().click();
      continue;
    }
    if (/order it up/.test(note)) {
      await page.getByRole("button", { name: /^Order up/ }).click();
      continue;
    }
    const named = /name (\w+)/.exec(note);
    if (named) {
      await page.getByRole("button", { name: `Name ${named[1]}` }).click();
      continue;
    }
    const before = await hand(page).count();
    await page.getByRole("button", { name: /^(Play|Discard)$/ }).click();
    await expect(hand(page)).toHaveCount(before - 1);
    if (/play the/.test(note)) break;
  }
  await expect(page.getByRole("group", { name: "The trick" })).toBeVisible();
});

test("bridge: the auction table and a call from the bidding box", async ({ page }) => {
  await start(page, "Bridge");
  const auction = page.getByRole("table", { name: "The auction" });
  await expect(auction).toBeVisible();
  await expect(hand(page)).toHaveCount(13);
  await expect(page.getByRole("group", { name: "Level" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Level 7" }).click();
  await page.getByRole("button", { name: "Bid 7 no trumps" }).click();
  await expect(auction).toContainText("7NT");
});

test("dou dizhu: bid three, take the kitty, and lead", async ({ page }) => {
  await start(page, "Dou Dizhu");
  await expect(hand(page)).toHaveCount(17);
  // Bid 3 when it comes round (unless someone already did).
  const three = page.getByRole("button", { name: "Bid 3" });
  await expect(three.or(page.getByLabel("The landlord's three cards"))).toBeVisible({ timeout: 20_000 });
  if (await three.isVisible()) {
    await three.click();
    await expect(hand(page)).toHaveCount(20);
    await coach(page).click();
    const n = await page
      .getByRole("group", { name: /^Your hand/ })
      .getByRole("button", { pressed: true })
      .count();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(hand(page)).toHaveCount(20 - n);
  }
});

test("baccarat: bet on Banker and deal a coup", async ({ page }) => {
  await start(page, "Baccarat");
  await page.getByRole("radio", { name: "25" }).click();
  await page.getByRole("button", { name: /^Banker,/ }).click();
  await expect(page.getByRole("button", { name: /^Banker,.*25 bet/ })).toBeVisible();
  await page.getByRole("button", { name: "Deal", exact: true }).click();
  await expect(page.getByText(/(Player|Banker) wins|A tie/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel(/^Player: \d/)).toBeVisible();
});

test("doppelkopf: twelve cards, and the coach's card played", async ({ page }) => {
  await start(page, "Doppelkopf");
  await expect(hand(page)).toHaveCount(12);
  await expect(page.getByText(/you're (Re|Kontra|solo)/i)).toBeVisible();
  await expect(coach(page)).toBeEnabled({ timeout: 20_000 });
  await coach(page).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(hand(page)).toHaveCount(11);
});

test("offiziersskat: eight piles each; name trump when forehand, then play a pile", async ({ page }) => {
  await start(page, "Skat", async () => {
    await page.getByRole("radio", { name: /Offiziersskat/ }).click();
  });
  const mine = page.getByRole("group", { name: "Your piles" }).getByRole("button");
  await expect(mine).toHaveCount(8);
  for (let i = 0; i < 6; i++) {
    await expect(coach(page)).toBeEnabled({ timeout: 20_000 });
    const trump = page.getByRole("button", { name: /trump$/ });
    if (await trump.count()) {
      await trump.first().click();
      continue;
    }
    const playOn = page.getByRole("button", { name: "Play on" });
    if (await playOn.count()) {
      await playOn.click();
      continue;
    }
    await coach(page).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    break;
  }
  await expect(
    page
      .getByRole("group", { name: "Your piles" })
      .getByRole("button", { name: /empty/ })
      .or(page.getByRole("group", { name: "The trick" })),
  ).toBeVisible();
});
