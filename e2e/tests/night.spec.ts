import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

async function openNightWith(page: Page, names: string[]) {
  await page.goto("/");
  await page.getByRole("button", { name: "Open Game Night" }).click();
  await page.getByRole("button", { name: "Add players" }).click();
  const input = page.getByLabel("New player's name");
  for (const name of names) {
    await input.fill(name);
    await input.press("Enter");
  }
  await expect(page.getByRole("list", { name: "Players, in seating order" }).getByRole("listitem")).toHaveCount(names.length);
  await page.getByRole("button", { name: "Let's play" }).click();
}

test("the Night kit rolls dice and keeps a score pad", async ({ page }) => {
  await openNightWith(page, ["Mei", "Kai", "Lin"]);
  await page.getByRole("button", { name: "Open Night kit" }).click();
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await expect(page.getByRole("img", { name: /d6 showing [1-6]/ }).first()).toBeVisible();
  await page.getByLabel("Round 1, Kai").fill("12");
  await page.getByLabel("Round 1, Mei").fill("5");
  await expect(page.getByRole("region", { name: "Score pad" })).toContainText("12 ★");
});

test("a whole round of Imposter", async ({ page }) => {
  const names = ["Mei", "Kai", "Lin"];
  await openNightWith(page, names);
  await page.getByRole("button", { name: "Open Imposter" }).click();
  await page.getByRole("button", { name: /^Start: pass to/ }).click();

  let imposterSeen = 0;
  for (let i = 0; i < names.length; i++) {
    await page.getByRole("button", { name: /^I'm / }).click();
    const card = page.getByRole("button", { name: "Hold to see your card" });
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const held = page.getByRole("button", { name: /Let go to hide it/ });
    await expect(held).toBeVisible();
    if ((await held.textContent())?.includes("You're the Imposter")) imposterSeen++;
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "Hold to see your card" })).toBeVisible();
    await page.getByRole("button", { name: /Hide and pass to|Everyone has looked/ }).click();
  }
  expect(imposterSeen).toBe(1);

  await page.getByRole("button", { name: "Vote now" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Vote for Mei/ }).click();
  await page.getByRole("button", { name: "Reveal" }).click();
  const guess = page.getByRole("button", { name: "Missed it" });
  if (await guess.isVisible()) await guess.click();
  await expect(page.getByRole("region", { name: "The result" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next round" })).toBeVisible();
});

test("Who Am I? counts tilts and taps", async ({ page }) => {
  await openNightWith(page, ["Mei", "Kai"]);
  await page.getByRole("button", { name: "Open Who Am I?" }).click();
  await page.getByRole("button", { name: "Mei, you're up" }).click();
  await page.getByRole("button", { name: "Ready" }).click();
  const card = page.getByRole("region", { name: "The card" });
  await expect(card).toBeVisible({ timeout: 6000 });

  const tilt = (z: number) =>
    page.evaluate((zz) => {
      window.dispatchEvent(new DeviceMotionEvent("devicemotion", { accelerationIncludingGravity: { x: 0, y: Math.sqrt(Math.max(0, 96.2 - zz * zz)), z: zz } }));
    }, z);
  await tilt(0); // upright: arms the reader
  await tilt(-9.5); // head down: got it
  await tilt(0);
  await tilt(9.5); // head back: pass
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.getByText("got it", { exact: true }).locator("..")).toContainText("2");
  await expect(page.getByText("passed", { exact: true }).locator("..")).toContainText("1");
});

test("the mahjong scorer scores a hand and writes the payments to the score pad", async ({ page }) => {
  await openNightWith(page, ["Mei", "Kai", "Lin", "Ana"]);
  await page.getByRole("button", { name: "Open Mahjong scorer" }).click();
  await page.getByRole("button", { name: "Lin", exact: true }).first().click(); // the winner
  const pick = async (tab: string, label: RegExp, times = 1) => {
    await page.getByRole("tab", { name: tab }).click();
    for (let i = 0; i < times; i++) await page.getByRole("button", { name: label }).last().click();
  };
  // 1 2 3, 4 4 4, 7 8 9 of dots; a pair of east; red dragons, the third one last.
  for (const r of ["1", "2", "3"]) await pick("筒", new RegExp(`^${r} (of )?dots`, "i"));
  await pick("筒", /^4 (of )?dots/i, 3);
  for (const r of ["7", "8", "9"]) await pick("筒", new RegExp(`^${r} (of )?dots`, "i"));
  await pick("字", /east/i, 2);
  await pick("字", /red/i, 3);
  const score = page.getByRole("region", { name: "Score" });
  await expect(score).toContainText("Mixed One Suit");
  await expect(score).toContainText("each player pays Lin 17");
  await page.getByRole("button", { name: "Add to the score pad" }).click();
  await expect(page.getByText("Added as round 1")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Open Night kit" }).click();
  await expect(page.getByLabel("Round 1, Lin")).toHaveValue("51");
  await expect(page.getByLabel("Round 1, Mei")).toHaveValue("-17");
});

test("Crossword Tiles scores QUARTZ for 102 and checks the word", async ({ page }) => {
  await openNightWith(page, ["You", "Mei", "Ana"]);
  await page.getByRole("button", { name: "Open Crossword Tiles" }).click();
  await page.getByRole("radio", { name: /Ana/ }).click();
  await page.getByRole("textbox", { name: "The word" }).fill("quartz");
  await page.getByRole("button", { name: /^Z: plain square/ }).click();
  await page.getByRole("radiogroup", { name: "Word bonus" }).getByRole("radio", { name: "Triple" }).click();
  await expect(page.getByText("QUARTZ is in the word list")).toBeVisible();
  await page.getByRole("button", { name: "Add 102 to Ana" }).click();
  await expect(page.getByRole("radio", { name: /Ana/ })).toContainText("102");
  await expect(page.getByText("73 left")).toBeVisible();
  await page.getByRole("textbox", { name: "The word" }).fill("qzx");
  await expect(page.getByText("QZX isn't in the word list")).toBeVisible();
});

test("the Property Tycoon bank buys, charges rent, keeps the book and undoes", async ({ page }) => {
  await openNightWith(page, ["You", "Mei", "Kai", "Lin"]);
  await page.getByRole("button", { name: "Open Property Tycoon" }).click();
  await page.getByRole("button", { name: "Open the bank" }).click();
  const turn = page.getByRole("radiogroup", { name: "Whose turn" });
  await expect(turn.getByRole("radio")).toHaveCount(4);
  await page
    .getByRole("radiogroup", { name: "Property" })
    .getByRole("radio", { name: /Lantern Lane/ })
    .click();
  await page.getByRole("button", { name: "You buys it for $140" }).click();
  await expect(turn.getByRole("radio", { name: /You/ })).toContainText("$1,360");
  await turn.getByRole("radio", { name: /Kai/ }).click();
  await page.getByRole("button", { name: "Kai pays $10" }).click();
  await expect(turn.getByRole("radio", { name: /Kai/ })).toContainText("$1,490");
  await expect(page.getByRole("region", { name: "The bank's book" })).toContainText("Kai paid You rent on Lantern Lane");
  await page.getByRole("button", { name: /Kai passed Start/ }).click();
  await expect(turn.getByRole("radio", { name: /Kai/ })).toContainText("$1,690");
  await page.getByRole("button", { name: "Undo the last one" }).click();
  await expect(turn.getByRole("radio", { name: /Kai/ })).toContainText("$1,490");
  // Tax into the middle pot, then the pot taken.
  await page.getByRole("radiogroup", { name: "Bank action" }).getByRole("radio", { name: "Pay" }).click();
  await page.getByLabel("Amount").fill("75");
  await page.getByRole("button", { name: "Tax into the pot" }).click();
  await expect(page.getByRole("button", { name: /Middle pot \$75/ })).toBeVisible();
});

test("Mind Meld: a clue, the dial, the reveal", async ({ page }) => {
  await openNightWith(page, ["Mei", "Kai", "Lin", "Bo"]);
  await page.getByRole("button", { name: "Open Mind Meld" }).click();
  await expect(page.getByText("Team Owl")).toBeVisible();
  await page.getByRole("button", { name: "Deal the first card" }).click();
  await page.getByRole("button", { name: "I'm Mei: show me" }).click();
  await page.getByLabel(/YOUR CLUE/).fill("A warm bath");
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/mm-secret-${test.info().project.name}.png` });
  await page.getByRole("button", { name: "Hide the target, show the team" }).click();
  await expect(page.getByText("“A warm bath”")).toBeVisible();
  const dial = page.getByRole("slider", { name: /^Dial from/ });
  await dial.focus();
  await page.keyboard.press("ArrowRight");
  await expect(dial).toHaveAttribute("aria-valuenow", "51");
  await page.getByRole("button", { name: "Nudge the needle left" }).click();
  await expect(dial).toHaveAttribute("aria-valuenow", "50");
  await page.getByRole("radio", { name: "Right →" }).click();
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/mm-guess-${test.info().project.name}.png` });
  await page.getByRole("button", { name: "Open the shutter" }).click();
  await expect(page.getByRole("status").filter({ hasText: /score|Missed/ })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/mm-reveal-${test.info().project.name}.png` });
  await page.getByRole("button", { name: "Next card" }).click();
  await expect(page.getByRole("heading", { name: "Pass to Kai" })).toBeVisible();
});

test("Fishbowl: slips, a turn and the round's end", async ({ page }) => {
  const names = ["Mei", "Kai", "Lin", "Bo"];
  await openNightWith(page, names);
  await page.getByRole("button", { name: "Open Fishbowl" }).click();
  await page.getByRole("radio", { name: /^Round 3/ }).click();
  await page.getByRole("button", { name: "Sounds only" }).click();
  await expect(page.getByRole("radio", { name: "Round 3: Sounds only" })).toBeVisible();
  await page.getByRole("radio", { name: "3", exact: true }).click();
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/fb-setup-${test.info().project.name}.png` });
  await page.getByRole("button", { name: /^Fill the bowl/ }).click();
  for (const name of names) {
    await page.getByRole("button", { name: `I'm ${name}: write my slips` }).click();
    await page.getByLabel("Slip 1").fill(`${name} one`);
    await page.getByLabel("Slip 2").fill(`${name} two`);
    await page.getByRole("button", { name: "Stuck? Take one from a pack" }).click();
    await expect(page.getByLabel("Slip 3")).not.toHaveValue("");
    await page.getByRole("button", { name: /^Fold them in/ }).click();
  }
  await expect(page.getByRole("heading", { name: "Mei gives the clues" })).toBeVisible();
  await page.getByRole("button", { name: "Start the clock" }).click();
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/fb-turn-${test.info().project.name}.png` });
  for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(page.getByRole("table", { name: "Scores" })).toContainText("12");
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/fb-between-${test.info().project.name}.png` });
  await page.getByRole("button", { name: /^Back in the bowl/ }).click();
  await expect(page.getByText(/ROUND 2 OF 3/)).toBeVisible();
});
