import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { openTable } from "./hall";

// 2.6: backgammon and the card games — each one started, played a little, and checked.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const enabled = async (page: Page, name: string | RegExp) => {
  const b = page.getByRole("button", { name, exact: typeof name === "string" });
  return (await b.count()) > 0 && (await b.first().isEnabled());
};

test("backgammon: roll, move checker by checker, undo, and finish the turn", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await openTable(page, "Backgammon");
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("button", { name: "Roll to start" }).click();
  const board = page.getByRole("group", { name: "Backgammon board" });
  // Whoever starts, play one step, undo it, then play the whole roll.
  const step = async () => {
    const points = board.getByRole("button", { name: /^Point \d+: \d+ (white|black)/ });
    for (let i = (await points.count()) - 1; i >= 0; i--) {
      await points.nth(i).click();
      const target = board.getByRole("button", { name: /move here|bear off here/ });
      if (await target.count()) {
        await target.first().click();
        return true;
      }
    }
    return false;
  };
  expect(await step()).toBe(true);
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  for (let k = 0; k < 4 && !(await enabled(page, "Done")); k++) await step();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("region", { name: "Play" })).toContainText(/(White|Black) · \d–\d: /);
  await expect(page.getByRole("button", { name: "Roll", exact: true })).toBeVisible();
});

test("blackjack: bet, play the hand out, and get paid (or not)", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Blackjack");
  await page.getByRole("button", { name: "Sit down" }).click();
  await page.getByRole("radio", { name: "25" }).click();
  await page.getByRole("button", { name: "Deal 25" }).click();
  if (await page.getByRole("button", { name: "No insurance" }).count()) await page.getByRole("button", { name: "No insurance" }).click();
  for (let k = 0; k < 6 && (await enabled(page, "Stand")); k++) {
    await page.getByRole("button", { name: "Coach" }).click();
    await expect(page.getByRole("status")).toContainText("basic strategy");
    await page.getByRole("button", { name: "Stand" }).click();
  }
  await expect(page.getByRole("region", { name: "Table" })).toContainText(/Win|Lose|Push|Blackjack|Bust/);
  await expect(page.getByRole("button", { name: /^Deal/ })).toBeVisible();
});

test("big 2: the bots play, and you play your cards with the coach's help", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await openTable(page, "Big 2");
  await page.getByRole("button", { name: "Start Game" }).click();
  const hand = page.getByRole("group", { name: "Your hand" });
  await expect(hand.getByRole("button")).toHaveCount(13);
  // Play (or pass) until a card has left your hand.
  for (let k = 0; k < 60 && (await hand.getByRole("button").count()) === 13; k++) {
    if (await enabled(page, "Coach")) {
      await page.getByRole("button", { name: "Coach" }).click();
      if (await enabled(page, "Play")) await page.getByRole("button", { name: "Play" }).click();
      else if (await enabled(page, "Pass")) await page.getByRole("button", { name: "Pass" }).click();
    }
    await page.waitForTimeout(400);
  }
  expect(await hand.getByRole("button").count()).toBeLessThan(13);
});

test("spades: bid, then play a card to the trick", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await openTable(page, "Spades");
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("button", { name: "Bid 3" }).click();
  const hand = page.getByRole("group", { name: "Your hand" });
  await expect(page.getByRole("button", { name: "Coach" })).toBeEnabled({ timeout: 20_000 });
  await page.getByRole("button", { name: "Coach" }).click();
  await expect(page.getByRole("status")).toContainText("The coach would play");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(hand.getByRole("button")).toHaveCount(12);
  await expect(page.getByRole("region", { name: "You" })).toContainText("bid 3");
});

test("poker: check or call to the flop", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await openTable(page, "Poker");
  await page.getByRole("radio", { name: "Heads-up" }).click();
  await page.getByRole("button", { name: "Deal me in" }).click();
  const board = page.getByRole("group", { name: "The board" });
  for (let k = 0; k < 40 && (await board.getByRole("img").count()) === 0 && !(await enabled(page, "Next hand")); k++) {
    if (await enabled(page, /^(Check|Call \d+)$/)) await page.getByRole("button", { name: /^(Check|Call \d+)$/ }).click();
    await page.waitForTimeout(400);
  }
  expect((await board.getByRole("img").count()) >= 3 || (await enabled(page, "Next hand"))).toBe(true);
});

test("skat: the auction runs to a declarer, or everyone passes", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await openTable(page, "Skat");
  await page.getByRole("button", { name: "Start Game" }).click();
  const table = page.getByRole("region", { name: "Table" });
  for (let k = 0; k < 40; k++) {
    const text = (await table.textContent()) ?? "";
    if (/plays|Passed|passed|Pick up|Your card|to play/.test(text) || (await page.getByRole("dialog").count())) break;
    if (await enabled(page, "Pass")) await page.getByRole("button", { name: "Pass", exact: true }).click();
    await page.waitForTimeout(400);
  }
  await expect(async () => {
    const text = (await table.textContent()) ?? "";
    const dialog = await page.getByRole("dialog").count();
    expect(/plays|Your card|to play|Pick up|passed/.test(text) || dialog > 0).toBe(true);
  }).toPass({ timeout: 20_000 });
});

test("the hall: three rooms, and every table opens", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: /^Cards/ }).click();
  for (const name of ["Big 2", "Dou Dizhu", "Spades", "Euchre", "Bridge", "Skat", "Doppelkopf", "Gin Rummy", "Poker", "Blackjack", "Baccarat"])
    await expect(page.getByRole("button", { name: `Open ${name}` })).toBeVisible();
  await page.reload();
  // The room is remembered.
  await expect(page.getByRole("tab", { name: /^Cards/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: /^Tiles/ }).click();
  for (const name of ["Mahjong", "Rummy Tiles", "Dominoes", "Tien Gow"]) await expect(page.getByRole("button", { name: `Open ${name}` })).toBeVisible();
  await page.getByRole("tab", { name: /^Boards/ }).click();
  for (const name of ["Chess", "Go", "Xiangqi", "Shogi", "Backgammon", "Othello", "Checkers", "Yacht"]) await expect(page.getByRole("button", { name: `Open ${name}` })).toBeVisible();
});

test("board on the right: sideways, the board swaps sides for the other hand", async ({ page }) => {
  const size = page.viewportSize()!;
  test.skip(size.width < size.height, "only sideways");
  await page.goto("/");
  await openTable(page, "Shogi");
  await page.getByRole("button", { name: "Board" }).click();
  await page.getByRole("switch", { name: "Board on the right when sideways" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  const board = await page.getByRole("group", { name: "Shogi board" }).boundingBox();
  const panel = await page.getByRole("button", { name: "Resign" }).boundingBox();
  expect(board!.x).toBeGreaterThan(panel!.x);
  // And the board fills the height (the hands stand beside it when sideways).
  expect(board!.height).toBeGreaterThan(size.height * 0.9);
});
