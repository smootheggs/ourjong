import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { DominoTile } from "./DominoTile";
import type { TileLook } from "./DominoTile";

/** A box that fills its parent and tells its children how big it is. */
export function MeasureBox({ children, label }: { children: (size: { w: number; h: number }) => ReactNode; label?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setSize((old) => (old && Math.abs(old.w - el.clientWidth) < 1 && Math.abs(old.h - el.clientHeight) < 1 ? old : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={ref} aria-label={label} role={label ? "region" : undefined} style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {size && size.w > 0 && size.h > 0 && children(size)}
    </div>
  );
}

export interface HandTile {
  readonly id: number;
  readonly a: number;
  readonly b: number;
  readonly name?: string;
}

/**
 * Your tiles, standing in a row (two rows when there are many). Tap one to choose it; chosen tiles
 * lift. Tiles you can't use right now are dimmed but still tappable for a look.
 */
export function DominoHand<T extends HandTile>({
  tiles,
  width,
  landscape,
  look,
  selected,
  playable,
  onPick,
  label = "Your tiles",
  maxSize,
}: {
  tiles: readonly T[];
  width: number;
  landscape: boolean;
  look: TileLook;
  selected: ReadonlySet<number>;
  /** Null: no hints (everything bright). */
  playable: ReadonlySet<number> | null;
  onPick: (tile: T) => void;
  label?: string;
  maxSize?: number;
}) {
  const n = Math.max(1, tiles.length);
  const ratio = look === "chinese" ? 2.4 : 2;
  const twoRows = n > (landscape ? 16 : 10);
  const perRow = twoRows ? Math.ceil(n / 2) : n;
  const cap = maxSize ?? (landscape ? 46 : width >= 600 ? 48 : 34);
  const size = Math.max(16, Math.min(cap, Math.floor(width / (perRow * 1.22))));
  const gap = Math.max(3, Math.round(size * 0.14));
  return (
    <div role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap, maxWidth: width, paddingTop: Math.round(size * 0.35) }}>
      {tiles.map((t) => {
        const chosen = selected.has(t.id);
        const ok = playable === null || playable.has(t.id);
        return (
          <button
            key={t.id}
            type="button"
            className="ojk-btn"
            aria-label={`${t.name ? `${t.name} ` : ""}${t.a}-${t.b}${chosen ? ", chosen" : ""}${playable && ok ? ", can play" : ""}`}
            aria-pressed={chosen}
            onClick={() => onPick(t)}
            style={{
              padding: 0,
              border: 0,
              background: "transparent",
              cursor: "pointer",
              transform: chosen ? `translateY(-${Math.round(size * 0.35)}px)` : undefined,
              transition: "transform 140ms ease",
              height: size * (ratio + 0.12),
            }}
          >
            <DominoTile a={t.a} b={t.b} size={size} vertical look={look} glow={chosen ? "gold" : playable && ok ? "soft" : undefined} dim={!!playable && !ok && !chosen} />
          </button>
        );
      })}
    </div>
  );
}
