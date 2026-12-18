import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { openTable } from "./hall";

// Play Together for the board games (2.11): two devices at one board, online through the game
// server (port 3101) and on the Wi-Fi through the stand-in for the app (tools/lan-relay.mjs).

// The Wi-Fi tests share one relay (it carries one host at a time), so this file's tests take turns.
test.describe.configure({ mode: "serial" });

const SERVER = "http://127.0.0.1:3101";
const square = (page: Page, board: string, name: string) => page.getByRole("group", { name: board }).getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
const randomCode = () => `${"QRSTUVWXYZ"[Math.floor(Math.random() * 10)]}${String.fromCharCode(65 + Math.floor(Math.random() * 26))}${String.fromCharCode(65 + Math.floor(Math.random() * 26))}B`;

async function player(browser: Browser, name: string, table: string, size = { width: 1280, height: 800 }): Promise<Page> {
  const context = await browser.newContext({ viewport: size });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.addInitScript((url) => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false, serverUrl: url })), SERVER);
  await page.goto("/");
  await openTable(page, table);
  await page.getByRole("radio", { name: "Play Together" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await expect(page.getByRole("heading", { name: "Play together" })).toBeVisible();
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  return page;
}

async function sitOnline(page: Page, code: string): Promise<void> {
  await page.getByRole("textbox", { name: "Room code" }).fill(code);
  await page.getByRole("button", { name: "Join room" }).click();
  await expect(page.getByRole("region", { name: "Seats" })).toContainText("(you)");
}

test("othello online: the host takes white, moves cross, a resignation ends it, rematch swaps", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const code = randomCode();
  const ana = await player(browser, "Ana", "Othello");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Othello", { width: 412, height: 915 });
  await sitOnline(ben, code);
  await expect(ana.getByRole("region", { name: "Seats" })).toContainText("Ben");
  await expect(ben.getByText("The host starts the game.")).toBeVisible();

  // Ana plays white: Ben (black) moves first.
  await ana.getByRole("radiogroup", { name: "You play" }).getByRole("radio", { name: "White" }).click();
  await expect(ben.getByText(/Host plays: White/)).toBeVisible();
  await ana.getByRole("button", { name: "Start" }).click();

  await expect(square(ben, "Othello board", "d3")).toHaveAccessibleName(/can play here/);
  await expect(square(ana, "Othello board", "d3")).not.toHaveAccessibleName(/can play here/);
  await square(ben, "Othello board", "d3").click();
  await expect(square(ana, "Othello board", "d3")).toHaveAccessibleName(/black/);
  await expect(square(ana, "Othello board", "c3")).toHaveAccessibleName(/can play here/);
  await square(ana, "Othello board", "c3").click();
  await expect(square(ben, "Othello board", "c3")).toHaveAccessibleName(/white/);
  await expect(ben.getByRole("region", { name: "Moves" })).toContainText("d3 c3");

  // Ben resigns.
  await ben.getByRole("button", { name: "Resign" }).click();
  await ben.getByRole("dialog").getByRole("button", { name: "Resign" }).click();
  await expect(ana.getByRole("dialog")).toContainText("You win!");
  await expect(ben.getByRole("dialog")).toContainText("Ana wins");

  // A rematch, once both say yes; sides swap.
  await ana.getByRole("dialog").getByRole("button", { name: "Rematch" }).click();
  await expect(ben.getByRole("dialog").getByRole("button", { name: "Accept the rematch" })).toBeVisible();
  await ben.getByRole("dialog").getByRole("button", { name: "Accept the rematch" }).click();
  await expect(square(ana, "Othello board", "d3")).toHaveAccessibleName(/can play here/);
  await ana.context().close();
  await ben.context().close();
});

const RELAY = 4181;

