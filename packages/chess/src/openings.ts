/**
 * Names for the common openings, shown under the players' names while a game follows one. The
 * longest line that matches the moves so far wins; "e4 e5 Nf3 Nc6 Bc4 Bc5 d3" is the Giuoco
 * Pianissimo, and so on.
 */
const LINES: readonly (readonly [string, string])[] = [
  ["e4", "King's Pawn"],
  ["e4 e5", "Open Game"],
  ["e4 e5 Nf3", "King's Knight Opening"],
  ["e4 e5 Nf3 Nc6", "King's Knight Opening"],
  ["e4 e5 Nf3 Nc6 Bb5", "Ruy Lopez"],
  ["e4 e5 Nf3 Nc6 Bb5 a6", "Ruy Lopez, Morphy Defence"],
  ["e4 e5 Nf3 Nc6 Bb5 Nf6", "Ruy Lopez, Berlin Defence"],
  ["e4 e5 Nf3 Nc6 Bc4", "Italian Game"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5", "Giuoco Piano"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5 d3", "Giuoco Pianissimo"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5 c3", "Giuoco Piano, Main Line"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5 b4", "Evans Gambit"],
  ["e4 e5 Nf3 Nc6 Bc4 Nf6", "Two Knights Defence"],
  ["e4 e5 Nf3 Nc6 d4", "Scotch Game"],
  ["e4 e5 Nf3 Nc6 Nc3 Nf6", "Four Knights Game"],
  ["e4 e5 Nf3 Nf6", "Petrov's Defence"],
  ["e4 e5 Nf3 d6", "Philidor Defence"],
  ["e4 e5 f4", "King's Gambit"],
  ["e4 e5 Nc3", "Vienna Game"],
  ["e4 c5", "Sicilian Defence"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6", "Sicilian, Najdorf"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6", "Sicilian, Dragon"],
  ["e4 c5 Nf3 Nc6", "Sicilian, Old Sicilian"],
  ["e4 c5 c3", "Sicilian, Alapin"],
  ["e4 c5 Nc3", "Sicilian, Closed"],
  ["e4 e6", "French Defence"],
  ["e4 e6 d4 d5 e5", "French, Advance"],
  ["e4 c6", "Caro-Kann Defence"],
  ["e4 c6 d4 d5 e5", "Caro-Kann, Advance"],
  ["e4 d5", "Scandinavian Defence"],
  ["e4 d6", "Pirc Defence"],
  ["e4 g6", "Modern Defence"],
  ["e4 Nf6", "Alekhine's Defence"],
  ["d4", "Queen's Pawn"],
  ["d4 d5", "Closed Game"],
  ["d4 d5 c4", "Queen's Gambit"],
  ["d4 d5 c4 dxc4", "Queen's Gambit Accepted"],
  ["d4 d5 c4 e6", "Queen's Gambit Declined"],
  ["d4 d5 c4 c6", "Slav Defence"],
  ["d4 d5 Bf4", "London System"],
  ["d4 d5 Nf3 Nf6 Bf4", "London System"],
  ["d4 Nf6", "Indian Defence"],
  ["d4 Nf6 Bf4", "London System"],
  ["d4 Nf6 c4 g6", "King's Indian Defence"],
  ["d4 Nf6 c4 g6 Nc3 d5", "Grünfeld Defence"],
  ["d4 Nf6 c4 e6", "Indian Defence"],
  ["d4 Nf6 c4 e6 Nc3 Bb4", "Nimzo-Indian Defence"],
  ["d4 Nf6 c4 e6 Nf3 b6", "Queen's Indian Defence"],
  ["d4 Nf6 c4 c5", "Benoni Defence"],
  ["d4 f5", "Dutch Defence"],
  ["c4", "English Opening"],
  ["Nf3", "Réti Opening"],
  ["f4", "Bird's Opening"],
  ["b3", "Nimzo-Larsen Attack"],
  ["g3", "King's Fianchetto"],
];

const TABLE = new Map(LINES.map(([moves, name]) => [moves, name]));

/** The opening's name for these moves (in SAN, checks ignored), or null. */
export function openingName(sans: readonly string[]): string | null {
  const clean = sans.map((s) => s.replace(/[+#]/g, ""));
  for (let n = Math.min(clean.length, 14); n > 0; n--) {
    const name = TABLE.get(clean.slice(0, n).join(" "));
    if (name) return name;
  }
  return null;
}
