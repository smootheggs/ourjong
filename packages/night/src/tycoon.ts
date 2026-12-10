/**
 * Property Tycoon bank: the banker for a property-trading board game played on a real board.
 * It moves no pieces. It holds everyone's cash, who owns what, houses, mortgages and the middle
 * pot, works out rent, and keeps a book of every dollar with undo.
 *
 * The edition (names, prices, rents) is data: Ourjong ships a generic "Bay edition" with names
 * of its own, and players can retype names and prices to match the board they own.
 */

/* ---------- The edition ---------- */

export type PropertyKind = "street" | "station" | "utility";

export interface Property {
  readonly id: string;
  readonly name: string;
  readonly kind: PropertyKind;
  /** Colour group for streets; "station" or "utility" otherwise. */
  readonly group: string;
  readonly price: number;
  /** Streets: rent bare, with 1–4 houses, and with a hotel (6 numbers). */
  readonly rent: readonly number[];
  /** Streets: what one house (or the hotel) costs. */
  readonly houseCost: number;
}

export interface Edition {
  readonly name: string;
  readonly properties: readonly Property[];
  /** Colour of each street group, for the swatches. */
  readonly colours: Readonly<Record<string, string>>;
}

/** Station rent by how many stations the owner holds (1–4). */
export const STATION_RENT = [25, 50, 100, 200] as const;
/** Utility rent: the dice total times 4, or 10 when one owner holds both. */
export const UTILITY_TIMES = [4, 10] as const;
export const HOTEL = 5;

const street = (id: string, name: string, group: string, price: number, houseCost: number, rent: number[]): Property => ({ id, name, kind: "street", group, price, rent, houseCost });

/** Ourjong's own edition: a waterfront city with made-up names, priced like the classic board. */
export const BAY_EDITION: Edition = {
  name: "Bay edition",
  colours: { brown: "#8b5a3c", sky: "#7ec8f2", pink: "#e86a9a", orange: "#e8873a", red: "#d64545", yellow: "#e8c33a", green: "#4caf7a", navy: "#2f4fa8" },
  properties: [
    street("mud", "Mudflat Road", "brown", 60, 50, [2, 10, 30, 90, 160, 250]),
    street("cannery", "Cannery Row", "brown", 60, 50, [4, 20, 60, 180, 320, 450]),
    { id: "st-ferry", name: "Ferry Terminal", kind: "station", group: "station", price: 200, rent: [], houseCost: 0 },
    street("kite", "Kite Hill", "sky", 100, 50, [6, 30, 90, 270, 400, 550]),
    street("fog", "Fog Lane", "sky", 100, 50, [6, 30, 90, 270, 400, 550]),
    street("pier", "Pier Street", "sky", 120, 50, [8, 40, 100, 300, 450, 600]),
    street("lantern", "Lantern Lane", "pink", 140, 100, [10, 50, 150, 450, 625, 750]),
    { id: "ut-power", name: "Tide Power", kind: "utility", group: "utility", price: 150, rent: [], houseCost: 0 },
    street("jade", "Jade Avenue", "pink", 140, 100, [10, 50, 150, 450, 625, 750]),
    street("orchid", "Orchid Court", "pink", 160, 100, [12, 60, 180, 500, 700, 900]),
    { id: "st-cable", name: "Cable Car Barn", kind: "station", group: "station", price: 200, rent: [], houseCost: 0 },
    street("vine", "Vineyard Way", "orange", 180, 100, [14, 70, 200, 550, 750, 950]),
    street("sunset", "Sunset Drive", "orange", 180, 100, [14, 70, 200, 550, 750, 950]),
    street("harbour", "Harbour Row", "orange", 200, 100, [16, 80, 220, 600, 800, 1000]),
    street("cedar", "Cedar Strand", "red", 220, 150, [18, 90, 250, 700, 875, 1050]),
    street("lighthouse", "Lighthouse Point", "red", 220, 150, [18, 90, 250, 700, 875, 1050]),
    street("bridge", "Bridgeview Road", "red", 240, 150, [20, 100, 300, 750, 925, 1100]),
    { id: "st-rail", name: "Union Rail Depot", kind: "station", group: "station", price: 200, rent: [], houseCost: 0 },
    street("tea", "Teahouse Square", "yellow", 260, 150, [22, 110, 330, 800, 975, 1150]),
    street("market", "Market Street", "yellow", 260, 150, [22, 110, 330, 800, 975, 1150]),
    { id: "ut-water", name: "Reservoir Water", kind: "utility", group: "utility", price: 150, rent: [], houseCost: 0 },
    street("silk", "Silk Road", "yellow", 280, 150, [24, 120, 360, 850, 1025, 1200]),
    street("redwood", "Redwood Grove", "green", 300, 200, [26, 130, 390, 900, 1100, 1275]),
    street("summit", "Summit Terrace", "green", 300, 200, [26, 130, 390, 900, 1100, 1275]),
    street("observatory", "Observatory Rise", "green", 320, 200, [28, 150, 450, 1000, 1200, 1400]),
    { id: "st-air", name: "Bayside Airfield", kind: "station", group: "station", price: 200, rent: [], houseCost: 0 },
    street("crown", "Crown Heights", "navy", 350, 200, [35, 175, 500, 1100, 1300, 1500]),
    street("goldgate", "Golden Gate Park", "navy", 400, 200, [50, 200, 600, 1400, 1700, 2000]),
  ],
};

