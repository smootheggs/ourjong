import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TW_RULES, initializeGame, processAction, runBots } from "@ourjong/engine";
import type { GameState } from "@ourjong/engine";
import { GameTable } from "./GameTable";
import { INITIAL_SESSION, SessionProvider } from "../session";

/** A Taiwanese hand played out by bots until someone wins. */
function twWin(): GameState {
  for (let i = 0; i < 40; i++) {
    let state = initializeGame(TW_RULES, "g", ["p1", "p2", "p3", "p4"], `card-${i}`);
    state = processAction(state, { type: "system", seq: 0, event: "hand-start" });
    state = runBots(state, () => true, 1, 5000).state;
    if (state.phase.type === "hand-end" && state.phase.winners?.length) return state;
  }
  throw new Error("no win in 40 hands");
}

describe("the Taiwanese result card", () => {
  it("counts tai, not fan, and shows the base-plus-tai sum", () => {
    const state = twWin();
    const table = createElement(GameTable, { gameState: state, onPlayerAction: () => {} });
    const value = { session: INITIAL_SESSION, dispatch: () => {} } as unknown as Parameters<typeof SessionProvider>[0]["value"];
    const html = renderToStaticMarkup(createElement(SessionProvider, { value, children: table }));
    expect(html).toMatch(/\d+ Tai/);
    expect(html).not.toMatch(/\d+ Fan/);
    expect(html).toMatch(/50 \+ \d+ × 20 = /);
  });
});