/** A host page with a fake app bridge to the relay, as the app's WebView would have. */
async function wifiHost(browser: Browser, address: string): Promise<Page> {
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
        // Stopping closes every guest's connection, as the app's server does.
        stop: () => send({ t: "stop" }),
        send: (id: number, text: string) => send({ t: "send", id, text }),
        close: (id: number) => send({ t: "close", id }),
        announceGame: (code: string, name: string, game: string) => ((window as unknown as Record<string, unknown>).__announced = { code, name, game }),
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

const chessSquare = (page: Page, name: string) => page.getByRole("group", { name: "Chess board" }).getByRole("button", { name: new RegExp(`^${name}\\b`) });

test("chess on the Wi-Fi: the tablet hosts with a clock, a phone scans in, a move crosses", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
  const host = await wifiHost(browser, address);
  await host.goto(baseURL!);
  await openTable(host, "Chess");
  await host.getByRole("radio", { name: "Play Together" }).click();
  await host.getByRole("button", { name: "Start Game" }).click();
  await host.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await host.getByRole("button", { name: "Host a table" }).click();
  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  await expect(qr).toBeVisible();
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;
  await expect(host.getByText(`${address}:${RELAY}/?table=${code}&game=chess`)).toBeVisible();
  await expect.poll(() => host.evaluate(() => (window as unknown as { __announced?: { game: string } }).__announced?.game)).toBe("chess");
  await host.getByRole("radiogroup", { name: "Clock" }).getByRole("radio", { name: "5 min" }).click();

  // The phone: what the camera opens, served by the host. It lands on the chess table's lobby.
  const phone = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  phone.on("pageerror", (error) => {
    throw error;
  });
  await phone.goto(`http://127.0.0.1:${RELAY}/?table=${code}&game=chess`);
  await phone.getByRole("textbox", { name: "Your name" }).fill("Kai");
  await phone.getByRole("button", { name: `Join table ${code}` }).click();
  await expect(phone.getByRole("region", { name: "Seats" })).toContainText("Kai (you)");
  await expect(phone.getByText(/Host plays: White · 5 min/)).toBeVisible();
  await host.getByRole("button", { name: "Start" }).click();

  await expect(host.getByRole("timer", { name: /Mei \(you\)'s clock 5:00/ })).toBeVisible();
  await expect(phone.getByRole("timer", { name: /Kai \(you\)'s clock 5:00/ })).toBeVisible();
  await chessSquare(host, "e2").click();
  await chessSquare(host, "e4").click();
  await expect(chessSquare(phone, "e4")).toHaveAccessibleName("e4, white pawn");
  // Black's clock runs now, on both devices.
  await expect(phone.getByRole("timer", { name: /Kai \(you\)'s clock 4:5\d/ })).toBeVisible({ timeout: 8_000 });
  await chessSquare(phone, "e7").click();
  await chessSquare(phone, "e5").click();
  await expect(chessSquare(host, "e5")).toHaveAccessibleName("e5, black pawn");
  await expect(host.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect(host.getByRole("button", { name: "Coach" })).toHaveCount(0);

  // A draw offered and accepted.
  await phone.getByRole("button", { name: "Offer a draw" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "Accept the draw" }).click();
  await expect(phone.getByRole("dialog")).toContainText("A draw");
});

const goPoint = (page: Page, name: string) => page.getByRole("group", { name: /Go board/ }).getByRole("button", { name: new RegExp(`^${name},`) });

test("go online: a stone, two passes, the count marked and agreed on both devices", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const code = randomCode();
  const ana = await player(browser, "Ana", "Go");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Go");
  await sitOnline(ben, code);
  await expect(ana.getByRole("region", { name: "Seats" })).toContainText("Ben");
  await ana.getByRole("radiogroup", { name: "Board" }).getByRole("radio", { name: "9×9" }).click();
  await ana.getByRole("button", { name: "Start" }).click();

  await goPoint(ana, "E5").click();
  await expect(goPoint(ben, "E5")).toHaveAccessibleName("E5, black stone");
  await ben.getByRole("button", { name: "Pass" }).click();
  await expect(ana.getByRole("button", { name: "Pass" })).toBeEnabled();
  await ana.getByRole("button", { name: "Pass" }).click();
  await expect(ben.getByRole("button", { name: "Agree to the count" })).toBeVisible();

  // Ben marks the black stone dead; Ana sees the mark. Then both agree.
  await goPoint(ben, "E5").click();
  await expect(goPoint(ana, "E5")).toHaveAccessibleName(/dead/);
  await goPoint(ben, "E5").click();
  await expect(goPoint(ana, "E5")).not.toHaveAccessibleName(/dead/);
  await ana.getByRole("button", { name: "Agree to the count" }).click();
  await expect(ana.getByRole("button", { name: "Waiting for the other player" })).toBeVisible();
  await ben.getByRole("button", { name: "Agree (they have)" }).click();
  await expect(ana.getByRole("dialog")).toContainText("You win!");
  await expect(ben.getByRole("dialog")).toContainText("Ana wins");
});

test("chess on the Wi-Fi: the host's page restarts mid-game, and both come back to the same board", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
  const host = await wifiHost(browser, address);
  await host.goto(baseURL!);
  await openTable(host, "Chess");
  await host.getByRole("radio", { name: "Play Together" }).click();
  await host.getByRole("button", { name: "Start Game" }).click();
  await host.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await host.getByRole("button", { name: "Host a table" }).click();
  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;
  const phone = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  await phone.goto(`http://127.0.0.1:${RELAY}/?table=${code}&game=chess`);
  await phone.getByRole("textbox", { name: "Your name" }).fill("Kai");
  await phone.getByRole("button", { name: `Join table ${code}` }).click();
  await expect(host.getByRole("region", { name: "Seats" })).toContainText("Kai");
  await host.getByRole("button", { name: "Start" }).click();
  await chessSquare(host, "e2").click();
  await chessSquare(host, "e4").click();
  await expect(chessSquare(phone, "e4")).toHaveAccessibleName("e4, white pawn");

  // Android closes the host app in the background; it starts again: the same table, the same game.
  await host.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await host.reload();
  await expect(chessSquare(host, "e4")).toHaveAccessibleName("e4, white pawn", { timeout: 15_000 });
  await expect(host.getByRole("button", { name: "Resign" })).toBeVisible();
  // The phone reconnects by itself (its board waits meanwhile) and plays on.
  await expect(phone.getByText("Reconnecting to the table…")).toHaveCount(0, { timeout: 15_000 });
  await chessSquare(phone, "e7").click();
  await chessSquare(phone, "e5").click();
  await expect(chessSquare(host, "e5")).toHaveAccessibleName("e5, black pawn", { timeout: 15_000 });

  // Now the phone's page restarts: it comes back to its seat too.
  await phone.reload();
  await expect(chessSquare(phone, "e5")).toHaveAccessibleName("e5, black pawn", { timeout: 15_000 });
  await chessSquare(host, "g1").click();
  await chessSquare(host, "f3").click();
  await expect(chessSquare(phone, "f3")).toHaveAccessibleName("f3, white knight");

  // Leaving on purpose forgets the table: a restart then opens the hall.
  await host.getByRole("button", { name: "Leave table" }).click();
  await host.reload();
  await expect(host.getByRole("tab", { name: /^Boards/ })).toBeVisible();
  await expect(host.getByRole("region", { name: "Continue" })).toHaveCount(0);
});

test("backgammon online: the host's dice on both boards, a resignation ends a one-game match, rematch", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers both devices");
  const code = randomCode();
  const ana = await player(browser, "Ana", "Backgammon");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Backgammon");
  await sitOnline(ben, code);
  await expect(ana.getByRole("region", { name: "Seats" })).toContainText("Ben");
  await ana.getByRole("radiogroup", { name: "Match" }).getByRole("radio", { name: "1 game" }).click();
  await expect(ben.getByText(/1 game/)).toBeVisible();
  await ana.getByRole("button", { name: "Start" }).click();

  // The opening roll is the host's: both boards show the same dice and who is to play them.
  const status = (page: Page) => page.getByRole("region", { name: "Play" });
  await expect(status(ana)).toContainText(/[1-6]–[1-6]: 0 of \d played/);
  const text = (await status(ana).innerText()).match(/[1-6]–[1-6]/)![0];
  await expect(status(ben)).toContainText(text);

  await ben.getByRole("navigation", { name: "More" }).getByRole("button", { name: "Resign" }).click();
  await ben.getByRole("dialog").getByRole("button", { name: "Resign" }).click();
  await expect(ana.getByRole("dialog")).toContainText("You win the match");
  await expect(ben.getByRole("dialog")).toContainText("Ana wins the match");
  await ana.getByRole("dialog").getByRole("button", { name: "Rematch" }).click();
  await ben.getByRole("dialog").getByRole("button", { name: "Accept the rematch" }).click();
  await expect(status(ben)).toContainText(/[1-6]–[1-6]: 0 of \d played/);
  await ana.context().close();
  await ben.context().close();
});
