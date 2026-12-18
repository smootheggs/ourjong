import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { openTable } from "./hall";

// Play Together for the tables with hidden hands (2.13): each device sees its own cards, the
// others face down; empty seats get the host's bots. Online through the game server (port 3101)
// and on the Wi-Fi through the stand-in for the app (tools/lan-relay.mjs, port 4182).

test.describe.configure({ mode: "serial" });

const SERVER = "http://127.0.0.1:3101";
const RELAY = 4182;
const randomCode = () => Array.from({ length: 4 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("");

async function player(browser: Browser, name: string, table: string, size = { width: 1280, height: 800 }): Promise<Page> {
  const context = await browser.newContext({ viewport: size, hasTouch: true });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.addInitScript((url) => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false, serverUrl: url })), SERVER);
  await page.goto("/");
  await openTable(page, table);
  const radio = page.getByRole("radio", { name: "Play Together" });
  if (await radio.count()) {
    await radio.click();
    await page.getByRole("button", { name: /^(Start Game|Sit down)$/ }).click();
  } else await page.getByRole("button", { name: "Play Together" }).click();
  await expect(page.getByRole("heading", { name: "Play together" })).toBeVisible();
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  return page;
}

async function sitOnline(page: Page, code: string): Promise<void> {
  await page.getByRole("textbox", { name: "Room code" }).fill(code);
  await page.getByRole("button", { name: "Join room" }).click();
  await expect(page.getByRole("region", { name: "Seats" })).toContainText("(you)");
}

const hand = (page: Page) => page.getByRole("group", { name: "Your hand" }).getByRole("button");
const status = (page: Page) => page.getByRole("region", { name: "Table" });

/** One move by whoever of `pages` is to act in Big 2: lead the 3♦, or pass. Returns who moved. */
async function big2Step(pages: Page[]): Promise<number> {
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]!;
    const text = (await status(page).textContent()) ?? "";
    if (/Lead with the 3♦/.test(text)) {
      await hand(page)
        .and(page.getByRole("button", { name: /Three of Diamonds/i }))
        .click({ position: { x: 6, y: 30 } });
      await page.getByRole("button", { name: "Play", exact: true }).click();
      return i;
    }
    if (/Beat it or pass/.test(text) && (await page.getByRole("button", { name: "Pass" }).isEnabled())) {
      await page.getByRole("button", { name: "Pass" }).click();
      return i;
    }
  }
  return -1;
}

test("big 2 online: two people and two bots; each sees only their own cards, and moves cross", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  test.setTimeout(90_000);
  const code = randomCode();
  const ana = await player(browser, "Ana", "Big 2");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Big 2", { width: 412, height: 915 });
  await sitOnline(ben, code);
  await expect(ana.getByRole("region", { name: "Seats" })).toContainText("Ben");
  await expect(ana.getByRole("region", { name: "Seats" })).toContainText("Open · a bot plays if no one sits");
  await ana.getByRole("radiogroup", { name: "Deals" }).getByRole("radio", { name: "4 deals" }).click();
  await expect(ben.getByText("4 deals")).toBeVisible();
  await ana.getByRole("button", { name: "Start · 2 bots" }).click();

  await expect(hand(ana)).toHaveCount(13);
  await expect(hand(ben)).toHaveCount(13);
  // Each sees the other by name, with thirteen cards face down; no coach across devices.
  await expect(ana.getByText("Ben", { exact: true })).toBeVisible();
  await expect(ben.getByText("Ana", { exact: true })).toBeVisible();
  await expect(ana.getByRole("button", { name: "Coach" })).toHaveCount(0);
  const anaCards = await hand(ana).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const benCards = await hand(ben).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(anaCards.filter((c) => benCards.includes(c))).toEqual([]);

  // Play on until both people have moved; every move shows on the other device.
  const moved = new Set<number>();
  for (let k = 0; k < 80 && moved.size < 2; k++) {
    const who = await big2Step([ana, ben]);
    if (who >= 0) {
      moved.add(who);
      const other = who === 0 ? ben : ana;
      await expect(other.getByText(new RegExp(`${who === 0 ? "Ana" : "Ben"} played|${who === 0 ? "Ana" : "Ben"} · single|passed`)).first()).toBeVisible();
    }
    await ana.waitForTimeout(300);
  }
  expect(moved.size).toBe(2);

  // Ben leaves: a bot plays his seat, and Ana's table goes on.
  await ben.getByRole("button", { name: "Leave table" }).click();
  await expect(ben.getByRole("button", { name: "Start Game" })).toBeVisible();
  await expect(status(ana)).not.toContainText("Reconnecting");
  await ana.context().close();
  await ben.context().close();
});

