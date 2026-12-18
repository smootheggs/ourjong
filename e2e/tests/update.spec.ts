import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Updates without Obtainium (2.16): the app asks GitHub's releases once a day and offers the
// newest APK; Settings › About has a QR code to the download for anyone at the table.

const DOWNLOAD = "https://github.com/smootheggs/ourjong/releases/latest/download/SlothLynx.apk";

async function about(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  const tab = page.getByRole("tab", { name: "About" });
  if (await tab.isVisible().catch(() => false)) await tab.click();
}

/** The page as the Android app shows it: its room bridge is there. */
async function asTheApp(page: Page, latest: string) {
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).SlothLynxRoom = { isNight: () => false, setRoom: () => {} };
    localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false }));
  });
  await page.route("https://api.github.com/repos/smootheggs/ourjong/releases/latest", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ tag_name: `ourjong-v${latest}` }) }),
  );
}

test("in the app, a newer release on GitHub is offered in the hall and in About", async ({ page }) => {
  await asTheApp(page, "99.0.0");
  await page.goto("/");
  const offer = page.getByRole("link", { name: "Update to 99.0.0 ▸" });
  await expect(offer).toBeVisible();
  await expect(offer).toHaveAttribute("href", DOWNLOAD);
  await about(page);
  await expect(page.getByRole("status").filter({ hasText: "SlothLynx 99.0.0 is out" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download 99.0.0" })).toHaveAttribute("href", DOWNLOAD);
});

test("in the app, Check now says when this is the newest version", async ({ page }) => {
  await asTheApp(page, "0.1.0");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Update to/ })).toHaveCount(0);
  await about(page);
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "You have the newest version" })).toBeVisible();
});

test("About has a QR code to download the Android app", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false })));
  await page.goto("/");
  await about(page);
  await expect(page.getByRole("img", { name: "QR code to download the SlothLynx Android app" })).toBeVisible();
  await expect(page.getByText("This website is always the newest version.")).toBeVisible();
  await expect(page.getByRole("link", { name: /releases\/latest\/download\/SlothLynx\.apk/ })).toHaveAttribute("href", DOWNLOAD);
});
