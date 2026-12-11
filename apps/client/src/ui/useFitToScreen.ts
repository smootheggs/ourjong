import { useLayoutEffect } from "react";

/**
 * No pop-up ever scrolls. The card wraps and shrinks first (see the CSS); if its content is still
 * taller or wider than the screen allows (a long winning hand on a short phone), this shrinks the
 * whole card just enough to fit. It measures the card's own layout size, which a scale does not
 * change, so there is no feedback loop.
 */
export function useFitToScreen(scrim: { current: HTMLElement | null }, fit: { current: HTMLElement | null }, panel: { current: HTMLElement | null }) {
  useLayoutEffect(() => {
    const outer = scrim.current;
    const wrap = fit.current;
    const card = panel.current;
    if (!outer || !wrap || !card) return undefined;
    const apply = () => {
      const style = getComputedStyle(outer);
      const availH = outer.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const availW = outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const byHeight = card.offsetHeight > 0 ? availH / card.offsetHeight : 1;
      const byWidth = Math.min(card.scrollWidth > card.clientWidth + 1 ? card.clientWidth / card.scrollWidth : 1, card.offsetWidth > 0 ? availW / card.offsetWidth : 1);
      const k = Math.max(0.5, Math.min(1, byHeight, byWidth));
      wrap.style.setProperty("--oj-fit", k.toFixed(3));
    };
    apply();
    const watch = new ResizeObserver(apply);
    watch.observe(outer);
    watch.observe(card);
    return () => watch.disconnect();
  }, [scrim, fit, panel]);
}