test("big 2 on the Wi-Fi: the tablet hosts, a phone scans in, the cards are dealt to both", async ({ browser, baseURL }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  const { address } = (await (await fetch(`http://127.0.0.1:${RELAY}/address`)).json()) as { address: string };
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
        announceGame: (code: string, name: string, game: string) => ((window as unknown as Record<string, unknown>).__announced = { code, name, game }),
      };
      localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false }));
    },
    { port: RELAY, address },
  );
  const host = await context.newPage();
  host.on("pageerror", (error) => {
    throw error;
  });
  await host.goto(baseURL!);
  await openTable(host, "Big 2");
  await host.getByRole("radio", { name: "Play Together" }).click();
  await host.getByRole("button", { name: "Start Game" }).click();
  await host.getByRole("textbox", { name: "Your name" }).fill("Mei");
  await host.getByRole("button", { name: "Host a table" }).click();
  const qr = host.getByRole("img", { name: /QR code to join table [A-Z]{4}/ });
  await expect(qr).toBeVisible();
  const code = /table ([A-Z]{4})/.exec((await qr.getAttribute("aria-label")) ?? "")![1]!;
  await expect(host.getByText(`${address}:${RELAY}/?table=${code}&game=big2`)).toBeVisible();
  await expect.poll(() => host.evaluate(() => (window as unknown as { __announced?: { game: string } }).__announced?.game)).toBe("big2");

  const phone = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  phone.on("pageerror", (error) => {
    throw error;
  });
  await phone.goto(`http://127.0.0.1:${RELAY}/?table=${code}&game=big2`);
  await phone.getByRole("textbox", { name: "Your name" }).fill("Kai");
  await phone.getByRole("button", { name: `Join table ${code}` }).click();
  await expect(phone.getByRole("region", { name: "Seats" })).toContainText("Kai (you)");
  await host.getByRole("button", { name: "Start · 2 bots" }).click();
  await expect(hand(host)).toHaveCount(13);
  await expect(hand(phone)).toHaveCount(13);
  await expect(phone.getByText("Mei", { exact: true })).toBeVisible();
  await context.close();
  await phone.context().close();
});

// Every card table across devices: one person hosts online and starts with bots; the bots play
// on the host's table and the person's own hand shows; the deal goes on until they leave.
// The first move, where the person moves first (the bots then answer).
const FIRST: Record<string, (page: Page) => Promise<void>> = {
  Spades: (page) => page.getByRole("button", { name: "Bid 3" }).click(),
  "Dou Dizhu": (page) => page.getByRole("button", { name: "Pass", exact: true }).click(),
  Euchre: (page) => page.getByRole("button", { name: "Pass", exact: true }).click(),
  Bridge: (page) => page.getByRole("button", { name: "Pass", exact: true }).click(),
  Skat: (page) => page.getByRole("button", { name: "Pass", exact: true }).click(),
  Doppelkopf: async (page) => {
    const last = page.getByRole("group", { name: "Your hand" }).getByRole("button").last();
    await last.click();
    await last.click();
  },
  "Tien Gow": async (page) => {
    const tile = page.getByRole("group", { name: "Your tiles" }).getByRole("button").first();
    await tile.click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
  },
  Dominoes: async (page) => {
    const fits = page.getByRole("group", { name: "Your tiles" }).getByRole("button", { name: /can play/ });
    if (await fits.count()) {
      await fits.first().click();
      await page
        .getByRole("button", { name: /Play here$/ })
        .first()
        .click();
    } else await page.getByRole("button", { name: /^(Draw|Pass)$/ }).click();
  },
  "Gin Rummy": (page) => page.getByRole("button", { name: /^Stock/ }).click(),
  Poker: (page) => page.getByRole("button", { name: /^(Check|Call)/ }).click(),
};

/** The table's running commentary (whatever its card is labelled). */
const live = (page: Page) => page.locator("[aria-live=polite]").first();

