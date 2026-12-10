import { getSettings } from "./settings";

/**
 * Tile sounds, synthesized on the spot with Web Audio, so there are no sound files to ship or
 * license. A clack is a very short burst of filtered noise (the strike) over a quickly fading
 * tone (the tile's body ringing against the table), with a little random pitch so two clacks in
 * a row never sound identical. Silent when Sound is off in Settings or audio is unavailable.
 */

export type Clack = "place" | "soft" | "double" | "shuffle";

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (!getSettings().sound) return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context ??= new Ctor();
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    if (noise === null) {
      noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.08), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return context;
  } catch {
    return null;
  }
}

/** One strike, `at` seconds from now. `level` 0–1, `pitch` around 1. */
function strike(ctx: AudioContext, at: number, level: number, pitch: number): void {
  const t = ctx.currentTime + at;
  const out = ctx.createGain();
  out.connect(ctx.destination);

  // The strike: bright noise, gone in ~25 ms.
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2600 * pitch;
  band.Q.value = 1.4;
  const hit = ctx.createGain();
  hit.gain.setValueAtTime(0.0001, t);
  hit.gain.exponentialRampToValueAtTime(0.9 * level, t + 0.002);
  hit.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
  src.connect(band).connect(hit).connect(out);
  src.start(t);
  src.stop(t + 0.05);

  // The body: a short, slightly falling tone, like resin or ivory on a hard table.
  const body = ctx.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(1350 * pitch, t);
  body.frequency.exponentialRampToValueAtTime(900 * pitch, t + 0.05);
  const ring = ctx.createGain();
  ring.gain.setValueAtTime(0.0001, t);
  ring.gain.exponentialRampToValueAtTime(0.35 * level, t + 0.003);
  ring.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  body.connect(ring).connect(out);
  body.start(t);
  body.stop(t + 0.09);
}

/** Plays a tile sound. Fire and forget. */
export function clack(kind: Clack = "place"): void {
  const ctx = audio();
  if (!ctx || !noise) return;
  const jitter = () => 0.92 + Math.random() * 0.16;
  try {
    if (kind === "place") strike(ctx, 0, 0.75, jitter());
    else if (kind === "soft") strike(ctx, 0, 0.35, jitter() * 1.1);
    else if (kind === "double") {
      strike(ctx, 0, 0.7, jitter());
      strike(ctx, 0.07, 0.55, jitter() * 0.95);
    } else {
      // A handful of tiles laid down quickly, as when a bot plays a set.
      for (let i = 0; i < 4; i++) strike(ctx, i * 0.055 + Math.random() * 0.015, 0.45 + Math.random() * 0.25, jitter());
    }
  } catch {
    // Audio graph refused: play on silently.
  }
}
