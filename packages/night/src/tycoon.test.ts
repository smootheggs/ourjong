import { describe, expect, it } from "vitest";
import {
  BAY_EDITION,
  BankError,
  bankrupt,
  build,
  buy,
  collectPot,
  editProperty,
  formatMoney,
  moneyInPlay,
  mortgage,
  netWorth,
  nextTurn,
  openBank,
  parseEdition,
  passStart,
  pay,
  payRent,
  payTax,
  rentDue,
  sellHouse,
  standings,
  transfer,
  undo,
  unmortgage,
} from "./tycoon.ts";

const names = ["You", "Mei", "Kai", "Lin"];
const fresh = () => openBank(names);

describe("the Property Tycoon bank", () => {
  it("opens with everyone's starting cash and a full edition", () => {
    const bank = fresh();
    expect(bank.cash).toEqual([1500, 1500, 1500, 1500]);
    expect(BAY_EDITION.properties).toHaveLength(28);
    expect(new Set(BAY_EDITION.properties.map((p) => p.id)).size).toBe(28);
    expect(BAY_EDITION.properties.filter((p) => p.kind === "street").every((p) => p.rent.length === 6 && BAY_EDITION.colours[p.group])).toBe(true);
  });

  it("buys, charges rent, doubles it for a full set and builds evenly", () => {
    let bank = buy(fresh(), 0, "lantern");
    expect(rentDue(bank, "lantern", 2)).toBe(10);
    bank = buy(buy(bank, 0, "jade"), 0, "orchid");
    expect(rentDue(bank, "lantern", 2)).toBe(20); // whole pink set
    expect(rentDue(bank, "lantern", 0)).toBe(0); // your own
    bank = build(bank, "lantern");
    expect(() => build(bank, "lantern")).toThrow(BankError); // evenly
    bank = build(build(bank, "jade"), "orchid");
    bank = build(build(bank, "lantern"), "jade");
    bank = build(bank, "orchid");
    bank = build(build(build(bank, "lantern"), "jade"), "orchid");
    expect(rentDue(bank, "lantern", 2)).toBe(450); // three houses
    const before = bank.cash;
    bank = payRent(bank, "lantern", 2);
    expect(bank.cash[2]).toBe(before[2]! - 450);
    expect(bank.cash[0]).toBe(before[0]! + 450);
    expect(bank.book[bank.book.length - 1]!.text).toBe("Kai paid You rent on Lantern Lane");
  });

  it("works out station and utility rent", () => {
    let bank = buy(buy(fresh(), 1, "st-ferry"), 1, "st-cable");
    expect(rentDue(bank, "st-ferry", 0)).toBe(50);
    bank = buy(bank, 1, "ut-power");
    expect(rentDue(bank, "ut-power", 0, 8)).toBe(32);
    bank = buy(bank, 1, "ut-water");
    expect(rentDue(bank, "ut-water", 0, 8)).toBe(80);
  });

  it("mortgages for half, lifts for half plus 10%, and charges no rent meanwhile", () => {
    let bank = buy(fresh(), 0, "harbour");
    bank = mortgage(bank, "harbour");
    expect(bank.cash[0]).toBe(1500 - 200 + 100);
    expect(rentDue(bank, "harbour", 1)).toBe(0);
    bank = unmortgage(bank, "harbour");
    expect(bank.cash[0]).toBe(1500 - 200 + 100 - 110);
  });

  it("sells houses back for half, evenly", () => {
    let bank = buy(buy(fresh(), 0, "mud"), 0, "cannery");
    bank = build(build(bank, "mud"), "cannery");
    expect(() => mortgage(bank, "mud")).toThrow(BankError);
    bank = sellHouse(bank, "mud");
    expect(() => sellHouse(bank, "mud")).toThrow(BankError);
    expect(bank.cash[0]).toBe(1500 - 120 - 100 + 25);
  });

  it("keeps the pot, Start, payments, trades and undo straight", () => {
    let bank = payTax(fresh(), 1, 75);
    expect(bank.pot).toBe(75);
    bank = passStart(bank, 2);
    bank = pay(bank, 3, 0, 50, "a card");
    bank = collectPot(bank, 3);
    expect(bank.pot).toBe(0);
    expect(bank.cash).toEqual([1550, 1425, 1700, 1525]);
    expect(() => collectPot(bank, 3)).toThrow(BankError);
    bank = buy(bank, 0, "kite");
    bank = transfer(bank, "kite", 1);
    expect(bank.owner.kite).toBe(1);
    bank = undo(undo(bank));
    expect(bank.owner.kite).toBeUndefined();
    expect(bank.cash[0]).toBe(1550);
    expect(bank.book).toHaveLength(4);
  });

  it("never makes or loses money moving it between players and the pot", () => {
    let bank = fresh();
    const start = moneyInPlay(bank);
    bank = pay(bank, 0, 1, 300);
    bank = payTax(bank, 1, 100);
    bank = collectPot(bank, 2);
    expect(moneyInPlay(bank)).toBe(start);
  });

  it("takes a bankrupt player out, handing everything to the creditor", () => {
    let bank = buy(fresh(), 3, "silk");
    bank = { ...bank, cash: bank.cash.map((c, i) => (i === 3 ? 40 : c)) };
    bank = { ...bank, turn: 3 };
    bank = bankrupt(bank, 3, 1);
    expect(bank.out[3]).toBe(true);
    expect(bank.owner.silk).toBe(1);
    expect(bank.cash[1]).toBe(1540);
    expect(bank.turn).toBe(0);
    expect(standings(bank).map((s) => s.seat)).not.toContain(3);
    expect(netWorth(bank, 1)).toBe(1540 + 280);
    expect(nextTurn(bank).turn).toBe(1);
  });

  it("takes the player's own names and prices, and reads them back safely", () => {
    let ed = editProperty(BAY_EDITION, "lantern", { name: "  Union Square ", price: 150, rent: [11, 55, 160, 460, 640, 760] });
    ed = editProperty(ed, "kite", { price: -5 });
    const p = ed.properties.find((q) => q.id === "lantern")!;
    expect(p).toMatchObject({ name: "Union Square", price: 150, rent: [11, 55, 160, 460, 640, 760] });
    expect(ed.properties.find((q) => q.id === "kite")!.price).toBe(0);
    const back = parseEdition(JSON.parse(JSON.stringify({ ...ed, name: "Our board" })));
    expect(back.name).toBe("Our board");
    expect(back.properties.find((q) => q.id === "lantern")!.name).toBe("Union Square");
    expect(parseEdition("junk").properties).toHaveLength(28);
    expect(formatMoney(-1240)).toBe("−$1,240");
  });
});