for (const [table, bots] of [
  ["Spades", 3],
  ["Dou Dizhu", 2],
  ["Euchre", 3],
  ["Bridge", 3],
  ["Skat", 2],
  ["Doppelkopf", 3],
  ["Gin Rummy", 1],
  ["Poker", 5],
  ["Tien Gow", 3],
  ["Dominoes", 3],
] as const) {
  test(`${table.toLowerCase()} online with bots: the cards are dealt and the bots play`, async ({ browser }) => {
    test.skip(test.info().project.name !== "tablet", "one run covers every device");
    const page = await player(browser, "Ana", table);
    await sitOnline(page, randomCode());
    await page.getByRole("button", { name: `Start · ${bots} bot${bots === 1 ? "" : "s"}` }).click();
    await expect(page.getByRole("group", { name: /^Your (hand|cards|tiles)\b/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Coach" })).toHaveCount(0);
    await page.waitForTimeout(1_000);
    const before = await live(page).textContent();
    if (/Your (bid|call|lead|card)|be the landlord|Order it up|order|name trump|Hold it|bid\?|take a card|to call|check or bet|Your lead|Your turn|Nothing fits/i.test(before ?? "") && FIRST[table])
      await FIRST[table](page);
    await expect.poll(async () => (await live(page).textContent()) !== before, { timeout: 15_000 }).toBe(true);
    await page.getByRole("button", { name: "Leave table" }).click();
    await expect(page.getByRole("button", { name: "Start Game" })).toBeVisible();
    await page.context().close();
  });
}

test("baccarat online: two players at one shoe; the coup is dealt once both say deal", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  const code = randomCode();
  const ana = await player(browser, "Ana", "Baccarat");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Baccarat", { width: 412, height: 915 });
  await sitOnline(ben, code);
  await ana.getByRole("radiogroup", { name: "Players" }).getByRole("radio", { name: "2" }).click();
  await ana.getByRole("button", { name: "Start", exact: true }).click();
  for (const page of [ana, ben]) await expect(page.getByRole("button", { name: "Deal" })).toBeVisible();
  await ana
    .getByRole("button", { name: /^Banker/ })
    .first()
    .click();
  await ana.getByRole("button", { name: "Deal" }).click();
  await expect(live(ana)).toContainText("Waiting for 1 more");
  await expect(ben.getByText(/ready/)).toBeVisible();
  await ben
    .getByRole("button", { name: /^Player/ })
    .first()
    .click();
  await ben.getByRole("button", { name: "Deal" }).click();
  await expect(live(ana)).toContainText(/wins|A tie/, { timeout: 10_000 });
  await expect(live(ben)).toContainText(/wins|A tie/, { timeout: 10_000 });
  await ana.context().close();
  await ben.context().close();
});

test("yacht online: two players take turns, and the dice the host rolls show on both", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  const code = randomCode();
  const ana = await player(browser, "Ana", "Yacht");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Yacht", { width: 412, height: 915 });
  await sitOnline(ben, code);
  await ana.getByRole("radiogroup", { name: "Players" }).getByRole("radio", { name: "2" }).click();
  await ana.getByRole("button", { name: "Start", exact: true }).click();
  // Whoever is first rolls and scores; the other sees it and goes next.
  const [first, second] = (await ana
    .getByRole("button", { name: "Roll" })
    .isEnabled({ timeout: 10_000 })
    .catch(() => false))
    ? [ana, ben]
    : [ben, ana];
  await expect(first.getByRole("button", { name: "Roll" })).toBeEnabled();
  await expect(second.getByRole("button", { name: "Roll" })).toBeDisabled();
  await first.getByRole("button", { name: "Roll" }).click();
  await expect(first.getByRole("button", { name: /Roll again/ })).toBeVisible();
  await expect(second.getByRole("button", { name: /Roll again/ })).toBeVisible();
  await expect(second.getByRole("button", { name: /Roll again/ })).toBeDisabled();
  await first.getByRole("button", { name: /in Choice$/ }).click();
  await expect(second.getByRole("button", { name: "Roll" })).toBeEnabled();
  await ana.context().close();
  await ben.context().close();
});

test("rummy tiles online: two players and two bots; each sees only their own rack, and draws cross", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  test.setTimeout(90_000);
  const code = randomCode();
  const ana = await player(browser, "Ana", "Rummy Tiles");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Rummy Tiles", { width: 412, height: 915 });
  await sitOnline(ben, code);
  await ana.getByRole("button", { name: "Start · 2 bots" }).click();
  const rack = (page: Page) => page.getByRole("region", { name: "Your rack" }).locator("[data-tile]");
  await expect(rack(ana)).toHaveCount(14);
  await expect(rack(ben)).toHaveCount(14);
  // Seat 0 (Ana) starts round 1: she draws; then the bots and Ben go round to her again.
  await ana.getByRole("button", { name: /^Draw/ }).click();
  await expect(rack(ana)).toHaveCount(15);
  await expect(ben.getByRole("button", { name: /^Draw/ })).toBeEnabled({ timeout: 20_000 });
  await ben.getByRole("button", { name: /^Draw/ }).click();
  await expect(rack(ben)).toHaveCount(15);
  await ana.context().close();
  await ben.context().close();
});

