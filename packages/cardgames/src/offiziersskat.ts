import { shuffle } from "@ourjong/cards";
import type { Rng, Suit, SuitCard } from "@ourjong/cards";
import { SUIT_BASE, cardPoints, effectiveSuit, isTrump, skatDeck, skatTrickWinner, strength } from "./skat.ts";
import type { SkatGame } from "./skat.ts";

/**
 * Offiziersskat (also Kutscherskat): skat for two. Each player gets eight piles on the table — a
 * card face down with one face up on top — and holds nothing in hand. The deal goes four down,
 * four up, four down, four up; after the first four face-up cards, forehand (the non-dealer) names
 * the game: a suit (jacks and that suit are trump, as in skat) or a grand (jacks only). The dealer
 * may answer Kontra, doubling the stakes.
 *
 * Forehand leads. Only face-up cards can be played; play one and the card under it turns up. Follow
 * suit if any of your face-up cards can. Sixteen tricks; the declarer needs 61 of the 120 card
 * points. The winner scores the game's base (♦ 9, ♥ 10, ♠ 11, ♣ 12, grand 24) times 1, +1 for
 * schneider (90 points), +1 for schwarz (every trick), doubled for Kontra.
 */
export interface Pile {
  readonly down: SuitCard | null;
  readonly up: SuitCard | null;
}

export interface OffiziersDeal {
  readonly dealer: number;
  readonly piles: readonly (readonly Pile[])[];
  readonly phase: "declare" | "kontra" | "play" | "done";
  readonly game: SkatGame | null;
  readonly kontra: boolean;
  readonly turn: number;
  readonly trick: readonly { readonly seat: number; readonly card: SuitCard; readonly pile: number }[];
  readonly won: readonly (readonly SuitCard[])[];
  readonly tricks: readonly number[];
  readonly lastTrick: readonly { readonly seat: number; readonly card: SuitCard }[] | null;
}

export const forehandOf = (dealer: number) => 1 - dealer;

export function dealOffiziers(dealer: number, rng: Rng): OffiziersDeal {
  const deck = shuffle(skatDeck(), rng) as SuitCard[];
  // Per player: piles 0–3 get cards 0–3 down and 4–7 up; piles 4–7 get 8–11 down and 12–15 up.
  const piles = [0, 1].map((p) => {
    const cards = deck.slice(p * 16, p * 16 + 16);
    return Array.from({ length: 8 }, (_, i) => (i < 4 ? { down: cards[i]!, up: cards[4 + i]! } : { down: cards[4 + i]!, up: cards[8 + i]! }));
  });
  return { dealer, piles, phase: "declare", game: null, kontra: false, turn: forehandOf(dealer), trick: [], won: [[], []], tricks: [0, 0], lastTrick: null };
}

/** The face-up cards a player can see of a pile row: before the declaration, only the first four piles are dealt. */
export function visiblePiles(d: OffiziersDeal, seat: number): Pile[] {
  const rows = d.piles[seat]!;
  return d.phase === "declare" ? rows.slice(0, 4) : rows.slice();
}

export function declareOffiziers(d: OffiziersDeal, game: SkatGame): OffiziersDeal {
  if (d.phase !== "declare" || game.kind === "null") throw new Error("Name a suit or a grand");
  return { ...d, game, phase: "kontra", turn: d.dealer };
}

export function answerKontra(d: OffiziersDeal, kontra: boolean): OffiziersDeal {
  if (d.phase !== "kontra") throw new Error("Not now");
  return { ...d, kontra, phase: "play", turn: forehandOf(d.dealer) };
}

/** The piles the player to move may play from. */
export function playablePiles(d: OffiziersDeal): number[] {
  if (d.phase !== "play") return [];
  const rows = d.piles[d.turn]!;
  const open = rows.map((p, i) => ({ p, i })).filter(({ p }) => p.up);
  if (!d.trick.length) return open.map(({ i }) => i);
  const led = effectiveSuit(d.trick[0]!.card, d.game!);
  const follow = open.filter(({ p }) => effectiveSuit(p.up!, d.game!) === led);
  return (follow.length ? follow : open).map(({ i }) => i);
}

export function playOffiziers(d: OffiziersDeal, pile: number): OffiziersDeal {
  if (!playablePiles(d).includes(pile)) throw new Error("Can't play that");
  const card = d.piles[d.turn]![pile]!.up!;
  const piles = d.piles.map((rows, s) => (s === d.turn ? rows.map((p, i) => (i === pile ? { down: null, up: p.down } : p)) : rows));
  const trick = [...d.trick, { seat: d.turn, card, pile }];
  if (trick.length < 2) return { ...d, piles, trick, turn: 1 - d.turn };
  const w = skatTrickWinner(trick, d.game!);
  const won = d.won.map((cs, i) => (i === w ? [...cs, ...trick.map((t) => t.card)] : cs));
  const tricks = d.tricks.map((n, i) => (i === w ? n + 1 : n));
  const done = piles.every((rows) => rows.every((p) => !p.up));
  return { ...d, piles, trick: [], lastTrick: trick.map(({ seat, card: c }) => ({ seat, card: c })), won, tricks, turn: w, phase: done ? "done" : "play" };
}