/** Retypes one property's name, price or rents (as the player's own board has them). */
export function editProperty(edition: Edition, id: string, patch: Partial<Pick<Property, "name" | "price" | "rent" | "houseCost">>): Edition {
  const clean = (n: number) => Math.max(0, Math.min(100000, Math.round(Number.isFinite(n) ? n : 0)));
  return {
    ...edition,
    properties: edition.properties.map((p) =>
      p.id !== id
        ? p
        : {
            ...p,
            ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 28) || p.name } : {}),
            ...(patch.price !== undefined ? { price: clean(patch.price) } : {}),
            ...(patch.houseCost !== undefined ? { houseCost: clean(patch.houseCost) } : {}),
            ...(patch.rent !== undefined && p.kind === "street" ? { rent: p.rent.map((r, i) => clean(patch.rent![i] ?? r)) } : {}),
          },
    ),
  };
}

/** An edition read back from storage, falling back to the Bay edition for anything odd. */
export function parseEdition(raw: unknown): Edition {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const saved = Array.isArray(o.properties) ? (o.properties as unknown[]) : [];
  let edition: Edition = { ...BAY_EDITION, name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 32) : BAY_EDITION.name };
  for (const item of saved) {
    if (typeof item !== "object" || item === null) continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== "string" || !edition.properties.some((q) => q.id === p.id)) continue;
    edition = editProperty(edition, p.id, {
      name: typeof p.name === "string" ? p.name : undefined,
      price: typeof p.price === "number" ? p.price : undefined,
      houseCost: typeof p.houseCost === "number" ? p.houseCost : undefined,
      rent: Array.isArray(p.rent) && p.rent.every((r) => typeof r === "number") ? (p.rent as number[]) : undefined,
    });
  }
  return edition;
}

/* ---------- The bank ---------- */

export interface BankRules {
  readonly startingCash: number;
  /** Paid for passing Start. */
  readonly salary: number;
  /** House rule: taxes and fines go to a middle pot that the next player on the free corner takes. */
  readonly pot: boolean;
}

export const DEFAULT_RULES: BankRules = { startingCash: 1500, salary: 200, pot: true };

export interface BankEntry {
  readonly text: string;
  /** The cash change for each player (and the pot), for the book's +/− column. */
  readonly amount: number;
}

export interface Bank {
  readonly edition: Edition;
  readonly rules: BankRules;
  readonly names: readonly string[];
  readonly cash: readonly number[];
  readonly out: readonly boolean[];
  /** Property id → owner's seat. */
  readonly owner: Readonly<Record<string, number>>;
  /** Property id → houses, 5 meaning a hotel. */
  readonly houses: Readonly<Record<string, number>>;
  readonly mortgaged: Readonly<Record<string, boolean>>;
  readonly pot: number;
  readonly turn: number;
  readonly book: readonly BankEntry[];
  /** Earlier states, newest last, for undo. */
  readonly past: readonly Omit<Bank, "past">[];
}

export class BankError extends Error {}

const MAX_UNDO = 200;

