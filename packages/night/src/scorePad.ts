/**
 * A paper score pad: a column per player, a row per round. Cells may be empty while a round is
 * being filled in; empty counts as zero in the totals.
 */
export interface ScorePad {
  readonly playerIds: readonly string[];
  readonly rounds: readonly (readonly (number | null)[])[];
  /** Rummy-style penalties: the lowest total leads. */
  readonly lowWins: boolean;
}

export function newScorePad(playerIds: readonly string[], lowWins = false): ScorePad {
  return { playerIds: playerIds.slice(), rounds: [], lowWins };
}

export function addRound(pad: ScorePad): ScorePad {
  return { ...pad, rounds: [...pad.rounds, pad.playerIds.map(() => null)] };
}

export function removeRound(pad: ScorePad, round: number): ScorePad {
  return { ...pad, rounds: pad.rounds.filter((_, i) => i !== round) };
}

/**
 * Writes a whole round of scores from elsewhere (the mahjong scorer, say), by player id. An empty
 * last round is filled in; otherwise a new round is added. Players not mentioned score 0.
 * Returns the pad and the round's index.
 */
export function writeRound(pad: ScorePad, byPlayer: Readonly<Record<string, number>>): { pad: ScorePad; round: number } {
  const last = pad.rounds[pad.rounds.length - 1];
  let next = last !== undefined && last.every((c) => c === null) ? pad : addRound(pad);
  const round = next.rounds.length - 1;
  next.playerIds.forEach((id, i) => {
    next = setScore(next, round, i, byPlayer[id] ?? 0);
  });
  return { pad: next, round };
}

/** Sets one cell. Non-finite numbers clear it; values are clamped to ±999,999 and rounded. */
export function setScore(pad: ScorePad, round: number, player: number, value: number | null): ScorePad {
  if (round < 0 || round >= pad.rounds.length || player < 0 || player >= pad.playerIds.length) return pad;
  const v = value === null || !Number.isFinite(value) ? null : Math.max(-999999, Math.min(999999, Math.round(value)));
  return { ...pad, rounds: pad.rounds.map((row, r) => (r === round ? row.map((c, p) => (p === player ? v : c)) : row)) };
}

export function totals(pad: ScorePad): number[] {
  return pad.playerIds.map((_, p) => pad.rounds.reduce((sum, row) => sum + (row[p] ?? 0), 0));
}

/** Indexes of the players in the lead (ties share it); none before any score is written. */
export function leaders(pad: ScorePad): number[] {
  if (!pad.rounds.some((row) => row.some((c) => c !== null))) return [];
  const t = totals(pad);
  const best = pad.lowWins ? Math.min(...t) : Math.max(...t);
  return t.flatMap((v, i) => (v === best ? [i] : []));
}

/** Keeps the pad in step with tonight's players: new players join with empty cells, removed ones go. */
export function syncPlayers(pad: ScorePad, playerIds: readonly string[]): ScorePad {
  const index = new Map(pad.playerIds.map((id, i) => [id, i]));
  return {
    ...pad,
    playerIds: playerIds.slice(),
    rounds: pad.rounds.map((row) => playerIds.map((id) => (index.has(id) ? row[index.get(id)!] ?? null : null))),
  };
}
