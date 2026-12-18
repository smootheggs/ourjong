import { expect, test } from "@playwright/test";
import { openTable } from "./hall";

// The bubble (2.12): inside the app, every table's links offer "Bubble", which floats the game over
// other apps. Here the app's bridge is a stand-in that answers as Android would.

test("a table offers Bubble inside the app, and explains when bubbles are off", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__bubbleAnswers = ["blocked", "ok"];
    w.SlothLynxBubble = {
      open: (title: string) => {
        w.__bubbleTitle = title;
        return (w.__bubbleAnswers as string[]).shift() ?? "ok";
      },
      settings: () => (w.__bubbleSettings = true),
      close: () => {},
      inBubble: () => false,
    };
    localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false }));
  });
  await page.goto("/");
  await openTable(page, "Othello");
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("navigation", { name: "More" }).getByRole("button", { name: "Bubble" }).click();
  await expect(page.getByRole("dialog")).toContainText("Bubbles are off for SlothLynx");
  await page.getByRole("dialog").getByRole("button", { name: "Open settings" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __bubbleSettings?: boolean }).__bubbleSettings)).toBe(true);
  await page.getByRole("navigation", { name: "More" }).getByRole("button", { name: "Bubble" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("in a browser there is no Bubble link", async ({ page }) => {
  await page.goto("/");
  await openTable(page, "Othello");
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(page.getByRole("navigation", { name: "More" }).getByRole("button", { name: "Bubble" })).toHaveCount(0);
});
