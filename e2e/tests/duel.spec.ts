import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Xiangqi and shogi (2.5): a move against the bot and its reply, undo, the coach, Pass & Play
// with a promotion and a drop, a resignation, and the board options.

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const point = (page: Page, board: string, name: string) => page.getByRole("group", { name: board }).getByRole("button", { name: new RegExp(`^${name}\\b`) });

async function open(page: Page, game: "Xiangqi" | "Shogi") {
  await page.goto("/");
  await page
    .getByRole("button", { name: new RegExp(game) })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: game })).toBeVisible();
}

test("xiangqi: the central cannon, the bot's reply, and undo", async ({ page }) => {
  await open(page, "Xiangqi");
  await page.getByRole("radio", { name: "Novice" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await point(page, "Xiangqi board", "h2").click();
  await expect(point(page, "Xiangqi board", "e2")).toHaveAccessibleName(/can move here/);
  await point(page, "Xiangqi board", "e2").click();
  await expect(point(page, "Xiangqi board", "e2")).toHaveAccessibleName("e2, red cannon");
  const moves = page.getByRole("region", { name: "Moves" });
  await expect(moves).toContainText("1. C2=5");
  await expect(moves).toContainText(/1\. C2=5 \S+/, { timeout: 10_000 });
  await expect(page.getByText("Red · to move")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(point(page, "Xiangqi board", "h2")).toHaveAccessibleName("h2, red cannon");
  await expect(moves).toContainText("Red to start");
});

test("xiangqi: Chinese notation, the coach, and Pass & Play to a resignation", async ({ page }) => {
  await open(page, "Xiangqi");
  await page.getByRole("button", { name: "Board" }).click();
  await page.getByRole("switch", { name: /Moves in Chinese/ }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await point(page, "Xiangqi board", "h2").click();
  await point(page, "Xiangqi board", "e2").click();
  await point(page, "Xiangqi board", "h9").click();
  await point(page, "Xiangqi board", "g7").click();
  await expect(page.getByRole("region", { name: "Moves" })).toContainText("1. 炮二平五 馬８進７");
  await page.getByRole("button", { name: "Coach" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Coach\. \S/ })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Resign" }).click();
  await page.getByRole("dialog", { name: "Resign?" }).getByRole("button", { name: "Resign" }).click();
  const end = page.getByRole("dialog", { name: "Game over" });
  await expect(end).toContainText("Black wins");
});

test("shogi: a pawn against the bot, then undo", async ({ page }) => {
  await open(page, "Shogi");
  await page.getByRole("radio", { name: "Novice" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await point(page, "Shogi board", "7g").click();
  await point(page, "Shogi board", "7f").click();
  await expect(point(page, "Shogi board", "7f")).toHaveAccessibleName("7f, sente pawn");
  const moves = page.getByRole("region", { name: "Moves" });
  await expect(moves).toContainText(/1\. P-7f \S+/, { timeout: 10_000 });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(moves).toContainText("Sente to start");
});

test("shogi: Pass & Play — a bishop trade with promotion, then a drop from the hand", async ({ page }) => {
  await open(page, "Shogi");
  await page.getByRole("radio", { name: "Pass & Play" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  const play = async (from: string, to: string) => {
    await point(page, "Shogi board", from).click();
    await point(page, "Shogi board", to).click();
  };
  await play("7g", "7f");
  await play("3c", "3d");
  await play("8h", "2b");
  await page.getByRole("dialog", { name: "Promote?" }).getByRole("button", { name: "Promote", exact: true }).click();
  await expect(point(page, "Shogi board", "2b")).toHaveAccessibleName("2b, sente horse");
  await play("3a", "2b");
  await expect(page.getByRole("region", { name: "Moves" })).toContainText("1. P-7f P-3d 2. Bx2b+ Sx2b");
  await page.getByRole("button", { name: /Sente's bishop in hand/ }).click();
  await point(page, "Shogi board", "4e").click();
  await expect(point(page, "Shogi board", "4e")).toHaveAccessibleName("4e, sente bishop");
  await expect(page.getByRole("region", { name: "Moves" })).toContainText("B*4e");
});

test("the card deck preview draws every card", async ({ page }) => {
  await page.goto("/?preview=cards");
  await expect(page.getByRole("img", { name: "Queen of Hearts" }).first()).toBeVisible();
  await expect(page.getByRole("img", { name: /Joker/ })).toHaveCount(2);
  const hand = page.getByRole("group", { name: "Your hand" });
  // The top card of the fan shows whole; tapping lifts it out of the hand.
  const first = hand.getByRole("button").last();
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
});
