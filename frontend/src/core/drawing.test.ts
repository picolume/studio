import { describe, expect, it } from 'vitest';
import {
  appendCorner,
  canvasRoute,
  closeLine,
  curveThrough,
  DrawingConflict,
  flipPiece,
  formatLength,
  mirrorCopy,
  mirrorJoin,
  MM,
  moveCorner,
  openLine,
  parseLength,
  pieceLength,
  placeCorner,
  pointOnSection,
  removeCorner,
  reversePiece,
  sectionDirection,
  sectionLength,
  setCorner,
  setSectionCurve,
  setSectionDirection,
  setSectionLength,
  splitSection,
  toggleSectionLock,
  tracePiece,
} from './drawing';
import type { PlanLine, PlanOval } from './model';
import { ledPositions, routeLength } from './props';

const inch = MM.in;
/** The practice arch, 36 up, 24 across and 36 down, entered as typed lengths. */
function arch(locked = true): PlanLine {
  let line: PlanLine = {
    kind: 'line',
    id: 'arch',
    closed: false,
    corners: [{ x: 0, y: 0, fixed: false }],
    sections: [],
  };
  for (const [name, x, y] of [
    ['Left', 0, 36],
    ['Top', 24, 36],
    ['Right', 24, 0],
  ] as const)
    line = appendCorner(line, { x: x * inch, y: y * inch }, name, locked);
  return line;
}
const lengths = (line: PlanLine) => line.sections.map((_, i) => +(sectionLength(line, i) / inch).toFixed(6));
const places = (line: PlanLine) =>
  line.corners.map((c) => [+(c.x / inch).toFixed(6) || 0, +(c.y / inch).toFixed(6) || 0]);
function conflict(edit: () => unknown) {
  try {
    edit();
  } catch (e) {
    if (e instanceof DrawingConflict) return e.releases;
    throw e;
  }
  throw Error('Expected a conflict');
}

describe('typed lengths', () => {
  it.each([
    ['36', 'in', 36 * 25.4],
    ['3 ft', 'in', 914.4],
    ['3', 'ft', 914.4],
    [`3'2"`, 'in', 38 * 25.4],
    ['3 ft 2 1/2 in', 'mm', 38.5 * 25.4],
    ['3 ft 2', 'cm', 38 * 25.4],
    ['1/2', 'in', 12.7],
    ['31/2 in', 'in', 15.5 * 25.4],
    ['.5in', 'mm', 12.7],
    ['914.4 mm', 'in', 914.4],
    ['-2 cm', 'in', -20],
  ] as const)('reads %s with %s selected', (text, unit, mm) => {
    expect(parseLength(text, unit)).toBeCloseTo(mm, 6);
  });
  it.each(['', '-', 'three', '3 4', '1/0', '3 in 2 ft', '1e3', '3 ft 2 in 1', '2 mm 3'])('refuses %j', (text) => {
    expect(parseLength(text, 'in')).toBeNull();
  });
  it('shows the same length in each unit', () => {
    expect(formatLength(914.4, 'in')).toBe('36 in');
    expect(formatLength(914.4, 'ft')).toBe('3 ft');
    expect(formatLength(38.5 * 25.4, 'ft')).toBe('3 ft 2.5 in');
    expect(formatLength(11.99999 * 25.4, 'ft')).toBe('1 ft');
    expect(formatLength(914.4, 'cm')).toBe('91.44 cm');
    expect(formatLength(-914.4, 'mm')).toBe('-914.4 mm');
    expect(formatLength(-0.00001, 'in')).toBe('0 in');
  });
});

