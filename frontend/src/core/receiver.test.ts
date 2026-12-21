import { expect, it } from 'vitest';
import { boundary, fullBudget, hit, minute } from '../../scripts/receiver/projects';
import { layeredBinary, layeredBudget, layeredMinute } from '../../scripts/receiver/layers';
import { lightingDifferences, showBinary } from './binary';
import { compileShow, exportReadiness } from './compile';
import type { Show } from './model';
import { buildFrameContext, performerLeds } from './render';
import { parseShow, serializeShow } from './schema';
import { tempoMapOf } from './tempo';

function compile(show: Show) {
  return compileShow(parseShow(serializeShow(show)));
}

function pixels(show: Show, ms: number, index = 0) {
  return performerLeds(buildFrameContext(show, tempoMapOf(show.tempo), ms), index)!;
}

it('keeps experimental playback files separate from v5 project and file checks', () => {
  const program = layeredMinute();
  const bytes = layeredBinary(program);
  const view = new DataView(bytes.buffer);
  expect(bytes.length).toBe(1824);
  expect(Array.from(bytes.slice(4, 16))).toEqual([6, 0, 32, 0, 164, 0, 200, 18, 56, 0, 76, 49]);
  expect([16, 20, 24, 28].map((i) => view.getUint32(i, true))).toEqual([0, 198000, 310000, 474000]);
  expect(() => parseShow(JSON.stringify(program))).toThrow();
  expect(() => lightingDifferences(compile(hit()).wire, bytes)).toThrow(/v5/);
  expect(layeredBinary(layeredMinute('seven')).length).toBe(1880);
  expect(layeredBinary(layeredBudget()).length).toBe(11288);
});

it('rejects invalid layer data before writing fixed-width records', () => {
  const program = layeredMinute();
  const pulse = program.layers[0]!;
  for (const invalid of [
    { count: 21 },
    { start: pulse.end },
    { fade: 13001 },
    { colors: [0x1000000] },
    { period: 0 },
    { period: 0.1 },
    { kind: 'unknown' },
    { kind: 'protect', colors: [], fade: 1 },
    { kind: 'climb', heights: 1 },
    { kind: 'chase', band: 0 },
  ]) {
    expect(() => layeredBinary({ ...program, layers: [{ ...pulse, ...invalid }] })).toThrow();
  }
  expect(layeredBinary({ ...program, layers: Array(512).fill(pulse) }).length).toBe(28704);
  expect(() => layeredBinary({ ...program, layers: Array(513).fill(pulse) })).toThrow();
});

it('covers every address of the 5:10 hit, including the last single green light and both dark runs', () => {
  const show = hit();
  const result = compile(show);
  expect(exportReadiness(result)).toMatchObject({ canExport: true, format: 5, events: 15, keys: 0, bytes: 2620 });
  expect(result.wire.cues).toEqual([0, 198000, 310000, 474000]);
  const bytes = showBinary(result.wire);
  expect(bytes.length).toBe(2620);
  // Derive the historical bands from the final Drive clock, independently of the recipe.
  const frozen = Math.floor((490772 - 465000) / 60);
  const palette = [
    [0, 255, 40],
    [90, 255, 0],
    [120, 0, 220],
    [190, 55, 255],
    [255, 255, 255],
  ];
  const expected = Array.from({ length: 164 }, (_, i) => {
    if (i < 50) return [0, 255, 0];
    if (i >= 144) return [120, 0, 220];
    if (i >= 77 && i < 139) return palette[Math.floor((i - 77 + frozen) / 7) % 5];
    return [0, 0, 0];
  });
  expect(show.performers).toHaveLength(18);
  for (let p = 0; p < 18; p++) {
    expect(bytes[16 + p * 8 + 4]).toBe(200);
    for (const ms of [310000, 312000, 314999]) expect(pixels(show, ms, p)).toEqual(expected);
  }
  for (const ms of [309999, 315000])
    expect(
      pixels(show, ms)
        .flat()
        .every((v) => v === 0),
    ).toBe(true);
});

it('selects one complete group during a blend or accent and resumes the original clock afterward', () => {
  const plain = minute();
  const layered = minute({ accent: 'seven', overlap: true });
  const wire = compile(layered).wire;
  const gold = wire.events.find((event) => event.color === '#FF8200')!;
  expect(gold.range).toEqual({ offset: 82, count: 7 });
  expect(() => showBinary({ ...wire, events: [gold] })).toThrow(/segment group/);
  expect(pixels(layered, 315500)).toEqual(pixels(plain, 315500));
  expect(pixels(layered, 315500)[82]).not.toEqual([120, 0, 220]);
  for (const ms of [319999, 320300]) expect(pixels(layered, ms)).toEqual(pixels(plain, ms));
  for (const ms of [320000, 320299]) {
    const frame = pixels(layered, ms);
    expect(frame.slice(82, 89)).toEqual(Array(7).fill([255, 130, 0]));
    expect(frame.filter((rgb) => rgb.some(Boolean))).toHaveLength(7);
    expect(pixels(plain, ms)[0]).toEqual([0, 200, 0]);
  }
});

it.each([
  [512, 0, ''],
  [513, 0, 'event-limit'],
  [512, 1024, ''],
  [512, 1025, 'key-limit'],
] as const)('checks the whole file with %i events and %i keys', (events, keys, error) => {
  const result = compile(boundary(events, keys));
  const report = exportReadiness(result);
  expect(report).toMatchObject({ events, keys, canExport: !error });
  expect(report.issues.map((issue) => issue.code)).toEqual(error ? [error] : []);
  if (error) expect(() => showBinary(result.wire)).toThrow(keys ? /keyframe limit/ : /event limit/);
  else expect(showBinary(result.wire).length).toBe(report.bytes);
});

it('counts other scenes, the accent and the post-show hold when costing 70 ms placements', () => {
  const project = compile(fullBudget());
  expect(exportReadiness(project)).toMatchObject({ canExport: true, events: 222, bytes: 13384 });
  expect(project.eventsPerClip).toMatchObject({ hit: 15, climb: 6, settle: 6, fast: 6, resume: 6, gold: 3 });
  const dense = compile(fullBudget(true));
  expect(exportReadiness(dense)).toMatchObject({ canExport: false, events: 222 - 6 + 286 * 6 });
  expect(dense.diagnostics.map((d) => d.code)).toEqual(['event-limit']);
  expect(() => showBinary(dense.wire)).toThrow(/event limit/);
});
