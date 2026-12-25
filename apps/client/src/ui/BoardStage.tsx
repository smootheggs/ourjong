import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { boardLayout } from "./boardLayout";
import type { BoardLayout, BoardLayoutOptions } from "./boardLayout";
import { OVERLAY_CSS } from "./overlay";
import { useSettings } from "../settings";
import { TightLinksProvider } from "./TableParts";

/**
 * The screen a board game is played on: fixed to the viewport, inside the safe areas, on the
 * table's felt. It measures the space it has and hands its children a layout (portrait or
 * landscape, and the board's size), so the board is as big as the screen allows on every device,
 * from a phone on its side to a big tablet, and nothing is ever cut off or left floating.
 */
export function BoardStage({
  label,
  options,
  children,
}: {
  label: string;
  /** How much room the rest needs; `reserve` may depend on the width (buttons wrap on phones). */
  options: Omit<BoardLayoutOptions, "reserve"> & { reserve: number | ((width: number) => number) };
  children: (layout: BoardLayout) => ReactNode;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      setSize((old) => (old && Math.abs(old.w - w) < 0.5 && Math.abs(old.h - h) < 0.5 ? old : { w, h }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const { boardSide } = useSettings();
  const measured = size ? boardLayout(size.w, size.h, { ...options, reserve: typeof options.reserve === "function" ? options.reserve(size.w) : options.reserve }) : null;
  const layout = measured && measured.mode === "landscape" ? { ...measured, boardRight: boardSide === "right" } : measured;

  return (
    <main
      ref={ref}
      aria-label={label}
      data-layout={layout?.mode}
      data-tight={layout?.tight ? "" : undefined}
      data-narrow={layout?.mode === "landscape" && layout.panel < 280 ? "" : undefined}
      style={{
        position: "fixed",
        inset: 0,
        boxSizing: "border-box",
        padding: "max(12px, var(--safe-top)) max(12px, var(--safe-right)) max(12px, var(--safe-bottom)) max(12px, var(--safe-left))",
        background: "var(--th-room, radial-gradient(ellipse at 50% 38%, #1f6b53 0%, #134a39 42%, #0b2a21 100%)), var(--th-room-base, #12382d)",
        color: "var(--th-ink, #f4efe0)",
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <style>{OVERLAY_CSS}</style>
      <TightLinksProvider tight={!!layout?.tight}>{layout && children(layout)}</TightLinksProvider>
    </main>
  );
}