describe('linked dimensions', () => {
  it('widens the top while both legs keep their length and direction', () => {
    const base = arch();
    const wide = setSectionLength(base, 1, 26 * inch);
    expect(lengths(wide)).toEqual([36, 26, 36]);
    expect(places(wide)).toEqual([
      [0, 0],
      [0, 36],
      [26, 36],
      [26, 0],
    ]);
    expect(sectionDirection(wide, 2)).toBeCloseTo(270);
    expect(pieceLength(wide) / inch).toBeCloseTo(98);
    expect(lengths(base)).toEqual([36, 24, 36]);
  });
  it('reports a fixed foot and lets it be released', () => {
    const base = setCorner(arch(), 3, { fixed: true });
    expect(conflict(() => setSectionLength(base, 1, 26 * inch))).toEqual([{ kind: 'corner', index: 3 }]);
    expect(lengths(setSectionLength(setCorner(base, 3, { fixed: false }), 1, 26 * inch))).toEqual([36, 26, 36]);
  });
  it('moves a corner without losing the lengths around it', () => {
    const moved = moveCorner(arch(), 1, { x: 6 * inch, y: 40 * inch });
    expect(lengths(moved)).toEqual([36, 24, 36]);
    expect(places(moved)[0]).toEqual([0, 0]);
    expect(places(moved)[1]).not.toEqual([0, 36]);
    // Unlocking one neighbor lets the far corner stay where it was.
    const free = moveCorner(toggleSectionLock(arch(), 1), 1, { x: 6 * inch, y: 40 * inch });
    expect(lengths(free)[0]).toBe(36);
    expect(places(free).slice(2)).toEqual(places(arch()).slice(2));
  });
  it('requires typed coordinates to be reachable', () => {
    const top = { x: 0, y: 40 * inch };
    expect(conflict(() => placeCorner(arch(), 1, top))).toEqual([
      { kind: 'section', index: 0 },
      { kind: 'section', index: 1 },
    ]);
    expect(places(placeCorner(arch(false), 1, top))[1]).toEqual([0, 40]);
    expect(conflict(() => moveCorner(setCorner(arch(), 1, { fixed: true }), 1, top))).toEqual([
      { kind: 'corner', index: 1 },
    ]);
  });
  it('keeps a rectangle square when one side changes', () => {
    let box = closeLine(arch(false), 'Bottom');
    box = setSectionLength(box, 0, 40 * inch);
    expect(places(box)).toEqual(
      [
        [0, 0],
        [0, 40],
        [24, 40],
        [24, 0],
      ].map(([x, y], i) => (i ? [x, y] : [0, 0])),
    );
    expect(lengths(box)).toEqual([40, 24, 40, 24]);
    const locked = [1, 2, 3].reduce(toggleSectionLock, box);
    expect(conflict(() => setSectionLength(locked, 0, 50 * inch))).toEqual([
      { kind: 'section', index: 1 },
      { kind: 'section', index: 2 },
      { kind: 'section', index: 3 },
    ]);
    expect(() => moveCorner(locked, 1, { x: 5, y: 5 })).toThrow(DrawingConflict);
  });
  it('never breaks a lock over many random edits', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = (n: number) => Math.floor(random() * n);
    let applied = 0,
      refused = 0;
    for (let run = 0; run < 60; run++) {
      let line = run % 2 ? closeLine(arch(false), 'Bottom') : arch(false);
      for (let i = 0; i < line.sections.length; i++) if (random() < 0.5) line = toggleSectionLock(line, i);
      if (random() < 0.5) line = setCorner(line, pick(line.corners.length), { fixed: true });
      for (let step = 0; step < 40; step++) {
        const i = pick(line.sections.length);
        const kind = pick(4);
        const before = line;
        try {
          if (kind === 0)
            line = moveCorner(line, pick(line.corners.length), { x: random() * 900, y: random() * 900 });
          else if (kind === 1) line = setSectionDirection(line, i, random() * 360);
          else if (kind === 2) line = setSectionCurve(line, i, Math.round(random() * 400 - 200));
          else line = setSectionLength(line, i, 100 + random() * 900);
          applied++;
        } catch (e) {
          expect(line).toBe(before);
          refused++;
          continue;
        }
        before.sections.forEach((s, k) => {
          if (s.locked && !(kind === 3 && k === i))
            expect(sectionLength(line, k)).toBeCloseTo(sectionLength(before, k), 5);
        });
        before.corners.forEach((c, k) => {
          if (c.fixed) expect(line.corners[k]).toEqual(c);
        });
      }
    }
    expect(applied).toBeGreaterThan(500);
    expect(refused).toBeGreaterThan(50);
  });
});

