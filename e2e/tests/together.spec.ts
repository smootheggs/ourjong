import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";

// Play Together (2.4): mahjong from several devices. Online through the game server (port 3101),
// and on the Wi-Fi through a tablet that hosts: here a stand-in for the app's local server
// (tools/lan-relay.mjs, port 4180) and a fake bridge in the host's page.

// The relay carries one host at a time, so these tests take turns.
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

const SERVER = "http://127.0.0.1:3101";
const RELAY = 4180;

async function openPlayTogether(page: Page) {
  await page.getByRole("button", { name: "Open Mahjong" }).click();
  await page.getByRole("button", { name: "Play Together" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(page.getByRole("heading", { name: "Play together" })).toBeVisible();
}

test("online: a room through the game server, started with three bots", async ({ page }) => {
  await page.addInitScript((url) => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false, serverUrl: url })), SERVER);
  await page.goto("/");
  await openPlayTogether(page);
  await page.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await page.getByRole("button", { name: "New code" }).click();
  await page.getByRole("button", { name: "Join room" }).click();
  const seats = page.getByRole("region", { name: "Seats" });
  await expect(seats).toContainText("Mei (you)");
  await page.getByRole("radiogroup", { name: "Rules" }).getByRole("radio", { name: /TW/ }).click();
  await expect(page.getByRole("radiogroup", { name: "Rules" }).getByRole("radio", { name: /TW/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start with 3 bots" }).click();
  // The table: a Taiwanese 16-tile hand, dealt by the server.
  await expect(page.locator(".ourjong-stage")).toHaveAttribute("data-hand", "16", { timeout: 15_000 });
});

test("online: two devices at one table, with two bots", async ({ browser }) => {
  const seat = async (name: string) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      throw error;
    });
    await page.addInitScript((url) => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false, serverUrl: url })), SERVER);
    await page.goto("/");
    await openPlayTogether(page);
    await page.getByRole("textbox", { name: "Your name" }).fill(name);
    return page;
  };
  const code = `Q${String.fromCharCode(65 + Math.floor(Math.random() * 26))}${String.fromCharCode(65 + Math.floor(Math.random() * 26))}Z`;
  const host = await seat("Ana");
  await host.getByRole("textbox", { name: "Room code" }).fill(code);
  await host.getByRole("button", { name: "Join room" }).click();
  await expect(host.getByRole("region", { name: "Seats" })).toContainText("Ana (you)");

  const guest = await seat("Ben");
  await guest.getByRole("textbox", { name: "Room code" }).fill(code);
  await guest.getByRole("button", { name: "Join room" }).click();
  await expect(guest.getByRole("region", { name: "Seats" })).toContainText("Ben (you)");
  await expect(host.getByRole("region", { name: "Seats" })).toContainText("Ben");

  await host.getByRole("button", { name: "Start with 2 bots" }).click();
  for (const page of [host, guest]) await expect(page.locator(".ourjong-stage")).toHaveAttribute("data-hand", "13", { timeout: 15_000 });
  await host.context().close();
  await guest.context().close();
});

test("online: without a server set, the lobby points to Settings", async ({ page }) => {
  // A build made with its own server (SLOTHLYNX_ONLINE_URL) always has one.
  test.skip(!!process.env.SLOTHLYNX_ONLINE_URL, "this build comes with an online server");
  await page.goto("/");
  await openPlayTogether(page);
  await expect(page.getByText("Playing over the internet needs a game server")).toBeVisible();
  // In a browser there is no app to host from: the Wi-Fi card says how to join instead.
  await expect(page.getByText("scan the host's code with your phone camera")).toBeVisible();
});

/** A host page with the fake bridge to the relay, as the app's WebView would have. */
async function hostPage(browser: Browser, address: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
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
      (window as unknown as Record<string, unknown>).SlothLynxLan = {
        start: () => JSON.stringify({ ok: true, addresses: [address], port }),
        stop: () => send({ t: "stop" }),
        send: (id: number, text: string) => send({ t: "send", id, text }),
        close: (id: number) => send({ t: "close", id }),
        announce: (code: string, name: string) => ((window as unknown as Record<string, unknown>).__announced = { code, name }),
      };
      localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false }));
    },
    { port: RELAY, address },
  );
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  return page;
}

test("on the Wi-Fi: the tablet hosts, a phone scans in, and they play with two bots", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
  const host = await hostPage(browser, address);
  await host.goto(baseURL!);
  await openPlayTogether(host);
  await host.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await host.getByRole("button", { name: "Host a table" }).click();

  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  await expect(qr).toBeVisible();
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;
  await expect(host.getByText(`${address}:${RELAY}/?table=${code}`)).toBeVisible();

  // The phone: what the camera opens. The game comes from the host; no app needed.
  const phone = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  phone.on("pageerror", (error) => {
    throw error;
  });
  // (The test machine reaches the relay on loopback; a real phone uses the address in the code.)
  await phone.goto(`http://127.0.0.1:${RELAY}/?table=${code}`);
  await phone.getByRole("textbox", { name: "Your name" }).fill("Kai");
  await phone.getByRole("button", { name: `Join table ${code}` }).click();
  await expect(phone.getByRole("region", { name: "Seats" })).toContainText("Kai (you)");
  await expect(host.getByRole("region", { name: "Seats" })).toContainText("Kai");

  await host.getByRole("button", { name: "Start with 2 bots" }).click();
  await expect(host.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
  await expect(phone.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
});

/**
 * A second device with the app: its fake bridges open real sockets to the relay (as LanClient.kt
 * would) and "find" whatever table the test hands it (as the app's Wi-Fi discovery would).
 */
async function appGuestPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true });
  await context.addInitScript(() => {
    const w = window as unknown as Record<string, unknown> & { __slothLynxLink?: { event: (k: string, id: number, t?: string) => void } };
    const sockets = new Map<number, WebSocket>();
    let next = 1;
    w.SlothLynxLink = {
      open: (host: string, port: number) => {
        const id = next++;
        const ws = new WebSocket(`ws://${host}:${port}/room`);
        sockets.set(id, ws);
        ws.onopen = () => w.__slothLynxLink?.event("open", id);
        ws.onmessage = (e) => w.__slothLynxLink?.event("message", id, String(e.data));
        ws.onclose = () => w.__slothLynxLink?.event("close", id);
        return id;
      },
      send: (id: number, text: string) => sockets.get(id)?.send(text),
      close: (id: number) => sockets.get(id)?.close(),
    };
    w.SlothLynxLan = { discover: () => (w.__discovering = true), stopDiscovery: () => (w.__discovering = false) };
    localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false }));
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  return page;
}