export function openBank(names: readonly string[], edition: Edition = BAY_EDITION, rules: BankRules = DEFAULT_RULES): Bank {
  return {
    edition,
    rules,
    names: names.slice(),
    cash: names.map(() => rules.startingCash),
    out: names.map(() => false),
    owner: {},
    houses: {},
    mortgaged: {},
    pot: 0,
    turn: 0,
    book: [],
    past: [],
  };
}

const money = (n: number) => `$${Math.abs(n).toLocaleString("en-US")}`;
export const formatMoney = (n: number) => (n < 0 ? `−${money(n)}` : money(n));

function prop(bank: Bank, id: string): Property {
  const p = bank.edition.properties.find((q) => q.id === id);
  if (!p) throw new BankError(`No property ${id}`);
  return p;
}

/** Applies a change, logging it and remembering the state before it for undo. */
function commit(bank: Bank, next: Partial<Omit<Bank, "past" | "book">>, entry: BankEntry): Bank {
  const { past: _past, ...before } = bank;
  return { ...bank, ...next, book: [...bank.book, entry], past: [...bank.past, before].slice(-MAX_UNDO) };
}

const addCash = (cash: readonly number[], seat: number, amount: number) => cash.map((c, i) => (i === seat ? c + amount : c));

/** Takes back the last change. */
export function undo(bank: Bank): Bank {
  const before = bank.past[bank.past.length - 1];
  return before ? { ...before, past: bank.past.slice(0, -1) } : bank;
}

export const nextTurn = (bank: Bank): Bank => {
  let t = bank.turn;
  for (let i = 0; i < bank.names.length; i++) {
    t = (t + 1) % bank.names.length;
    if (!bank.out[t]) break;
  }
  return { ...bank, turn: t };
};

export type Party = number | "bank" | "pot";

/** Any payment: between players, the bank and the pot. */
export function pay(bank: Bank, from: Party, to: Party, amount: number, why = ""): Bank {
  const a = Math.round(amount);
  if (!(a > 0)) throw new BankError("Enter an amount");
  if (from === to) throw new BankError("Pick two different sides");
  let cash = bank.cash;
  let pot = bank.pot;
  if (typeof from === "number") cash = addCash(cash, from, -a);
  if (typeof to === "number") cash = addCash(cash, to, a);
  if (from === "pot") {
    if (a > pot) throw new BankError("The pot doesn't hold that much");
    pot -= a;
  }
  if (to === "pot") pot += a;
  const who = (p: Party) => (p === "bank" ? "the bank" : p === "pot" ? "the pot" : bank.names[p]!);
  const text = `${who(from)} paid ${who(to)}${why ? ` (${why})` : ""}`.replace(/^the /, "The ");
  const sign = typeof to === "number" && typeof from !== "number" ? a : typeof from === "number" && typeof to !== "number" ? -a : a;
  return commit(bank, { cash, pot }, { text, amount: sign });
}

export function passStart(bank: Bank, seat: number): Bank {
  return commit(bank, { cash: addCash(bank.cash, seat, bank.rules.salary) }, { text: `${bank.names[seat]} passed Start`, amount: bank.rules.salary });
}

/** Taxes and fines: into the middle pot when that house rule is on, else to the bank. */
export function payTax(bank: Bank, seat: number, amount: number, why = "tax"): Bank {
  const a = Math.round(amount);
  if (!(a > 0)) throw new BankError("Enter an amount");
  const cash = addCash(bank.cash, seat, -a);
  return bank.rules.pot
    ? commit(bank, { cash, pot: bank.pot + a }, { text: `${bank.names[seat]} paid ${why} into the pot`, amount: -a })
    : commit(bank, { cash }, { text: `${bank.names[seat]} paid ${why}`, amount: -a });
}

export function collectPot(bank: Bank, seat: number): Bank {
  if (bank.pot <= 0) throw new BankError("The pot is empty");
  return commit(bank, { cash: addCash(bank.cash, seat, bank.pot), pot: 0 }, { text: `${bank.names[seat]} took the middle pot`, amount: bank.pot });
}

/** Buys an unowned property from the bank, at its price or (after an auction) at the winning bid. */
export function buy(bank: Bank, seat: number, id: string, price?: number): Bank {
  const p = prop(bank, id);
  if (bank.owner[id] !== undefined) throw new BankError(`${p.name} is already owned`);
  const cost = Math.round(price ?? p.price);
  if (cost < 0) throw new BankError("Enter a price");
  return commit(
    bank,
    { cash: addCash(bank.cash, seat, -cost), owner: { ...bank.owner, [id]: seat } },
    { text: `${bank.names[seat]} bought ${p.name}${price !== undefined ? " at auction" : ""}`, amount: -cost },
  );
}

