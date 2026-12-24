/**
 * Multi-step logical hints.
 *
 * The classic strategies in hintSolver.ts only give a hint when ONE technique
 * immediately reveals a digit. Real stalls often need several eliminations in
 * a row, and those used to end in the "Guided Hint" fallback.
 *
 * This module keeps a candidate grid while it works: it applies one technique
 * after another (cheap first) until a single appears, then reports the whole
 * line of reasoning plus the digit it unlocks. Every technique here is a
 * sound deduction, so the answer always matches the unique solution.
 */
import type { Board, HintPattern, HintResult, HintStep } from '../types/sudoku.types';

type Mask = number; // bit d set = digit d is a candidate (bits 1-9)

interface State {
  vals: number[]; // 0 = empty
  c: Mask[]; // candidate masks, 0 for filled cells
}

/** Candidates a step's pattern relies on: these digits in these cells. */
interface Dependency {
  cells: number[];
  mask: Mask;
}

interface Step {
  name: string;
  why: string;
  elims: [number, Mask][]; // cell index, digits removed there
  cells: number[]; // cells that form the pattern (for highlighting)
  deps: Dependency[]; // used to drop steps the final digit doesn't need
  trial?: { cell: number; digit: number }; // set for Trial and Contradiction
  pivot?: number; // for wings: the pivot cell
  links?: [number, number, 'strong' | 'weak'][]; // lines to draw between pattern cells
}

const ALL: Mask = 0b1111111110;

interface Single {
  idx: number;
  digit: number;
  text: string;
  house?: number;
}

// ---------------------------------------------------------------------------
// Grid helpers
// ---------------------------------------------------------------------------

const BIT = (d: number): Mask => 1 << d;
const ROW = (i: number): number => Math.floor(i / 9);
const COL = (i: number): number => i % 9;
const BOX = (i: number): number => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);

const popcount = (m: Mask): number => {
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n;
};

const digitsOf = (m: Mask): number[] => {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) if (m & BIT(d)) out.push(d);
  return out;
};

// Houses 0-8 rows, 9-17 columns, 18-26 boxes
const HOUSES: number[][] = [];
for (let r = 0; r < 9; r++) HOUSES.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
for (let c = 0; c < 9; c++) HOUSES.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
for (let b = 0; b < 9; b++) {
  const br = Math.floor(b / 3) * 3;
  const bc = (b % 3) * 3;
  const cells: number[] = [];
  for (let r = br; r < br + 3; r++) for (let c = bc; c < bc + 3; c++) cells.push(r * 9 + c);
  HOUSES.push(cells);
}

const houseName = (h: number): string =>
  h < 9 ? `row ${h + 1}` : h < 18 ? `column ${h - 8}` : `box ${h - 17}`;

const sees = (a: number, b: number): boolean =>
  a !== b && (ROW(a) === ROW(b) || COL(a) === COL(b) || BOX(a) === BOX(b));

const cellName = (i: number): string => `R${ROW(i) + 1}C${COL(i) + 1}`;
const cellList = (cells: number[]): string => cells.map(cellName).join(', ');
const digitList = (m: Mask | number[]): string =>
  (typeof m === 'number' ? digitsOf(m) : m).join('/');

function combos<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  const pick = (start: number, acc: T[]): void => {
    if (acc.length === k) {
      out.push([...acc]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      acc.push(items[i]);
      pick(i + 1, acc);
      acc.pop();
    }
  };
  pick(0, []);
  return out;
}

const cloneState = (s: State): State => ({ vals: [...s.vals], c: [...s.c] });

/** Candidates from the placed digits, narrowed by the notes (see withReliableNotes). */
const buildState = (board: Board): State => {
  const cells = board.flat();
  const vals = cells.map(cell => cell.value ?? 0);
  const c: Mask[] = new Array<Mask>(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if (vals[i] !== 0) continue;
    let m: Mask = ALL;
    for (const h of [ROW(i), 9 + COL(i), 18 + BOX(i)]) {
      for (const p of HOUSES[h]) if (vals[p] !== 0) m &= ~BIT(vals[p]);
    }
    const notes = [...cells[i].notes].reduce((acc, d) => acc | BIT(d), 0);
    c[i] = notes ? m & notes : m;
  }
  return { vals, c };
};