describe('curves and loops', () => {
  it('measures along a curve and separately from end to end', () => {
    const half = setSectionCurve(arch(false), 1, 180);
    expect(sectionLength(half, 1) / inch).toBeCloseTo(12 * Math.PI);
    // Travel is left to right, so a left turn sags below the line.
    expect(pointOnSection(half, 1, 0.5).y / inch).toBeCloseTo(24);
    expect(pointOnSection(half, 1, 1).x).toBeCloseTo(half.corners[2]!.x);
    const arched = setSectionCurve(arch(false), 1, -180);
    expect(pointOnSection(arched, 1, 0.5).y / inch).toBeCloseTo(48);
    expect(curveThrough(arched, 1, { x: 12 * inch, y: 48 * inch })).toBe(-180);
    expect(curveThrough(arched, 1, { x: 12 * inch, y: 36.1 * inch })).toBe(0);
  });
  it('bends a locked section without changing its length', () => {
    const bent = setSectionCurve(arch(), 1, -90);
    expect(lengths(bent)).toEqual([36, 24, 36]);
    expect(bent.corners[2]!.x / inch).toBeLessThan(24);
    expect(places(setSectionCurve(bent, 1, 0))).toEqual(places(arch()));
  });
  it('splits a curve in place and removes a corner', () => {
    const curved = setSectionCurve(arch(), 1, -120);
    const split = splitSection(curved, 1, 0.25, 'Top 2');
    expect(split.sections).toHaveLength(4);
    expect(lengths(split)).toEqual([36, 6, 18, 36]);
    const a = ledPositions(tracePiece(curved, 4000), 48),
      b = ledPositions(tracePiece(split, 4000), 48);
    a.forEach((p, i) => expect(Math.hypot(p.x - b[i]!.x, p.y - b[i]!.y)).toBeLessThan(1));
    const plain = removeCorner(split, 2);
    expect(plain.sections.map((s) => [s.name, s.locked, s.curve])).toEqual([
      ['Left', true, 0],
      ['Top', false, 0],
      ['Right', true, 0],
    ]);
    expect(removeCorner(arch(), 0).sections.map((s) => s.name)).toEqual(['Top', 'Right']);
  });
  it('closes and opens a shape', () => {
    const base = arch();
    const closed = closeLine(base, 'Bottom');
    expect(lengths(closed)).toEqual([36, 24, 36, 24]);
    expect(tracePiece(closed)[0]).toEqual(tracePiece(closed).at(-1));
    expect(openLine(closed)).toEqual(base);
    expect(removeCorner(closed, 0).sections.map((s) => s.name)).toEqual(['Top', 'Right', 'Bottom']);
    const triangle = removeCorner(closed, 0);
    expect(removeCorner(triangle, 1)).toMatchObject({ closed: false });
    expect(() => closeLine(removeCorner(arch(), 0) && removeCorner(removeCorner(arch(), 0), 0), 'x')).toThrow();
  });
  it('spaces 20 lights evenly around an oval without doubling the seam', () => {
    const oval: PlanOval = {
      kind: 'oval',
      id: 'eye',
      name: 'Eye',
      x: 100,
      y: 200,
      width: 400,
      height: 200,
      rotation: 30,
      start: 90,
      clockwise: true,
    };
    const points = tracePiece(oval);
    expect(routeLength(points).at(-1)! / pieceLength(oval)).toBeCloseTo(1, 3);
    const lights = ledPositions(points, 20);
    const gaps = lights.map((p, i) => Math.hypot(p.x - lights[(i + 1) % 20]!.x, p.y - lights[(i + 1) % 20]!.y));
    expect(Math.min(...gaps) / Math.max(...gaps)).toBeGreaterThan(0.95);
    // Clockwise from the top moves toward the right of the tilted oval first.
    const back = tracePiece(reversePiece(oval));
    expect(back[0]).toEqual(points[0]);
    expect(back[1]!.x).toBeCloseTo(points.at(-2)!.x);
    const flipped = tracePiece(flipPiece(oval, 0));
    flipped.forEach((p, i) => {
      expect(p.x).toBeCloseTo(-points[i]!.x);
      expect(p.y).toBeCloseTo(points[i]!.y);
    });
  });
});

describe('mirroring', () => {
  it('completes the second side without reversing the first', () => {
    const side = removeCorner(arch(), 3);
    const half = setSectionLength(side, 1, 12 * inch);
    const whole = mirrorJoin(half);
    expect(whole.sections.map((s) => s.name)).toEqual(['Left', 'Top', 'Top mirror', 'Left mirror']);
    expect(lengths(whole)).toEqual([36, 12, 12, 36]);
    expect(places(whole).at(-1)).toEqual([24, 0]);
    expect(whole.corners.slice(0, 3)).toEqual(half.corners);
  });
  it('makes an independent copy and keeps the travel order', () => {
    const curved = setSectionCurve(arch(), 0, 40);
    const copy = mirrorCopy(setCorner(curved, 0, { fixed: true }), 30 * inch, 'copy') as PlanLine;
    expect(copy.id).toBe('copy');
    expect(copy.corners[0]).toEqual({ x: 60 * inch, y: 0, fixed: false });
    expect(copy.sections[0]).toMatchObject({ name: 'Left mirror', curve: -40, locked: true });
    expect(lengths(copy)).toEqual(lengths(curved));
  });
  it('reverses twice to the original', () => {
    const line = setSectionCurve(arch(), 1, 70);
    expect(reversePiece(reversePiece(line))).toEqual(line);
    const closed = closeLine(line, 'Bottom');
    expect(reversePiece(reversePiece(closed))).toEqual(closed);
    expect((reversePiece(closed) as PlanLine).corners[0]).toEqual(closed.corners[0]);
  });
});

it('fits the profile canvas with the drawn proportions and its corner limit', () => {
  const route = canvasRoute({ unit: 'in', pieces: [arch()] });
  expect(route).toHaveLength(4);
  const [a, b, c] = route as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
  expect(a.y).toBeGreaterThan(b.y);
  expect((c.x - b.x) / (a.y - b.y)).toBeCloseTo(24 / 36);
  let many = arch();
  for (let i = 0; i < 100; i++) many = splitSection(many, i, 1 / (101 - i), 'S' + i);
  many = setSectionCurve(many, 101, 90);
  expect(canvasRoute({ unit: 'in', pieces: [many] }).length).toBeLessThanOrEqual(128);
  expect(() => canvasRoute({ unit: 'in', pieces: [arch(), { ...arch(), id: 'b' }] })).toThrow(/one connected/);
});
