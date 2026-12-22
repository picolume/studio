import { describe, expect, it } from 'vitest';
import { formatLength, setSectionLength } from './drawing';
import { arch, band, inch, inches, strip } from './examples.fixture';
import { mapInstallation } from './installation';
import type { PlanSelection, PlanStroke } from './model';
import {
  addStrokes,
  checkpoints,
  chooseLights,
  describeAddresses,
  layPaths,
  motionFrame,
  motionNotes,
  practiceDots,
  previewCounts,
  recheckSelections,
  removeLights,
  runStrokes,
  startLow,
  sweepTravel,
  upwardSweep,
  type Motion,
} from './motion';

const drawing = inches(arch());
const { lights } = mapInstallation(drawing, strip({ leds: 48 }), 48);
const s = (from: number, to: number): PlanStroke => ({ from, to });
const uprights = [s(1, 18), s(48, 31)];
const tips = [s(15, 18), s(34, 31)];
const top = [s(19, 30)];
const path = (patch: Partial<Motion>): Motion => ({ ...upwardSweep, kind: 'path', trail: 1, ...patch });
const show = (mm: number) => formatLength(mm, 'in');
function at(count: number, motion: Motion = upwardSweep, strokes: PlanStroke[] | null = null) {
  const frame = motionFrame(drawing, lights, strokes, motion, count);
  return describeAddresses(frame.lit.keys());
}

describe('an unspecified request to go up', () => {
  it('sweeps level across the arch and lights the whole top together', () => {
    // The scrub table in ANIMATION-PARTS.md.
    expect([0, 1, 2, 3, 4].map((n) => at(n))).toEqual(['1, 48', '5, 44', '9–10, 39–40', '14, 35', '18–31']);
    expect(motionFrame(drawing, lights, null, upwardSweep, 2).guide! / inch).toBeCloseTo(18);
    expect(at(4.5)).toBe('');
    expect(motionNotes(drawing, lights, null, upwardSweep, show)).toEqual([]);
  });

  it('leaves the timing alone when only some lights take part', () => {
    expect([1, 2, 4].map((n) => at(n, upwardSweep, [s(1, 18)]))).toEqual(['5', '9–10', '18']);
    expect(at(3.9, upwardSweep, top)).toBe('19–30');
    expect(at(2, upwardSweep, top)).toBe('');
    // Fitting to the selection is a separate choice.
    const fit = { ...upwardSweep, fit: true };
    expect(sweepTravel(drawing, chooseLights(lights, tips).lights, fit)!.from / inch).toBeCloseTo(29);
    expect(at(0, fit, tips)).toBe('15, 34');
    expect(motionNotes(drawing, lights, top, fit, show)[0]).toContain('they all light together');
    expect(at(0, { ...fit, angle: 0 }, top)).toBe('19');
  });

  it('fills, holds, repeats and bounces', () => {
    expect(at(2, { ...upwardSweep, fill: true })).toBe('1–10, 39–48');
    expect(at(9, { ...upwardSweep, end: 'hold' })).toBe('18–31');
    expect([4, 5].map((n) => at(n, { ...upwardSweep, end: 'repeat' }))).toEqual(['1, 48', '5, 44']);
    expect([4, 5, 7].map((n) => at(n, { ...upwardSweep, end: 'bounce' }))).toEqual(['18–31', '14, 35', '5, 44']);
    expect([previewCounts(upwardSweep), previewCounts({ ...upwardSweep, end: 'bounce' })]).toEqual([5, 8]);
  });

  it('goes down, sideways and diagonally', () => {
    expect(at(1, { ...upwardSweep, angle: 270 })).toBe('14, 35');
    expect(at(0, { ...upwardSweep, angle: 0 })).toBe('1–19');
    expect(at(4, { ...upwardSweep, angle: 0 })).toBe('30–48');
    expect(at(4, { ...upwardSweep, angle: 45 })).toBe('30–31');
  });

  it('says when a band is too narrow for the spacing', () => {
    expect(motionNotes(drawing, lights, null, { ...upwardSweep, width: inch }, show)[0]).toContain('a 2 in gap');
  });
});

describe('following a path', () => {
  it('runs one spark around the outline, along the top one light at a time', () => {
    const all = [s(1, 18), s(19, 30), s(31, 48)];
    const spark = path({ counts: 47 });
    expect([0, 17, 18, 29, 30, 47].map((n) => at(n, spark, all))).toEqual(['1', '18', '19', '30', '31', '48']);
    expect(at(23, spark)).toBe('24');
    expect(at(20, path({ counts: 47, trail: 3 }))).toBe('19–21');
  });

  it('climbs both uprights together and skips the top', () => {
    const climb = path({ order: 'together' });
    expect([0, 2, 4].map((n) => at(n, climb, uprights))).toEqual(['1, 48', '10, 39', '18, 31']);
    const all = Array.from({ length: 81 }, (_, n) => at(n / 20, climb, uprights)).join();
    expect(all).not.toMatch(/\b(19|2\d|30)\b/);
  });

  it('meets in the middle and opens from it', () => {
    const inward = path({ order: 'inward' });
    expect([at(0, inward, top), at(4, inward, top)]).toEqual(['19, 30', '24–25']);
    expect([at(0, path({ order: 'outward' }), top), at(4, path({ order: 'outward' }), top)]).toEqual([
      '24–25',
      '19, 30',
    ]);
    // An odd count shares one light.
    expect(at(4, inward, [s(19, 29)])).toBe('24');
  });

  it('jumps between separate stretches without touching lights between them', () => {
    const jump = path({ counts: 7 });
    const seen = Array.from({ length: 8 }, (_, n) => at(n, jump, [s(15, 18), s(31, 34)]));
    expect(seen).toEqual(['15', '16', '17', '18', '31', '32', '33', '34']);
  });

  it('lets a shorter path arrive early at one speed', () => {
    const uneven = [s(1, 18), s(48, 40)];
    expect(at(2, path({ order: 'together' }), uneven)).toBe('10, 44');
    expect(at(2, path({ order: 'together', pace: 'speed' }), uneven)).toBe('10, 40');
  });
});