/** Builds a step from proposed removals, keeping only those that change something. */
const makeStep = (
  s: State,
  name: string,
  why: string,
  cells: number[],
  proposed: [number, Mask][],
  deps: Dependency[],
  extra: { pivot?: number; links?: Step['links'] } = {}
): Step | null => {
  const elims: [number, Mask][] = [];
  for (const [i, m] of proposed) {
    const real = s.c[i] & m;
    if (real) elims.push([i, real]);
  }
  return elims.length > 0 ? { name, why, elims, cells, deps, ...extra } : null;
};

const describeElims = (elims: [number, Mask][]): string => {
  const byDigit = new Map<number, number[]>();
  for (const [i, m] of elims) {
    for (const d of digitsOf(m)) byDigit.set(d, [...(byDigit.get(d) ?? []), i]);
  }
  return [...byDigit.entries()]
    .map(([d, cells]) => `remove ${d} from ${cellList(cells)}`)
    .join('; ');
};

// ---------------------------------------------------------------------------
// Singles
// ---------------------------------------------------------------------------

const findSingle = (s: State): Single | null => {
  for (let i = 0; i < 81; i++) {
    if (s.vals[i] === 0 && popcount(s.c[i]) === 1) {
      const digit = digitsOf(s.c[i])[0];
      return {
        idx: i,
        digit,
        text: `${cellName(i)} has only one candidate left: ${digit}.`,
      };
    }
  }
  for (let h = 0; h < 27; h++) {
    for (let d = 1; d <= 9; d++) {
      if (HOUSES[h].some(i => s.vals[i] === d)) continue;
      const spots = HOUSES[h].filter(i => s.c[i] & BIT(d));
      if (spots.length === 1) {
        return {
          idx: spots[0],
          digit: d,
          house: h,
          text: `${d} can now only go in ${cellName(spots[0])} within ${houseName(h)}.`,
        };
      }
    }
  }
  return null;
};

// ---------------------------------------------------------------------------
// Techniques. Each returns the first valid pattern with real removals, or null.
// ---------------------------------------------------------------------------

const lockedCandidates = (s: State): Step | null => {
  // Pointing: a digit in a box is confined to one line -> clear it from the rest of that line
  for (let b = 18; b < 27; b++) {
    for (let d = 1; d <= 9; d++) {
      const cells = HOUSES[b].filter(i => s.c[i] & BIT(d));
      if (cells.length < 2 || cells.length > 3) continue;
      for (const line of [ROW(cells[0]), 9 + COL(cells[0])]) {
        if (!cells.every(i => HOUSES[line].includes(i))) continue;
        const targets = HOUSES[line].filter(i => !HOUSES[b].includes(i) && s.c[i] & BIT(d));
        const step = makeStep(
          s,
          cells.length === 2 ? 'Pointing Pair' : 'Pointing Triple',
          `In ${houseName(b)}, ${d} can only go in ${cellList(cells)}, all on ${houseName(line)}. So the ${d} of ${houseName(b)} is in one of those cells, and ${d} can't appear anywhere else on ${houseName(line)}.`,
          cells,
          targets.map(i => [i, BIT(d)] as [number, Mask]),
          [{ cells: HOUSES[b], mask: BIT(d) }]
        );
        if (step) return step;
      }
    }
  }
  // Claiming: a digit in a line is confined to one box -> clear it from the rest of that box
  for (let h = 0; h < 18; h++) {
    for (let d = 1; d <= 9; d++) {
      const cells = HOUSES[h].filter(i => s.c[i] & BIT(d));
      if (cells.length < 2 || cells.length > 3) continue;
      const box = 18 + BOX(cells[0]);
      if (!cells.every(i => BOX(i) === BOX(cells[0]))) continue;
      const targets = HOUSES[box].filter(i => !HOUSES[h].includes(i) && s.c[i] & BIT(d));
      const step = makeStep(
        s,
        'Box/Line Reduction',
        `In ${houseName(h)}, ${d} can only go in ${cellList(cells)}, all inside ${houseName(box)}. So the ${d} of ${houseName(h)} is in one of those cells, and ${d} can't appear anywhere else in ${houseName(box)}.`,
        cells,
        targets.map(i => [i, BIT(d)] as [number, Mask]),
        [{ cells: HOUSES[h], mask: BIT(d) }]
      );
      if (step) return step;
    }
  }
  return null;
};

