import { expect, test } from "@playwright/test";
import { openTable } from "./hall";

// 2.18.1: Rummy Tiles measured its own padding, which is slimmer sideways, so a window near the
// threshold flipped layouts every frame (Jorge's photo of the Y700 pop-up window).

// How often the table's layout attribute changes in a second with nobody touching it.
async function flips(page: import("@playwright/test").Page, selector: string) {
  return page.evaluate(async (sel) => {
    const seen: string[] = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 1000) {
      await new Promise((r) => requestAnimationFrame(r));
      seen.push(document.querySelector(sel)?.getAttribute("data-layout") ?? "none");
    }
    let n = 0;
    for (let i = 1; i < seen.length; i++) if (seen[i] !== seen[i - 1]) n++;
    return { n, first: seen[0], last: seen[seen.length - 1] };
  }, selector);
}

test("rummy tiles keeps one layout in a pop-up window near the sideways threshold (2.18.1 flicker)", async ({ page }) => {
  test.skip(test.info().project.name !== "tablet");
  const bad: string[] = [];
  await page.setViewportSize({ width: 600, height: 582 });
  await page.goto("/");
  await openTable(page, "Rummy Tiles");
  await page.getByRole("button", { name: "Deal" }).click();
  await expect(page.locator(".rt-root")).toBeVisible();
  for (const [w, h] of [
    [600, 582],
    [590, 580],
    [586, 578],
    [610, 584],
    [880, 600],
    [876, 700],
    [560, 600],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const r = await flips(page, ".rt-root");
    if (r.n > 0) bad.push(`${w}x${h}: ${r.n} flips (${r.first}/${r.last})`);
  }
  expect(bad).toEqual([]);
});