/** Every property of a group, and whether one seat holds them all. */
const groupOf = (bank: Bank, group: string) => bank.edition.properties.filter((p) => p.group === group);
export const ownsGroup = (bank: Bank, seat: number, group: string) => groupOf(bank, group).every((p) => bank.owner[p.id] === seat);

/** The rent due on landing, or 0 (unowned, mortgaged, or your own). `dice` is needed for utilities. */
export function rentDue(bank: Bank, id: string, lander: number, dice = 7): number {
  const p = prop(bank, id);
  const owner = bank.owner[id];
  if (owner === undefined || owner === lander || bank.mortgaged[id] || bank.out[owner]) return 0;
  if (p.kind === "station") {
    const held = groupOf(bank, "station").filter((q) => bank.owner[q.id] === owner).length;
    return STATION_RENT[Math.max(0, Math.min(3, held - 1))]!;
  }
  if (p.kind === "utility") {
    const both = ownsGroup(bank, owner, "utility");
    return dice * UTILITY_TIMES[both ? 1 : 0];
  }
  const houses = bank.houses[id] ?? 0;
  if (houses > 0) return p.rent[houses]!;
  // A whole colour set, none of it mortgaged, doubles the bare rent.
  const full = ownsGroup(bank, owner, p.group) && !groupOf(bank, p.group).some((q) => bank.mortgaged[q.id]);
  return p.rent[0]! * (full ? 2 : 1);
}

/** Which rent line applies now, for the title deed: 0 bare … 5 hotel. */
export const rentLevel = (bank: Bank, id: string) => bank.houses[id] ?? 0;

export function payRent(bank: Bank, id: string, lander: number, dice = 7): Bank {
  const owner = bank.owner[id];
  const due = rentDue(bank, id, lander, dice);
  if (owner === undefined || due === 0) throw new BankError("No rent is due here");
  const p = prop(bank, id);
  return commit(
    bank,
    { cash: addCash(addCash(bank.cash, lander, -due), owner, due) },
    { text: `${bank.names[lander]} paid ${bank.names[owner]} rent on ${p.name}`, amount: -due },
  );
}

/** Builds one house (or the hotel) on a street, from the bank. Needs the whole colour set, unmortgaged, built evenly. */
export function build(bank: Bank, id: string): Bank {
  const p = prop(bank, id);
  const owner = bank.owner[id];
  if (p.kind !== "street" || owner === undefined) throw new BankError("Houses go on owned streets");
  if (!ownsGroup(bank, owner, p.group)) throw new BankError("Own the whole colour set first");
  const set = groupOf(bank, p.group);
  if (set.some((q) => bank.mortgaged[q.id])) throw new BankError("Lift the mortgages in this set first");
  const here = bank.houses[id] ?? 0;
  if (here >= HOTEL) throw new BankError("It already has a hotel");
  if (set.some((q) => (bank.houses[q.id] ?? 0) < here)) throw new BankError("Build evenly across the set");
  const n = here + 1;
  return commit(
    bank,
    { cash: addCash(bank.cash, owner, -p.houseCost), houses: { ...bank.houses, [id]: n } },
    { text: `${bank.names[owner]} built ${n === HOTEL ? "a hotel" : `house ${n}`} on ${p.name}`, amount: -p.houseCost },
  );
}

/** Sells one house (or the hotel) back to the bank for half its cost. */
export function sellHouse(bank: Bank, id: string): Bank {
  const p = prop(bank, id);
  const owner = bank.owner[id];
  const here = bank.houses[id] ?? 0;
  if (owner === undefined || here === 0) throw new BankError("No houses to sell");
  if (groupOf(bank, p.group).some((q) => (bank.houses[q.id] ?? 0) > here)) throw new BankError("Sell evenly across the set");
  const back = Math.floor(p.houseCost / 2);
  return commit(
    bank,
    { cash: addCash(bank.cash, owner, back), houses: { ...bank.houses, [id]: here - 1 } },
    { text: `${bank.names[owner]} sold ${here === HOTEL ? "the hotel" : "a house"} on ${p.name}`, amount: back },
  );
}