const NAKED_NAMES = ['', '', 'Naked Pair', 'Naked Triple', 'Naked Quad'];
const nakedSubset = (s: State, n: number): Step | null => {
  for (let h = 0; h < 27; h++) {
    const pool = HOUSES[h].filter(i => s.vals[i] === 0 && popcount(s.c[i]) <= n);
    for (const group of combos(pool, n)) {
      const union = group.reduce((m, i) => m | s.c[i], 0);
      if (popcount(union) !== n) continue;
      const targets = HOUSES[h].filter(i => s.vals[i] === 0 && !group.includes(i));
      const step = makeStep(
        s,
        NAKED_NAMES[n],
        `${cellList(group)} in ${houseName(h)} share only the digits ${digitList(union)}. Those digits are used up by these ${n} cells, so they can't go anywhere else in ${houseName(h)}.`,
        group,
        targets.map(i => [i, union] as [number, Mask]),
        [{ cells: group, mask: ALL }]
      );
      if (step) return step;
    }
  }
  return null;
};

const HIDDEN_NAMES = ['', '', 'Hidden Pair', 'Hidden Triple', 'Hidden Quad'];
const hiddenSubset = (s: State, n: number): Step | null => {
  for (let h = 0; h < 27; h++) {
    const spots = new Map<number, number[]>();
    for (let d = 1; d <= 9; d++) {
      const cells = HOUSES[h].filter(i => s.c[i] & BIT(d));
      if (cells.length >= 2 && cells.length <= n) spots.set(d, cells);
    }
    for (const digits of combos([...spots.keys()], n)) {
      const cells = [...new Set(digits.flatMap(d => spots.get(d)!))];
      if (cells.length !== n) continue;
      const keep = digits.reduce((m, d) => m | BIT(d), 0);
      const step = makeStep(
        s,
        HIDDEN_NAMES[n],
        `In ${houseName(h)}, the digits ${digitList(digits)} can only go in ${cellList(cells)}. These cells must hold exactly those digits, so every other candidate in them can go.`,
        cells,
        cells.map(i => [i, s.c[i] & ~keep] as [number, Mask]),
        [{ cells: HOUSES[h], mask: keep }]
      );
      if (step) return step;
    }
  }
  return null;
};

const FISH_NAMES = ['', '', 'X-Wing', 'Swordfish', 'Jellyfish'];
const fish = (s: State, n: number): Step | null => {
  for (let d = 1; d <= 9; d++) {
    for (const byRow of [true, false]) {
      const cellAt = (line: number, cross: number): number =>
        byRow ? line * 9 + cross : cross * 9 + line;
      const lines: { line: number; cross: number[] }[] = [];
      for (let line = 0; line < 9; line++) {
        const cross: number[] = [];
        for (let k = 0; k < 9; k++) if (s.c[cellAt(line, k)] & BIT(d)) cross.push(k);
        if (cross.length >= 2 && cross.length <= n) lines.push({ line, cross });
      }
      for (const group of combos(lines, n)) {
        const crossSet = [...new Set(group.flatMap(g => g.cross))];
        if (crossSet.length !== n) continue;
        const used = group.map(g => g.line);
        const proposed: [number, Mask][] = [];
        for (const k of crossSet) {
          for (let line = 0; line < 9; line++) {
            if (!used.includes(line)) proposed.push([cellAt(line, k), BIT(d)]);
          }
        }
        const pattern = group.flatMap(g => g.cross.map(k => cellAt(g.line, k)));
        const lineWord = byRow ? 'rows' : 'columns';
        const crossWord = byRow ? 'columns' : 'rows';
        const step = makeStep(
          s,
          FISH_NAMES[n],
          `${d} is confined to ${crossWord} ${crossSet.map(k => k + 1).join(', ')} in each of ${lineWord} ${used.map(l => l + 1).join(', ')}. Those ${n} ${lineWord} will use up ${d} in those ${crossWord}, so ${d} can be removed from the rest of them.`,
          pattern,
          proposed,
          [{ cells: used.flatMap(l => Array.from({ length: 9 }, (_, k) => cellAt(l, k))), mask: BIT(d) }]
        );
        if (step) return step;
      }
    }
  }
  return null;
};

