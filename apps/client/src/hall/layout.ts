/**
 * How the Game Hall lays out a room's tables in the space it has. Every table gets a tile; the
 * planner picks the number of columns and the tile style that reads best at that size:
 *
 *  - "card": the full card, with blurb and chips (roomy screens, few tables).
 *  - "stack": coin over name over native name, centred (the usual phone and tablet tile).
 *  - "row": coin beside name and native name (wide, short cells: a tablet on its side, a busy room).
 *  - "small": a smaller coin over the name (narrow phones with many tables).
 *  - "mini": coin and name on one line (a phone on its side).
 *
 * Cells never grow past a comfortable height; what's left over stays as space around the grid.
 */
export type TileStyle = "card" | "stack" | "row" | "small" | "mini";

export interface GridPlan {
  readonly columns: number;
  readonly rows: number;
  readonly style: TileStyle;
  readonly cellWidth: number;
  readonly cellHeight: number;
  /** The coin's diameter in this style. */
  readonly coin: number;
}

interface StyleRule {
  readonly style: TileStyle;
  readonly rank: number;
  readonly minW: number;
  readonly minH: number;
  readonly maxH: number;
  /** The cell shape it looks best at (width / height). */
  readonly aspect: number;
}

const RULES: readonly StyleRule[] = [
  { style: "card", rank: 5, minW: 250, minH: 210, maxH: 270, aspect: 1.3 },
  { style: "stack", rank: 4, minW: 96, minH: 104, maxH: 180, aspect: 1.25 },
  { style: "row", rank: 3, minW: 168, minH: 54, maxH: 88, aspect: 3.2 },
  { style: "small", rank: 2, minW: 72, minH: 62, maxH: 96, aspect: 1.2 },
  { style: "mini", rank: 1, minW: 96, minH: 36, maxH: 52, aspect: 2.6 },
];

/** The name's font size in each style. */
const NAME_EM: Record<TileStyle, number> = { card: 22, stack: 16, row: 16, small: 13, mini: 13 };

export function planGrid(count: number, width: number, height: number, gap: number, allowCards: boolean, longestName = 10): GridPlan {
  const n = Math.max(1, count);
  let best: (GridPlan & { score: number }) | null = null;
  for (let columns = 1; columns <= Math.min(n, 6); columns++) {
    const rows = Math.ceil(n / columns);
    // A last row that's mostly empty looks unfinished.
    const empty = rows * columns - n;
    const w = (width - gap * (columns - 1)) / columns;
    const h = (height - gap * (rows - 1)) / rows;
    for (const rule of RULES) {
      if (rule.style === "card" && !allowCards) continue;
      if (w < rule.minW || h < rule.minH) continue;
      // The longest table name should fit without being cut short (about 0.56 em a letter).
      const nameWidth = longestName * NAME_EM[rule.style] * 0.56;
      const room = rule.style === "row" ? w - 24 - 48 - 12 : rule.style === "mini" ? w - 12 - 26 - 6 : w - 12;
      if (nameWidth > room) continue;
      const cellHeight = Math.min(h, rule.maxH);
      const shape = Math.abs(Math.log(w / cellHeight / rule.aspect));
      const score = rule.rank * 1000 - shape * 120 - empty * 40 - (columns === 1 && n > 1 ? 200 : 0);
      if (!best || score > best.score) {
        const coin =
          rule.style === "card"
            ? 64
            : rule.style === "stack"
              ? Math.round(Math.max(44, Math.min(64, cellHeight * 0.4)))
              : rule.style === "row"
                ? Math.round(Math.max(36, Math.min(48, cellHeight * 0.6)))
                : rule.style === "small"
                  ? 34
                  : 26;
        best = { columns, rows, style: rule.style, cellWidth: w, cellHeight, coin, score };
      }
      break; // the best style that fits this column count
    }
  }
  if (best) {
    const { score: _score, ...plan } = best;
    return plan;
  }
  // Nothing fits: the smallest tiles, in as many columns as there's room for (the screen scrolls).
  const columns = Math.max(1, Math.min(n, Math.floor((width + gap) / (96 + gap))));
  return { columns, rows: Math.ceil(n / columns), style: "mini", cellWidth: (width - gap * (columns - 1)) / columns, cellHeight: 44, coin: 26 };
}
