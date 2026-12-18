import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { openTable } from "./hall";

// The Galaxy Z Fold8 Ultra (and Fold7): a tall, narrow cover screen (1080 × 2520 px, about
// 360 × 840 CSS px) and a near-square inner screen (about 984 × 1092, held either way).
const SCREENS = {
  "fold cover": { width: 360, height: 840 },
  "fold inner": { width: 984, height: 1092 },
  "fold inner sideways": { width: 1092, height: 984 },
};

const TABLES = [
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
];

async function fits(page: Page): Promise<void> {
  const over = await page.evaluate(() => {
    let worst = 0;
    for (const el of document.querySelectorAll("main")) worst = Math.max(worst, el.scrollHeight - el.clientHeight);
    return Math.max(worst, document.scrollingElement!.scrollHeight - innerHeight, document.scrollingElement!.scrollWidth - innerWidth);
  });
  expect(over).toBeLessThanOrEqual(1);
}

for (const [screen, viewport] of Object.entries(SCREENS)) {
  test(`${screen}: the hall and every game menu fit`, async ({ browser }) => {
    test.skip(test.info().project.name !== "tablet", "one run covers the device");
    test.setTimeout(120_000);
    const page = await (await browser.newContext({ viewport, hasTouch: true })).newPage();
    await page.addInitScript(() => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false })));
    await page.goto("/");
    await fits(page);
    for (const room of ["Tiles", "Boards", "Cards"]) {
      await page.getByRole("tab", { name: new RegExp(`^${room}`) }).click();
      await fits(page);
    }
    for (const name of TABLES) {
      await page.goto("/");
      await openTable(page, name);
      await fits(page);
    }
    await page.context().close();
  });
}

test("fold cover: your mahjong hand takes two rows of big tiles", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers the device");
  const page = await (await browser.newContext({ viewport: SCREENS["fold cover"], hasTouch: true })).newPage();
  await page.addInitScript(() => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false })));
  await page.goto("/");
  await openTable(page, "Mahjong");
  await page
    .getByRole("button", { name: /^Start/ })
    .first()
    .click();
  const tiles = page.locator('[aria-label="Your hand"] .ourjong-hand-tile');
  await expect.poll(() => tiles.count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(13);
  const boxes = await tiles.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: r.width, top: Math.round(r.top) })));
  expect(Math.min(...boxes.map((b) => b.w))).toBeGreaterThan(36);
  expect(new Set(boxes.map((b) => b.top)).size).toBe(2);
});