/** Two strong links joined by a weak link (Skyscraper, 2-String Kite, Turbot Fish). */
const turbotFish = (s: State): Step | null => {
  for (let d = 1; d <= 9; d++) {
    const links: { a: number; b: number; h: number }[] = [];
    for (let h = 0; h < 27; h++) {
      const cells = HOUSES[h].filter(i => s.c[i] & BIT(d));
      if (cells.length === 2) links.push({ a: cells[0], b: cells[1], h });
    }
    for (let x = 0; x < links.length; x++) {
      for (let y = x + 1; y < links.length; y++) {
        for (const [a, b] of [[links[x].a, links[x].b], [links[x].b, links[x].a]]) {
          for (const [c, e] of [[links[y].a, links[y].b], [links[y].b, links[y].a]]) {
            // a=b strong, c=e strong, b and c see each other (weak link)
            if (new Set([a, b, c, e]).size !== 4 || !sees(b, c)) continue;
            const targets: number[] = [];
            for (let i = 0; i < 81; i++) {
              if (i !== a && i !== e && s.c[i] & BIT(d) && sees(i, a) && sees(i, e)) targets.push(i);
            }
            const sameKind = (links[x].h < 9) === (links[y].h < 9) && links[x].h < 18 && links[y].h < 18;
            const name = sameKind ? 'Skyscraper' : links[x].h < 18 && links[y].h < 18 ? '2-String Kite' : 'Turbot Fish';
            const step = makeStep(
              s,
              name,
              `For ${d}: if ${cellName(a)} is not ${d}, then ${cellName(b)} is, which rules out ${d} in ${cellName(c)}, so ${cellName(e)} is ${d}. Either way ${cellName(a)} or ${cellName(e)} holds ${d}, so any cell that sees both can't be ${d}.`,
              [a, b, c, e],
              targets.map(i => [i, BIT(d)] as [number, Mask]),
              [{ cells: [...HOUSES[links[x].h], ...HOUSES[links[y].h]], mask: BIT(d) }],
              { links: [[a, b, 'strong'], [b, c, 'weak'], [c, e, 'strong']] }
            );
            if (step) return step;
          }
        }
      }
    }
  }
  return null;
};

const bivalue = (s: State): number[] =>
  Array.from({ length: 81 }, (_, i) => i).filter(i => s.vals[i] === 0 && popcount(s.c[i]) === 2);

const xyWing = (s: State): Step | null => {
  const bi = bivalue(s);
  for (const p of bi) {
    const [x, y] = digitsOf(s.c[p]);
    const wings = bi.filter(i => sees(p, i));
    for (const w1 of wings) {
      if (!(s.c[w1] & BIT(x)) || s.c[w1] & BIT(y)) continue; // w1 = {x,z}
      const z = digitsOf(s.c[w1]).find(d => d !== x)!;
      const w2 = wings.find(i => s.c[i] === (BIT(y) | BIT(z)));
      if (w2 === undefined) continue;
      const targets: number[] = [];
      for (let i = 0; i < 81; i++) {
        if (i !== p && s.c[i] & BIT(z) && sees(i, w1) && sees(i, w2)) targets.push(i);
      }
      const step = makeStep(
        s,
        'XY-Wing',
        `${cellName(p)} is ${x} or ${y}. If it's ${x}, ${cellName(w1)} becomes ${z}; if it's ${y}, ${cellName(w2)} becomes ${z}. Either way ${z} lands in ${cellName(w1)} or ${cellName(w2)}, so any cell that sees both can't be ${z}.`,
        [p, w1, w2],
        targets.map(i => [i, BIT(z)] as [number, Mask]),
        [{ cells: [p, w1, w2], mask: ALL }],
        { pivot: p, links: [[p, w1, 'weak'], [p, w2, 'weak']] }
      );
      if (step) return step;
    }
  }
  return null;
};