export const mortgageValue = (p: Property) => Math.floor(p.price / 2);
/** Lifting a mortgage costs its value plus 10%. */
export const unmortgageCost = (p: Property) => Math.ceil((mortgageValue(p) * 11) / 10);

export function mortgage(bank: Bank, id: string): Bank {
  const p = prop(bank, id);
  const owner = bank.owner[id];
  if (owner === undefined) throw new BankError("Only owned property can be mortgaged");
  if (bank.mortgaged[id]) throw new BankError("Already mortgaged");
  if (groupOf(bank, p.group).some((q) => (bank.houses[q.id] ?? 0) > 0) && p.kind === "street") throw new BankError("Sell the set's houses first");
  return commit(
    bank,
    { cash: addCash(bank.cash, owner, mortgageValue(p)), mortgaged: { ...bank.mortgaged, [id]: true } },
    { text: `${bank.names[owner]} mortgaged ${p.name}`, amount: mortgageValue(p) },
  );
}

export function unmortgage(bank: Bank, id: string): Bank {
  const p = prop(bank, id);
  const owner = bank.owner[id];
  if (owner === undefined || !bank.mortgaged[id]) throw new BankError("Not mortgaged");
  const cost = unmortgageCost(p);
  const mortgaged = { ...bank.mortgaged };
  delete mortgaged[id];
  return commit(bank, { cash: addCash(bank.cash, owner, -cost), mortgaged }, { text: `${bank.names[owner]} lifted the mortgage on ${p.name}`, amount: -cost });
}

/** Hands a property to another player (a trade); any cash goes with `pay`. Houses must be sold first. */
export function transfer(bank: Bank, id: string, to: number): Bank {
  const p = prop(bank, id);
  const from = bank.owner[id];
  if (from === undefined || from === to) throw new BankError("Pick another player");
  if (groupOf(bank, p.group).some((q) => (bank.houses[q.id] ?? 0) > 0) && p.kind === "street") throw new BankError("Sell the set's houses first");
  return commit(bank, { owner: { ...bank.owner, [id]: to } }, { text: `${bank.names[from]} traded ${p.name} to ${bank.names[to]}`, amount: 0 });
}

/**
 * A player can't pay and is out. Their property goes to the creditor (or back to the bank,
 * houses and mortgages cleared), and their cash goes to the creditor.
 */
export function bankrupt(bank: Bank, seat: number, creditor: number | "bank"): Bank {
  const owner = { ...bank.owner };
  const houses = { ...bank.houses };
  const mortgaged = { ...bank.mortgaged };
  for (const [id, s] of Object.entries(bank.owner)) {
    if (s !== seat) continue;
    delete houses[id];
    if (creditor === "bank") {
      delete owner[id];
      delete mortgaged[id];
    } else owner[id] = creditor;
  }
  const left = Math.max(0, bank.cash[seat]!);
  let cash = bank.cash.map((c, i) => (i === seat ? 0 : c));
  if (creditor !== "bank") cash = addCash(cash, creditor, left);
  const out = bank.out.map((o, i) => o || i === seat);
  const to = creditor === "bank" ? "the bank" : bank.names[creditor]!;
  const next = commit(bank, { cash, out, owner, houses, mortgaged }, { text: `${bank.names[seat]} went bankrupt to ${to}`, amount: 0 });
  return next.turn === seat ? nextTurn(next) : next;
}

/** What a player is worth: cash, property at price (half if mortgaged) and houses at cost. */
export function netWorth(bank: Bank, seat: number): number {
  let total = bank.cash[seat]!;
  for (const p of bank.edition.properties) {
    if (bank.owner[p.id] !== seat) continue;
    total += bank.mortgaged[p.id] ? mortgageValue(p) : p.price;
    total += (bank.houses[p.id] ?? 0) * p.houseCost;
  }
  return total;
}

/** Players still in, richest first. */
export function standings(bank: Bank): { seat: number; worth: number }[] {
  return bank.names
    .map((_, seat) => ({ seat, worth: netWorth(bank, seat) }))
    .filter((s) => !bank.out[s.seat])
    .sort((a, b) => b.worth - a.worth);
}

/** All the bank's money in play: cash plus pot. Moves between players never change it. */
export const moneyInPlay = (bank: Bank) => bank.cash.reduce((a, b) => a + b, 0) + bank.pot;