export interface OffiziersResult {
  readonly declarer: number;
  readonly points: number;
  readonly declarerWon: boolean;
  readonly winner: number;
  readonly value: number;
  readonly schneider: boolean;
  readonly schwarz: boolean;
}

export function offiziersResult(d: OffiziersDeal): OffiziersResult {
  const declarer = forehandOf(d.dealer);
  const points = d.won[declarer]!.reduce((n, c) => n + cardPoints(c), 0);
  const declarerWon = points >= 61;
  const winner = declarerWon ? declarer : d.dealer;
  const schneider = points >= 90 || points <= 30;
  const schwarz = d.tricks[declarer] === 16 || d.tricks[declarer] === 0;
  const base = d.game!.kind === "grand" ? 24 : SUIT_BASE[(d.game as { suit: Suit }).suit];
  const value = base * (1 + (schneider ? 1 : 0) + (schwarz ? 1 : 0)) * (d.kontra ? 2 : 1);
  return { declarer, points, declarerWon, winner, value, schneider, schwarz };
}

/* ---------- Bots ---------- */

export type OffiziersLevel = 1 | 2 | 3;

/** Forehand's choice from its first four face-up cards. */
export function offiziersBotDeclare(d: OffiziersDeal): SkatGame {
  const seen = visiblePiles(d, d.turn).map((p) => p.up!);
  const jacks = seen.filter((c) => c.rank === 11).length;
  const bySuit = (["clubs", "spades", "hearts", "diamonds"] as Suit[]).map((suit) => ({
    suit,
    score: seen.filter((c) => c.suit === suit && c.rank !== 11).reduce((n, c) => n + 1 + (c.rank === 1 || c.rank === 10 ? 0.6 : 0), 0) + SUIT_BASE[suit] / 100,
  }));
  if (jacks >= 3) return { kind: "grand" };
  const best = bySuit.sort((a, b) => b.score - a.score)[0]!;
  return { kind: "suit", suit: best.suit };
}

/** The dealer says Kontra with a strong showing in the declared game. */
export function offiziersBotKontra(d: OffiziersDeal, level: OffiziersLevel): boolean {
  if (level === 1) return false;
  const g = d.game!;
  const mine = d.piles[d.dealer]!.map((p) => p.up!);
  const trumps = mine.filter((c) => isTrump(c, g)).length;
  const aces = mine.filter((c) => c.rank === 1 && !isTrump(c, g)).length;
  return trumps >= 4 && trumps + aces >= 6;
}

export function offiziersBotPlay(d: OffiziersDeal, level: OffiziersLevel, rng: Rng): number {
  const options = playablePiles(d);
  const rows = d.piles[d.turn]!;
  if (level === 1 && rng() < 0.25) return options[Math.floor(rng() * options.length)]!;
  const g = d.game!;
  const card = (i: number) => rows[i]!.up!;
  // A pile with a card still under it is worth opening: it gives more choice later.
  const opens = (i: number) => (rows[i]!.down ? 0.5 : 0);
  if (!d.trick.length) {
    const theirs = d.piles[1 - d.turn]!.filter((p) => p.up).map((p) => p.up!);
    // Lead a card the opponent can't beat with what's showing; else the cheapest.
    const safe = options.filter((i) => {
      const c = card(i);
      const follow = theirs.filter((t) => effectiveSuit(t, g) === effectiveSuit(c, g));
      const answers = follow.length ? follow : theirs;
      return answers.every(
        (t) =>
          skatTrickWinner(
            [
              { seat: 0, card: c },
              { seat: 1, card: t },
            ],
            g,
          ) === 0,
      );
    });
    if (safe.length) return safe.sort((a, b) => cardPoints(card(b)) - cardPoints(card(a)) || opens(b) - opens(a))[0]!;
    return options.sort((a, b) => cardPoints(card(a)) - cardPoints(card(b)) || strength(card(a), g) - strength(card(b), g) || opens(b) - opens(a))[0]!;
  }
  const lead = d.trick[0]!;
  const wins = (i: number) =>
    skatTrickWinner(
      [
        { seat: 0, card: lead.card },
        { seat: 1, card: card(i) },
      ],
      g,
    ) === 1;
  const winners = options.filter(wins);
  const points = cardPoints(lead.card);
  if (winners.length && (points > 0 || level === 3)) {
    // The cheapest winner (but take with points if it's an ace or ten led).
    return winners.sort((a, b) => strength(card(a), g) - strength(card(b), g) || opens(b) - opens(a))[0]!;
  }
  return options.sort((a, b) => cardPoints(card(a)) - cardPoints(card(b)) || strength(card(a), g) - strength(card(b), g) || opens(b) - opens(a))[0]!;
}