const xyzWing = (s: State): Step | null => {
  const bi = bivalue(s);
  for (let p = 0; p < 81; p++) {
    if (s.vals[p] !== 0 || popcount(s.c[p]) !== 3) continue;
    const wings = bi.filter(i => sees(p, i) && (s.c[i] & ~s.c[p]) === 0);
    for (const [w1, w2] of combos(wings, 2)) {
      const common = s.c[w1] & s.c[w2];
      if (popcount(common) !== 1 || (s.c[w1] | s.c[w2]) !== s.c[p]) continue;
      const z = digitsOf(common)[0];
      const targets: number[] = [];
      for (let i = 0; i < 81; i++) {
        if (i !== p && s.c[i] & BIT(z) && sees(i, p) && sees(i, w1) && sees(i, w2)) targets.push(i);
      }
      const step = makeStep(
        s,
        'XYZ-Wing',
        `${cellName(p)} holds ${digitList(s.c[p])}, with ${cellName(w1)} and ${cellName(w2)} as its wings. Whichever digit ${cellName(p)} takes, ${z} ends up in one of these three cells, so any cell that sees all three can't be ${z}.`,
        [p, w1, w2],
        targets.map(i => [i, BIT(z)] as [number, Mask]),
        [{ cells: [p, w1, w2], mask: ALL }],
        { pivot: p, links: [[p, w1, 'weak'], [p, w2, 'weak']] }
      );
      if (step) return step;
    }
  }
  return null;
};

const wWing = (s: State): Step | null => {
  const bi = bivalue(s);
  for (const [p, q] of combos(bi, 2)) {
    if (s.c[p] !== s.c[q] || sees(p, q)) continue;
    const [d1, d2] = digitsOf(s.c[p]);
    for (const [x, y] of [[d1, d2], [d2, d1]]) {
      // strong link on y whose ends see p and q respectively
      for (let h = 0; h < 27; h++) {
        const cells = HOUSES[h].filter(i => s.c[i] & BIT(y));
        if (cells.length !== 2) continue;
        const [u, v] = cells;
        for (const [a, b] of [[u, v], [v, u]]) {
          if (a === p || a === q || b === p || b === q) continue;
          if (!sees(a, p) || !sees(b, q)) continue;
          const targets: number[] = [];
          for (let i = 0; i < 81; i++) {
            if (i !== p && i !== q && s.c[i] & BIT(x) && sees(i, p) && sees(i, q)) targets.push(i);
          }
          const step = makeStep(
            s,
            'W-Wing',
            `${cellName(p)} and ${cellName(q)} both hold only ${x}/${y}. In ${houseName(h)}, ${y} must go in ${cellName(a)} or ${cellName(b)}, which link to them. So one of them ends up as ${x}, and any cell that sees both can't be ${x}.`,
            [p, q, a, b],
            targets.map(i => [i, BIT(x)] as [number, Mask]),
            [{ cells: [p, q], mask: ALL }, { cells: HOUSES[h], mask: BIT(y) }],
            { links: [[p, a, 'weak'], [a, b, 'strong'], [b, q, 'weak']] }
          );
          if (step) return step;
        }
      }
    }
  }
  return null;
};

// ---------------------------------------------------------------------------
// Forcing: assume a candidate, follow the singles it causes, look for a contradiction
// ---------------------------------------------------------------------------

type Contradiction = { text: string; placed: number };

const place = (s: State, i: number, d: number): number | null => {
  s.vals[i] = d;
  s.c[i] = 0;
  for (const h of [ROW(i), 9 + COL(i), 18 + BOX(i)]) {
    for (const p of HOUSES[h]) {
      if (s.vals[p] === 0 && s.c[p] & BIT(d)) {
        s.c[p] &= ~BIT(d);
        if (s.c[p] === 0) return p; // that cell has nowhere to go
      }
    }
  }
  return null;
};