it('counts shared lights once when selections overlap', () => {
  const both = chooseLights(lights, [...uprights, ...tips]);
  expect([both.lights.length, both.outside]).toEqual([36, 12]);
  expect(describeAddresses(chooseLights(lights, tips).lights.map((l) => l.address))).toBe('15–18, 31–34');
});

it('joins stretches picked one section at a time and starts them at the feet', () => {
  let picked = addStrokes([], [s(31, 48)], lights);
  picked = addStrokes(picked, [s(1, 9)], lights);
  picked = addStrokes(picked, [s(10, 18)], lights);
  expect(picked).toEqual([s(31, 48), s(1, 18)]);
  expect(addStrokes(picked, [s(2, 5)], lights)).toEqual(picked);
  expect(addStrokes([s(18, 10)], [s(9, 1)], lights)).toEqual([s(18, 1)]);
  expect(startLow(picked, lights)).toEqual([s(48, 31), s(1, 18)]);
  expect(removeLights([s(18, 1)], [9, 10])).toEqual([s(18, 11), s(8, 1)]);
  expect(removeLights([s(1, 4)], [1, 2, 3, 4])).toEqual([]);
});

describe('the 2026 leg', () => {
  const prop = band();
  const map = mapInstallation(prop.drawing, prop.installation, 164);
  const leg = [s(1, 33), s(50, 34)];
  it('pairs the front climb with the return', () => {
    expect(checkpoints(map.lights, leg)).toEqual([
      [1, 50],
      [17, 42],
      [33, 34],
    ]);
    const climb: Motion = path({ order: 'together', counts: 3.4 });
    const heads = [0, 0.85, 1.7, 2.55, 3.399].map(
      (n) => motionFrame(prop.drawing, map.lights, leg, climb, n).heads,
    );
    expect(heads).toEqual([
      [1, 50],
      [9, 46],
      [17, 42],
      [25, 38],
      [33, 34],
    ]);
  });
  it('keeps all 32 protected lights dark in every motion', () => {
    const wide = [s(1, 164)];
    const { dark, lights: chosen } = chooseLights(map.lights, wide);
    expect([chosen.length, describeAddresses(dark)]).toEqual([132, '51–77, 140–144']);
    expect(motionNotes(prop.drawing, map.lights, wide, upwardSweep, show)[0]).toBe(
      'Lights 51–77, 140–144 stay dark in every show.',
    );
    for (const motion of [
      { ...upwardSweep, fill: true },
      ...(['sequence', 'together', 'inward', 'outward'] as const).map((order) => path({ order, fill: true })),
    ])
      for (const strokes of [null, wide])
        for (let n = 0; n <= 4; n += 0.25)
          for (const a of motionFrame(prop.drawing, map.lights, strokes, motion, n).lit.keys())
            expect(dark).not.toContain(a);
    expect(runStrokes(map.lights)).toEqual([s(1, 33), s(34, 50), s(78, 139), s(145, 164)]);
  });
  it('names active lights that have no height instead of skipping them quietly', () => {
    const runs = prop.installation.runs.map((r) => (r.name === 'Eye' ? { ...r, path: [] } : r));
    const loose = mapInstallation(prop.drawing, { ...prop.installation, runs }, 164);
    expect(motionNotes(prop.drawing, loose.lights, null, upwardSweep, show)[0]).toBe(
      'Lights 145–164 have no drawn position, so the sweep leaves them out.',
    );
    // A path can still reach them in order.
    expect(layPaths(loose.lights, [s(145, 164)], 'sequence')[0]!.lights).toHaveLength(20);
  });
});

it('asks for a new check after a light in the selection moves', () => {
  const named = (name: string, strokes: PlanStroke[]): PlanSelection => ({
    id: name,
    name,
    path: strokes,
    checked: true,
  });
  const wider = inches(setSectionLength(arch(), 1, 26 * inch));
  const after = mapInstallation(wider, strip({ leds: 48 }), 48).lights;
  const all = [named('Left', [s(1, 18)]), named('Tips', tips)];
  expect(recheckSelections(all, lights, after).map((v) => v.checked)).toEqual([true, false]);
  expect(recheckSelections(all, lights, lights)).toEqual(all);
  expect(recheckSelections(all, lights, lights.slice(0, 20)).map((v) => v.checked)).toEqual([true, false]);
});

it('previews on a sketch before anyone knows the strip', () => {
  const dots = practiceDots(drawing);
  expect(dots).toHaveLength(60);
  const frame = motionFrame(drawing, dots, null, { ...upwardSweep, fill: true }, 4);
  expect(frame.lit.size).toBe(60);
  expect(practiceDots(inches())).toEqual([]);
});
