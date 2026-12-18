import { yacht as y } from "@ourjong/boardgames";
import type { SeatAdapter } from "./types.ts";
import { turnSeat, turnSeats } from "./types.ts";

/**
 * Yacht for two to four seats: nothing is hidden, but the host rolls the dice. Actions: "roll"
 * (or "roll 10100": hold those dice first), "hold <0-4>" (toggle one), "score <box>". In a view
 * the seats are turned (the viewer first) and every other seat is marked as not the viewer's
 * (`bot`), so the table's "your turn" works as it does at home.
 */
const CATS = new Set<string>(y.CATEGORIES.map((c) => c.id));

export const yachtSeats: SeatAdapter<y.YachtGame> = {
  kind: "yacht",
  seats: { min: 2, max: 4 },
  options: () => ({}),
  newGame: (_o, players) => y.newYacht(Array.from({ length: players }, (_, i) => ({ name: `Player ${i + 1}`, bot: false }))),
  toAct: (g) => (g.over ? [] : [g.turn]),
  act: (g, seat, action, rng) => {
    if (g.over || g.turn !== seat) return null;
    const [verb, arg, extra] = action.split(" ");
    if (extra !== undefined) return null;
    if (verb === "roll") {
      if (g.rolls >= 3) return null;
      if (arg === undefined) return y.roll(g, rng);
      if (!/^[01]{5}$/.test(arg) || g.rolls === 0) return null;
      return y.roll({ ...g, held: [...arg].map((c) => c === "1") }, rng);
    }
    if (verb === "hold" && /^[0-4]$/.test(arg ?? "") && g.rolls > 0 && g.rolls < 3) return y.toggleHold(g, Number(arg));
    if (verb === "score" && CATS.has(arg ?? "") && g.rolls > 0 && g.players[seat]!.card[arg as y.Category] === undefined) return y.scoreIn(g, arg as y.Category);
    return null;
  },
  bot: (g, seat, _lv, rng) => {
    if (g.over || g.turn !== seat) return null;
    if (g.rolls === 0) return "roll";
    const open = y.openCategories(g.players[seat]!);
    const now = y.bestBox(g.dice, open);
    if (g.rolls < 3 && now.value < 20 && y.score(g.dice, "yacht") !== 50) {
      const held = y.chooseHolds(g.dice, 3 - g.rolls, open, rng);
      if (!held.every(Boolean)) return `roll ${held.map((h) => (h ? 1 : 0)).join("")}`;
    }
    return `score ${now.cat}`;
  },
  view: (g, seat) => ({
    ...g,
    players: turnSeats(g.players, seat).map((p, i) => ({ ...p, bot: i !== 0 })),
    turn: turnSeat(g.turn, seat, g.players.length),
  }),
  over: (g) => g.over,
};