const propagate = (s: State): Contradiction | null => {
  let placed = 0;
  for (;;) {
    let progress = false;
    for (let i = 0; i < 81; i++) {
      if (s.vals[i] === 0 && popcount(s.c[i]) === 1) {
        const d = digitsOf(s.c[i])[0];
        const dead = place(s, i, d);
        placed++;
        if (dead !== null) {
          return { text: `${cellName(dead)} would be left with no candidates`, placed };
        }
        progress = true;
      }
    }
    for (let h = 0; h < 27; h++) {
      for (let d = 1; d <= 9; d++) {
        if (HOUSES[h].some(i => s.vals[i] === d)) continue;
        const spots = HOUSES[h].filter(i => s.c[i] & BIT(d));
        if (spots.length === 0) {
          return { text: `${d} would have no place left in ${houseName(h)}`, placed };
        }
        if (spots.length === 1) {
          const dead = place(s, spots[0], d);
          placed++;
          if (dead !== null) {
            return { text: `${cellName(dead)} would be left with no candidates`, placed };
          }
          progress = true;
        }
      }
    }
    if (!progress) return null;
  }
};

/** Assume `digit` in cell `i` and follow the singles; returns why it fails, or null if it doesn't. */
const trialResult = (s: State, i: number, digit: number): Contradiction | null => {
  if (!(s.c[i] & BIT(digit))) return null;
  const trial = cloneState(s);
  const dead = place(trial, i, digit);
  if (dead !== null) {
    return { text: `${cellName(dead)} would be left with no candidates`, placed: 1 };
  }
  return propagate(trial);
};

const trialWhy = (i: number, d: number, result: Contradiction): string =>
  `Suppose ${cellName(i)} were ${d}. Following the forced cells from there, ${result.text}. That can't happen, so ${cellName(i)} is not ${d}.`;

const forcing = (s: State): Step | null => {
  const order = Array.from({ length: 81 }, (_, i) => i)
    .filter(i => s.vals[i] === 0)
    .sort((a, b) => popcount(s.c[a]) - popcount(s.c[b]));
  for (const i of order) {
    for (const d of digitsOf(s.c[i])) {
      const result = trialResult(s, i, d);
      if (!result) continue;
      return {
        name: 'Trial and Contradiction',
        why: trialWhy(i, d, result),
        elims: [[i, BIT(d)]],
        cells: [i],
        deps: [], // worked out when the chain is trimmed
        trial: { cell: i, digit: d },
      };
    }
  }
  return null;
};

// ---------------------------------------------------------------------------
// Driver
// ---------------------------------------------------------------------------

const TECHNIQUES: ((s: State) => Step | null)[] = [
  lockedCandidates,
  s => nakedSubset(s, 2),
  s => hiddenSubset(s, 2),
  s => nakedSubset(s, 3),
  s => hiddenSubset(s, 3),
  s => fish(s, 2),
  turbotFish,
  xyWing,
  xyzWing,
  wWing,
  s => nakedSubset(s, 4),
  s => hiddenSubset(s, 4),
  s => fish(s, 3),
  s => fish(s, 4),
  forcing,
];

const MAX_STEPS = 40;

/**
 * Finds the next digit that follows from a chain of eliminations, or null if
 * even the strongest technique here can't make progress.
 * `board` must come from withReliableNotes: its notes are taken as candidates.
 * `solution` is only used as a safety net: a result that disagrees with it is dropped.
 */