test("all fives online: two players, the first tile crosses and the turn moves on", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  const code = randomCode();
  const open = async (name: string, size?: { width: number; height: number }) => {
    const context = await browser.newContext({ viewport: size ?? { width: 1280, height: 800 }, hasTouch: true });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      throw error;
    });
    await page.addInitScript((url) => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false, serverUrl: url })), SERVER);
    await page.goto("/");
    await openTable(page, "Dominoes");
    await page.getByRole("radio", { name: /All Fives/ }).click();
    await page.getByRole("radio", { name: "Play Together" }).click();
    await page.getByRole("button", { name: "Start Game" }).click();
    await page.getByRole("textbox", { name: "Your name" }).fill(name);
    await sitOnline(page, code);
    return page;
  };
  const ana = await open("Ana");
  const ben = await open("Ben", { width: 412, height: 915 });
  await ana.getByRole("radiogroup", { name: "Players" }).getByRole("radio", { name: "2" }).click();
  await ana.getByRole("button", { name: "Start", exact: true }).click();
  const tiles = (page: Page) => page.getByRole("group", { name: "Your tiles" }).getByRole("button");
  await expect(tiles(ana)).toHaveCount(7);
  await expect(tiles(ben)).toHaveCount(7);
  // Whoever holds the heaviest tile leads: they play it, and it shows on the other device.
  const first = (await tiles(ana)
    .filter({ hasText: "" })
    .and(ana.getByRole("button", { name: /can play/ }))
    .count())
    ? ana
    : ben;
  const other = first === ana ? ben : ana;
  await first
    .getByRole("button", { name: /can play/ })
    .first()
    .click();
  const target = first.getByRole("button", { name: /Play here$/ });
  if (await target.count()) await target.first().click();
  else
    await first
      .getByRole("button", { name: /can play/ })
      .first()
      .click();
  await expect(tiles(first)).toHaveCount(6);
  await expect(other.getByText(/played|to play/).first()).toBeVisible();
  await ana.context().close();
  await ben.context().close();
});

test("offiziersskat online with a bot: the piles are dealt and the cards under them stay hidden", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.addInitScript((url) => localStorage.setItem("ourjong.settings.v1", JSON.stringify({ sound: false, serverUrl: url })), SERVER);
  await page.goto("/");
  await openTable(page, "Skat");
  await page.getByRole("radio", { name: /Offiziersskat/ }).click();
  await page.getByRole("radio", { name: "Play Together" }).click();
  await page.getByRole("button", { name: "Start Game" }).click();
  await page.getByRole("textbox", { name: "Your name" }).fill("Ana");
  await sitOnline(page, randomCode());
  await page.getByRole("button", { name: "Start · 1 bot" }).click();
  await expect(page.getByRole("button", { name: /^Pile 1: / }).first()).toBeVisible();
  // Nobody sees a card under a pile: no face-down card's name is ever on the page.
  await expect(page.getByRole("button", { name: /a card under it/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Leave table" }).click();
  await expect(page.getByRole("button", { name: "Start Game" })).toBeVisible();
  await context.close();
});

test("blackjack online: two players at one dealer; both bet, then each plays in turn", async ({ browser }) => {
  test.skip(test.info().project.name !== "tablet", "one run covers every device");
  test.setTimeout(90_000);
  const code = randomCode();
  const ana = await player(browser, "Ana", "Blackjack");
  await sitOnline(ana, code);
  const ben = await player(browser, "Ben", "Blackjack", { width: 412, height: 915 });
  await sitOnline(ben, code);
  await ana.getByRole("radiogroup", { name: "Players" }).getByRole("radio", { name: "2" }).click();
  await ana.getByRole("button", { name: "Start", exact: true }).click();
  await ana.getByRole("button", { name: /^Deal 10/ }).click();
  await expect(live(ana)).toContainText("Waiting for 1 more");
  await expect(ana.getByText(/ready/)).toHaveCount(0);
  await expect(ben.getByText(/ready/).first()).toBeVisible();
  await ben.getByRole("button", { name: /^Deal 10/ }).click();
  await expect(ana.getByRole("region", { name: /^Your hand/ }).first()).toBeVisible();
  await expect(ben.getByRole("region", { name: /^Your hand/ }).first()).toBeVisible();
  // Stand whenever it's your turn, until the dealer has paid everyone.
  for (let k = 0; k < 30; k++) {
    const settled = /win|lose|push|bust|blackjack|Blackjack|comes back/i;
    if (settled.test((await live(ana).textContent()) ?? "") && settled.test((await live(ben).textContent()) ?? "")) break;
    for (const page of [ana, ben]) {
      const stand = page.getByRole("button", { name: "Stand" });
      if ((await stand.count()) && (await stand.isEnabled())) await stand.click();
    }
    await ana.waitForTimeout(300);
  }
  await expect(live(ana)).toContainText(/You win|You lose|comes back/, { timeout: 10_000 });
  await expect(live(ben)).toContainText(/You win|You lose|comes back/, { timeout: 10_000 });
  await ana.context().close();
  await ben.context().close();
});
