/** A domino: two ends, each 0 (blank) up to the set's top number, and an id unique in its set. */
export interface Domino {
  readonly id: number;
  readonly a: number;
  readonly b: number;
}

/** Every domino of a double-n set: 28 for double-six, 91 for double-twelve. */
export function dominoSet(top: number): Domino[] {
  const out: Domino[] = [];
  let id = 0;
  for (let a = 0; a <= top; a++) for (let b = a; b <= top; b++) out.push({ id: id++, a, b });
  return out;
}

export const pips = (d: Domino) => d.a + d.b;
export const isDouble = (d: Domino) => d.a === d.b;
export const fits = (d: Domino, end: number) => d.a === end || d.b === end;
/** The end left open after playing `d` against `end`. */
export const otherEnd = (d: Domino, end: number) => (d.a === end ? d.b : d.a);
export const label = (d: Domino) => `${d.a}-${d.b}`;
