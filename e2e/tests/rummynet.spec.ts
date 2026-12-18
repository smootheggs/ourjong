import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { openTable } from "./hall";

// Rummy Tiles across devices (2.17): the host's own turns and a guest's both reach the other
// device, sets and all, on the Wi-Fi through the stand-in for the app (tools/lan-relay.mjs).
// Also the bubble button on the table, inside the app.

const RELAY = 4183;
const rack = (page: Page) => page.getByRole("region", { name: "Your rack" }).locator("[data-tile]");
const onTable = (page: Page) => page.getByRole("region", { name: "The table" }).locator("[data-tile]");

/** One turn for whoever may move: every set the rack frames goes down; Done if that's a turn, else draw. */
async function turn(page: Page, other: Page): Promise<boolean> {
  const draw = page.getByRole("button", { name: /^Draw/ });
  if (!(await draw.isEnabled())) return false;
  await page.getByRole("button", { name: /Sort by number/ }).click();
  const plays = page.getByRole("button", { name: "Play this set on the table" });
  for (let n = 0; n < 6 && (await plays.count()); n++) await plays.first().click();
  const done = page.getByRole("button", { name: /^Done/ });
  if (await done.isEnabled()) {
    const before = await onTable(other).count();
    const mine = await onTable(page).count();
    await done.click();
    await expect(onTable(other)).toHaveCount(mine, { timeout: 8_000 });
    expect(mine).toBeGreaterThan(before);
    return true;
  }
  if (await page.getByRole("button", { name: "Undo turn" }).isEnabled()) await page.getByRole("button", { name: "Undo turn" }).click();
  await draw.click();
  return false;
}

test("rummy tiles on the wifi: the host's turns and the guest's both reach the other device", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  test.setTimeout(180_000);
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
  const context = await browser.newContext({ viewport: { width: 360, height: 840 }, hasTouch: true });
  await context.addInitScript(
    ({ port, address }) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/host`);
      const queue: string[] = [];
      const send = (frame: unknown) => (ws.readyState === 1 ? ws.send(JSON.stringify(frame)) : queue.push(JSON.stringify(frame)));
      ws.onopen = () => queue.splice(0).forEach((f) => ws.send(f));
      ws.onmessage = (e) => {
        const f = JSON.parse(String(e.data)) as { t: string; id: number; text?: string };
        (window as unknown as { __slothLynxLan?: { event: (k: string, id: number, t?: string) => void } }).__slothLynxLan?.event(f.t, f.id, f.text);
      };
      const w = window as unknown as Record<string, unknown>;
      w.SlothLynxLan = {
        start: () => JSON.stringify({ ok: true, addresses: [address], port }),
        stop: () => send({ t: "stop" }),
        send: (id: number, text: string) => send({ t: "send", id, text }),
        close: (id: number) => send({ t: "close", id }),
        announceGame: () => {},
      };
      // Inside the app: the room bridge, and a bubble bridge that notes what it was asked.
      w.SlothLynxRoom = { isNight: () => false, setRoom: () => {} };
      w.SlothLynxBubble = { open: (title: string) => ((w.__bubbled = title), "ok"), settings: () => {}, close: () => {}, inBubble: () => false };
      localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false }));
    },
    { port: RELAY, address },
  );
  const host = await context.newPage();
  host.on("pageerror", (error) => {
    throw error;
  });
  await host.goto(baseURL!);
  await openTable(host, "Rummy Tiles");
  await host.getByRole("button", { name: "Play Together" }).click();
  await host.getByRole("textbox", { name: "Your name" }).fill("Helen");
  await host.getByRole("button", { name: "Host a table" }).click();
  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  await expect(qr).toBeVisible();
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;

  const guest = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  guest.on("pageerror", (error) => {
    throw error;
  });
  await guest.goto(`http://127.0.0.1:${RELAY}/?table=${code}&game=rummy`);
  await guest.getByRole("textbox", { name: "Your name" }).fill("Jorge");
  await guest.getByRole("button", { name: `Join table ${code}` }).click();
  await expect(guest.getByRole("region", { name: "Seats" })).toContainText("Jorge (you)");
  await host.getByRole("radiogroup", { name: "Players" }).getByRole("radio", { name: "2" }).click();
  await host.getByRole("button", { name: "Start", exact: true }).click();
  await expect(rack(host)).toHaveCount(14);
  await expect(rack(guest)).toHaveCount(14);

  // The bubble: a button on the table inside the app; none in a browser.
  await host.getByRole("button", { name: "Float the table in a bubble" }).click();
  await expect.poll(() => host.evaluate(() => (window as unknown as { __bubbled?: string }).__bubbled)).toBe("Rummy Tiles");
  await expect(guest.getByRole("button", { name: "Float the table in a bubble" })).toHaveCount(0);

  const melds = { host: 0, guest: 0 };
  for (let step = 0; step < 60 && (melds.host === 0 || melds.guest === 0); step++) {
    if (await turn(host, guest)) melds.host++;
    if (await turn(guest, host)) melds.guest++;
    // Both devices count the same tiles everywhere.
    await expect.poll(async () => (await onTable(host).count()) === (await onTable(guest).count())).toBe(true);
  }
  expect(melds.host).toBeGreaterThan(0);
  expect(melds.guest).toBeGreaterThan(0);
  await context.close();
  await guest.context().close();
});
