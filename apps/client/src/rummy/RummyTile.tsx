import type { CSSProperties, PointerEventHandler } from "react";
import { tileName } from "@ourjong/rummy";
import type { Colour, Tile } from "@ourjong/rummy";
import { GOLD_DEEP, IVORY, IVORY_EDGE, SANS } from "../ui/theme";

/** The four tile colours: told apart by lightness as well as hue, each with its own ring mark. */
export const TILE_INK: Record<Colour, string> = {
  red: "#c62828",
  blue: "#1e5aa8",
  orange: "#c2700a",
  black: "#1f2430",
};

export type TileMark = "none" | "new" | "selected" | "last";

/**
 * One Rummy Tiles piece: ivory with depth like the mahjong tiles, a bold number in its colour and
 * a small ring under it (so colour is never the only cue), or a red star for the joker.
 * Sized by `--rt` (the tile width), so the table and the rack can scale it.
 */
export function RummyTile({
  tile,
  mark = "none",
  onPointerDown,
  onClick,
  draggable = false,
  dragging = false,
  style,
}: {
  tile: Tile;
  mark?: TileMark;
  onPointerDown?: PointerEventHandler<HTMLElement>;
  onClick?: () => void;
  draggable?: boolean;
  dragging?: boolean;
  style?: CSSProperties;
}) {
  const ink = tile.kind === "joker" ? TILE_INK.red : TILE_INK[tile.colour];
  const ring =
    mark === "selected"
      ? `0 0 0 3px ${GOLD_DEEP}, `
      : mark === "new"
        ? `0 0 0 2px ${GOLD_DEEP}, `
        : mark === "last"
          ? "0 0 0 2px rgba(126,200,242,0.9), "
          : "";
  const label = `${tileName(tile)}${mark === "selected" ? ", selected" : mark === "new" ? ", played this turn" : ""}`;
  const body: CSSProperties = {
    width: "var(--rt, 40px)",
    height: "calc(var(--rt, 40px) * 1.35)",
    flex: "none",
    boxSizing: "border-box",
    borderRadius: "calc(var(--rt, 40px) * 0.15)",
    background: IVORY,
    boxShadow: `${ring}0 calc(var(--rt, 40px) * 0.075) 0 ${IVORY_EDGE}, 0 calc(var(--rt, 40px) * 0.12) calc(var(--rt, 40px) * 0.2) rgba(0,0,0,0.28)`,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: SANS,
    color: ink,
    transform: mark === "selected" ? "translateY(-6px)" : undefined,
    transition: "transform 120ms ease, box-shadow 120ms ease, opacity 120ms ease",
    opacity: dragging ? 0.35 : 1,
    touchAction: draggable ? "none" : undefined,
    cursor: draggable ? "grab" : undefined,
    userSelect: "none",
    WebkitUserSelect: "none",
    padding: 0,
    border: "none",
    ...style,
  };
  const face =
    tile.kind === "joker" ? (
      <span aria-hidden="true" style={{ fontSize: "calc(var(--rt, 40px) * 0.62)", lineHeight: 1 }}>
        ★
      </span>
    ) : (
      <>
        <span aria-hidden="true" style={{ fontSize: "calc(var(--rt, 40px) * 0.5)", fontWeight: 700, lineHeight: 1 }}>
          {tile.value}
        </span>
        <span
          aria-hidden="true"
          style={{
            width: "calc(var(--rt, 40px) * 0.28)",
            height: "calc(var(--rt, 40px) * 0.28)",
            marginTop: "calc(var(--rt, 40px) * 0.07)",
            borderRadius: "50%",
            border: `calc(var(--rt, 40px) * 0.05) solid ${ink}`,
            boxSizing: "border-box",
          }}
        />
      </>
    );
  if (onClick || onPointerDown) {
    return (
      <button
        type="button"
        className="rt-tile"
        data-tile={tile.id}
        aria-label={label}
        aria-pressed={mark === "selected"}
        onPointerDown={onPointerDown}
        onClick={onClick}
        style={body}
      >
        {face}
      </button>
    );
  }
  return (
    <div role="img" aria-label={label} data-tile={tile.id} style={body}>
      {face}
    </div>
  );
}

/** The Rummy Tiles coin: an ivory 7 on gold (mockup "Rummy Tiles"). */
export function RummyCoin({ size = 52, onClick, label }: { size?: number; onClick?: () => void; label?: string }) {
  const coin: CSSProperties = {
    width: size,
    height: size,
    flex: "none",
    borderRadius: "50%",
    background: "radial-gradient(circle at 35% 30%, #fff3c4 0%, #ffd978 35%, #e09a1d 75%, #9a6410 100%)",
    boxShadow: `0 ${Math.round(size / 9)}px 0 #6b4508, 0 ${Math.round(size / 4)}px ${Math.round(size / 2)}px rgba(0,0,0,0.45), inset 0 0 0 3px rgba(154,100,16,0.55)`,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "none",
    padding: 0,
  };
  const tile = (
    <span
      aria-hidden="true"
      style={{
        width: size / 2,
        height: size * 0.65,
        borderRadius: 5,
        background: IVORY,
        color: TILE_INK.red,
        fontFamily: SANS,
        fontSize: size * 0.38,
        fontWeight: 700,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: `0 3px 0 ${IVORY_EDGE}`,
      }}
    >
      7
    </span>
  );
  if (onClick) {
    return (
      <button type="button" className="ojk-btn" aria-label={label} onClick={onClick} style={{ ...coin, cursor: "pointer" }}>
        {tile}
      </button>
    );
  }
  return (
    <div aria-hidden="true" style={coin}>
      {tile}
    </div>
  );
}