export const findLogicalChain = (board: Board, solution: number[][]): HintResult | null => {
  const base = buildState(board);
  const state = cloneState(base);
  const steps: Step[] = [];
  let single: Single | null = null;

  for (let guard = 0; guard < MAX_STEPS; guard++) {
    single = findSingle(state);
    if (single) break;

    let step: Step | null = null;
    for (const technique of TECHNIQUES) {
      step = technique(state);
      if (step) break;
    }
    if (!step) return null;

    for (const [i, m] of step.elims) {
      state.c[i] &= ~m;
      if (state.c[i] === 0) return null; // would mean the board was already inconsistent
    }
    steps.push(step);
  }
  if (!single) return null;

  const row = ROW(single.idx);
  const col = COL(single.idx);
  if (solution[row][col] !== single.digit) return null;

  // Keep only the steps the final digit depends on. Walking backwards, a step
  // matters if it removed a candidate that is needed; it then needs whatever its
  // own pattern relied on. A dropped step never touches a fact a kept step uses,
  // so each kept step still holds without the ones removed.
  const needed: Mask[] = new Array<Mask>(81).fill(0);
  if (single.house !== undefined) {
    for (const i of HOUSES[single.house]) needed[i] |= BIT(single.digit);
  } else {
    needed[single.idx] = ALL;
  }
  const kept: Step[] = [];
  for (let n = steps.length - 1; n >= 0; n--) {
    let step = steps[n];
    if (!step.elims.some(([i, m]) => needed[i] & m)) continue;

    if (step.trial) {
      // A trial follows singles across the grid. Find which earlier steps it
      // really needs: drop them one at a time while the contradiction survives
      // (more removals can only make a contradiction easier to reach).
      const { cell, digit } = step.trial;
      let support = steps.slice(0, n);
      const outcome = (list: Step[]): Contradiction | null => {
        const test = cloneState(base);
        for (const st of list) for (const [i, m] of st.elims) test.c[i] &= ~m;
        return trialResult(test, cell, digit);
      };
      for (let k = support.length - 1; k >= 0; k--) {
        const rest = support.filter((_, x) => x !== k);
        if (outcome(rest)) support = rest;
      }
      const result = outcome(support);
      if (!result) return null; // shouldn't happen: the full chain worked
      step = { ...step, why: trialWhy(cell, digit, result) };
      for (const st of support) for (const [i, m] of st.elims) needed[i] |= m;
    }

    kept.unshift(step);
    for (const dep of step.deps) for (const i of dep.cells) needed[i] |= dep.mask;
  }
  if (kept.length === 0) return null;

  const names = [...new Set(kept.map(s => s.name))];
  const strategy =
    kept.length === 1
      ? names[0]
      : `Chain: ${names.slice(0, 2).join(' + ')}${names.length > 2 ? ' + …' : ''}`;

  const at = (i: number) => ({ row: ROW(i), col: COL(i) });
  const patternOf = (s: Step): HintPattern => ({
    cells: s.cells.map(i => ({
      ...at(i),
      role: i === s.pivot ? 'pivot' : s.pivot !== undefined ? 'wing' : 'member',
    })),
    links: s.links?.map(([from, to, kind]) => ({ from: at(from), to: at(to), kind })),
  });
  const notation = '(R3C7 means row 3, column 7.)';

  const only = kept.length === 1 ? kept[0] : null;
  const walkthrough: HintStep[] | undefined = only
    ? undefined
    : kept.map((s, n) => ({
        title: s.name,
        text: `${s.why}\nSo: ${describeElims(s.elims)}.${n === 0 ? `\n${notation}` : ''}`,
        pattern: patternOf(s),
        eliminations: s.elims.map(([i, m]) => ({ ...at(i), digits: digitsOf(m) })),
      }));

  const explanation = only
    ? `One deduction unlocks a cell:\n${only.name}: ${only.why} (${describeElims(only.elims)}.)` +
      `\nResult: ${single.text}\n${notation}` +
      (only.trial ? '' : ' The pattern is outlined on the board.')
    : `After these ${kept.length} deductions, ${single.text}`;

  // One deduction: its cells. Several: each step shows its own, so the
  // conclusion only needs the row, column or box where the digit is placed.
  const affected = new Set<number>(
    only ? [...only.cells, ...only.elims.map(([i]) => i)] : single.house !== undefined ? HOUSES[single.house] : []
  );
  affected.delete(single.idx);

  return {
    row,
    col,
    value: single.digit,
    strategy,
    pattern: only && !only.trial ? patternOf(only) : undefined,
    steps: walkthrough,
    explanation,
    action: 'add-value',
    affectedCells: [...affected].map(at),
    highlightedRegions:
      single.house !== undefined
        ? [{ type: single.house < 9 ? 'row' : single.house < 18 ? 'col' : 'block', index: single.house % 9 }]
        : [],
  };
};