test("on the Wi-Fi: a second device with the app finds the table and joins from the app", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
  const host = await hostPage(browser, address);
  await host.goto(baseURL!);
  await openPlayTogether(host);
  await host.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await host.getByRole("button", { name: "Host a table" }).click();
  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  await expect(qr).toBeVisible();
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;
  // The host told the app to announce the table.
  await expect.poll(() => host.evaluate(() => (window as unknown as { __announced?: { code: string } }).__announced?.code)).toBe(code);

  const phone = await appGuestPage(browser);
  await phone.goto(baseURL!);
  await openPlayTogether(phone);
  const nearby = phone.getByRole("region", { name: "Tables nearby" });
  await expect(nearby).toContainText("Looking for tables");
  await expect.poll(() => phone.evaluate(() => (window as unknown as { __discovering?: boolean }).__discovering)).toBe(true);
  // What the app's discovery would report (loopback here; a real tablet reports its Wi-Fi address).
  await phone.evaluate(
    ({ code, port }) =>
      (window as unknown as { __slothLynxFind: { event: (k: string, id: number, t: string) => void } }).__slothLynxFind.event(
        "tables",
        0,
        JSON.stringify([{ code, host: "Mei", address: "127.0.0.1", port }]),
      ),
    { code, port: RELAY },
  );
  await phone.getByRole("textbox", { name: "Your name" }).fill("Kai");
  await nearby.getByRole("button", { name: `Join table ${code} hosted by Mei` }).click();
  await expect(phone.getByRole("region", { name: "Seats" })).toContainText("Kai (you)");
  await expect(host.getByRole("region", { name: "Seats" })).toContainText("Kai");
  await expect.poll(() => phone.evaluate(() => (window as unknown as { __discovering?: boolean }).__discovering)).toBe(false);

  await host.getByRole("button", { name: "Start with 2 bots" }).click();
  await expect(host.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
  await expect(phone.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
});

test("on the Wi-Fi: in the app, a table can be joined by typing its address", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
  const host = await hostPage(browser, address);
  await host.goto(baseURL!);
  await openPlayTogether(host);
  await host.getByRole("button", { name: "Host a table" }).click();
  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;

  const phone = await appGuestPage(browser);
  await phone.goto(baseURL!);
  await openPlayTogether(phone);
  await phone.getByRole("button", { name: "Not listed? Type its address" }).click();
  await phone.getByRole("textbox", { name: "Table address" }).fill("8.8.8.8:4180/?table=ABCD");
  await phone.getByRole("button", { name: "Join by address" }).click();
  await expect(phone.getByRole("alert")).toContainText("Type what's under the host's code");
  await phone.getByRole("textbox", { name: "Table address" }).fill(`127.0.0.1:${RELAY}/?table=${code}`);
  await phone.getByRole("button", { name: "Join by address" }).click();
  await expect(phone.getByRole("region", { name: "Seats" })).toContainText("(you)");
  await expect(host.getByRole("region", { name: "Seats" })).toContainText("Player 2");
});

test("online: a page that restarts mid-game comes back to its seat", async ({ page }) => {
  await page.addInitScript((url) => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false, serverUrl: url })), SERVER);
  await page.goto("/");
  await openPlayTogether(page);
  await page.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await page.getByRole("button", { name: "New code" }).click();
  await page.getByRole("button", { name: "Join room" }).click();
  await page.getByRole("button", { name: "Start with 3 bots" }).click();
  await expect(page.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
});

test("on the Wi-Fi: the host tablet's page restarts mid-hand, and the table carries on", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
  const host = await hostPage(browser, address);
  await host.goto(baseURL!);
  await openPlayTogether(host);
  await host.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await host.getByRole("button", { name: "Host a table" }).click();
  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;
  const phone = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  await phone.goto(`http://127.0.0.1:${RELAY}/?table=${code}`);
  await phone.getByRole("textbox", { name: "Your name" }).fill("Kai");
  await phone.getByRole("button", { name: `Join table ${code}` }).click();
  await expect(host.getByRole("region", { name: "Seats" })).toContainText("Kai");
  await host.getByRole("button", { name: "Start with 2 bots" }).click();
  await expect(host.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
  await expect(phone.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });

  await host.waitForTimeout(1_500); // the rooms are saved about once a second
  await host.reload();
  await expect(host.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
  // The phone reconnects to the restarted table and is still dealt in.
  await expect(phone.locator(".ourjong-stage")).toBeVisible({ timeout: 15_000 });
  await expect(host.getByText(/Kai/).first()).toBeVisible();
});
