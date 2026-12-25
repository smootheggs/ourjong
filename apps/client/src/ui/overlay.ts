/**
 * One overlay language for every table: dark glass, the scrim behind a pop-up, the result card
 * (`.ourjong-panel`), and the glossy action buttons in gold (next) and dark (pass). Mahjong set the
 * look; Chess, Go and Rummy Tiles use the same classes through ui/Panel.tsx.
 */
export const OVERLAY_CSS = `
/* ---------- One overlay language: notices, the roll pill and the result cards ----------
   Dark glass, one blur, one hairline, two radii (panel, and the smaller one that matches the
   action buttons), one padding unit. Everything that floats over the table uses these. */
.ourjong-glass {
  --oj-radius: 20px;
  --oj-radius-sm: max(14px, calc(var(--t, 44px) * 0.42));
  --oj-pad: 20px;
  --oj-gap: 12px;
  --oj-glass: var(--th-glass, rgba(10, 28, 22, 0.78));
  --oj-line: rgba(var(--th-hi-rgb, 255,255,255), 0.14);
  --oj-ink: var(--th-ink, #f4efe0);
  --oj-ink-dim: rgba(var(--th-ink-rgb, 244,239,224), 0.68);
  --oj-gold: var(--th-gold, #ffd978);
  -webkit-backdrop-filter: blur(14px) saturate(1.1);
  backdrop-filter: blur(14px) saturate(1.1);
  background: var(--oj-glass);
  border: 1px solid var(--oj-line);
  color: var(--oj-ink);
  box-shadow: 0 14px 36px rgba(var(--th-lo-rgb, 0,0,0), 0.45), inset 0 1px 0 rgba(255,255,255,0.08);
}
.ourjong-scrim {
  position: fixed; inset: 0; z-index: 10;
  display: flex; align-items: center; justify-content: center;
  padding: max(16px, var(--safe-top)) max(16px, var(--safe-right)) max(16px, var(--safe-bottom)) max(16px, var(--safe-left));
  box-sizing: border-box;
  overflow: hidden; overflow: clip; /* a pop-up never scrolls, in either direction (clip cannot even scroll by script) */
  container: ojscrim / inline-size; /* the card sizes its contents to the screen (cqi, @container) */
  background: var(--th-scrim, rgba(3, 10, 8, 0.55));
  -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px);
  animation: ourjong-scrim-in 220ms ease-out both;
}
/* Shrinks the whole card, only when wrapping was not enough (see useFitToScreen). */
.ourjong-fit {
  --oj-fit: 1;
  display: flex; justify-content: center; align-items: center;
  width: 100%; min-width: 0; max-width: 100%;
  transform: scale(var(--oj-fit)); transform-origin: center;
}
.ourjong-panel {
  width: 100%; max-width: min(420px, 100%); min-width: 0; box-sizing: border-box;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; /* every table's cards read alike */
  display: flex; flex-direction: column; align-items: center; text-align: center;
  gap: var(--oj-gap);
  padding: var(--oj-pad);
  border-radius: var(--oj-radius);
  overflow: hidden; overflow-wrap: anywhere;
  animation: ourjong-panel-in 260ms cubic-bezier(0.2, 0.9, 0.3, 1.1) both;
}
/* Nothing inside may be wider than the card; long things wrap instead of pushing it out. */
.ourjong-panel > *, .ourjong-panel-head, .ourjong-panel-foot { min-width: 0; max-width: 100%; }
.ourjong-score-hand > div { flex-wrap: wrap; justify-content: center; max-width: 100%; }
/* The head of a card: glyph, title and subtitle share one centred stack with fixed rhythm. */
.ourjong-panel-head { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; }
.ourjong-panel-glyph { font-family: "Noto Serif TC","Noto Serif CJK TC","PingFang TC","Hiragino Mincho ProN",serif; font-size: 2.6rem; font-weight: 900; line-height: 1; letter-spacing: 0; padding-left: 0; color: var(--oj-gold); margin-bottom: 4px; text-shadow: 0 2px 10px rgba(255,200,80,0.25); }
.ourjong-panel-title { margin: 0; font-size: 1.3rem; font-weight: 800; line-height: 1.2; letter-spacing: 0.01em; text-wrap: balance; }
.ourjong-panel-sub { margin: 0; font-size: 0.95rem; line-height: 1.4; color: var(--oj-ink-dim); text-wrap: balance; }
.ourjong-panel-note { margin: 0; font-size: 0.85rem; line-height: 1.4; font-weight: 600; letter-spacing: 0.02em; color: var(--oj-ink-dim); text-wrap: balance; }
.ourjong-panel-rule { width: 100%; height: 1px; border: 0; margin: 0; background: var(--oj-line); }
.ourjong-panel-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; width: 100%; min-width: 0; }
.ourjong-panel-actions > * { min-width: 0; max-width: 100%; }
.ourjong-panel-foot { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; padding-top: 4px; }
@keyframes ourjong-scrim-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ourjong-panel-in { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ourjong-scrim, .ourjong-panel { animation: none; } }
/* Narrow screens: tighter card, smaller type, buttons stacked full width instead of side by side. */
@container ojscrim (max-width: 400px) {
  .ourjong-glass { --oj-pad: 14px; --oj-gap: 10px; }
  .ourjong-panel-title { font-size: 1.15rem; }
  .ourjong-panel-sub { font-size: 0.88rem; }
  .ourjong-panel-actions > * { flex: 1 1 100%; }
}
@media (max-height: 520px) {
  .ourjong-glass { --oj-pad: 14px; --oj-gap: 8px; }
  .ourjong-panel-glyph { font-size: 2rem; }
}
/* Action buttons: glossy, tactile pills (Mahjong Soul style). */
.ourjong-btn {
  position: relative;
  /* Strict centring: the label is a flex item of a flex box, so it sits dead centre both ways. */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  box-sizing: border-box;
  /* The one shape every action button shares. Variants below change colour and nothing else. */
  --btn-h: max(44px, calc(var(--t, 44px) * 1.1));
  --btn-radius: max(14px, calc(var(--t, 44px) * 0.42));
  height: var(--btn-h);
  min-height: var(--btn-h);
  min-width: max(80px, calc(var(--t, 44px) * 2.4));
  margin: 0;
  padding: 0 calc(var(--t, 44px) * 0.7);
  border: 1.5px solid rgba(255,255,255,0.6);
  border-radius: var(--btn-radius);
  font-family: "Inter", "SF Pro Display", "Segoe UI", "Helvetica Neue", Arial, system-ui, sans-serif;
  font-size: max(0.92rem, calc(var(--t, 44px) * 0.36));
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  white-space: nowrap;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0,0,0,0.5);
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  overflow: hidden;
  animation: ourjong-btn-in 220ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
  transition: transform 120ms ease, filter 120ms ease, box-shadow 120ms ease;
}
/* Glossy top highlight. */
.ourjong-btn::before {
  content: "";
  position: absolute;
  inset: 0 0 50% 0;
  border-radius: inherit;
  background: linear-gradient(180deg, rgba(255,255,255,0.38), rgba(255,255,255,0));
  pointer-events: none;
}
@media (hover: hover) {
  .ourjong-btn:hover { transform: translateY(-2px); filter: brightness(1.08) saturate(1.05); }
}
.ourjong-btn:active { transform: translateY(3px) scale(0.97); filter: brightness(0.94); transition-duration: 60ms; }
.ourjong-btn:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.ourjong-btn-pass {
  background: linear-gradient(180deg, rgba(90,98,112,0.78), rgba(28,32,42,0.85));
  border-color: rgba(255,255,255,0.3);
  color: #e5e7eb;
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  box-shadow: 0 4px 0 rgba(0,0,0,0.5), 0 0 12px 1px rgba(148,163,184,0.25), 0 10px 18px rgba(0,0,0,0.35);
}
/* Next Hand / New Match: the same shape as every other action button, in the table's gold. */
.ourjong-btn-next {
  background: linear-gradient(180deg, #ffe08a 0%, #f2b134 55%, #d98a12 100%);
  border-color: #fff3c4;
  color: #3a2600;
  text-shadow: 0 1px 0 rgba(255,255,255,0.45);
  box-shadow: 0 4px 0 #8a5a0b, 0 10px 18px rgba(0,0,0,0.4);
}
.ourjong-btn:active { box-shadow: 0 1px 0 rgba(0,0,0,0.5), 0 0 10px rgba(255,255,255,0.25); }
@keyframes ourjong-btn-in {
  from { opacity: 0; transform: translateX(24px) scale(0.85); }
  to   { opacity: 1; transform: none; }
}
/* A button that can't be used now: faded, flat and still. */
.ourjong-btn:disabled { opacity: 0.42; cursor: default; filter: saturate(0.6); transform: none; box-shadow: none; animation: none; }
.ourjong-btn:disabled::before { display: none; }
@media (prefers-reduced-motion: reduce) { .ourjong-btn { animation: none; } }
/* A squeezed row of table buttons (a short phone): one line, equal shares, tighter padding. */
.oj-row-compact { flex-wrap: nowrap !important; gap: 8px !important; }
.oj-row-compact > .ourjong-btn { flex: 1 1 0 !important; min-width: 0; padding: 0 6px; letter-spacing: 0.02em; font-size: 0.85rem; }
/* A narrow side panel (landscape on a near-square screen): the buttons go two to a row. */
[data-narrow] .oj-row-compact { flex-wrap: wrap !important; }
[data-narrow] .oj-row-compact > .ourjong-btn { flex: 1 1 40% !important; }
`;
