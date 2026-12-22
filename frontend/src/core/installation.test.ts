import { describe, expect, it } from 'vitest';
import {
  appendCorner,
  closeLine,
  mirrorCopy,
  MM,
  removeCorner,
  reversePiece,
  sectionLength,
  setSectionCurve,
  setSectionLength,
  splitSection,
} from './drawing';
import {
  addLegs,
  addRun,
  centerRun,
  describeMove,
  editRun,
  emptyInstallation,
  followDrawing,
  mapInstallation,
  movedLights,
  moveRun,
  removePin,
  reverseLegs,
  setPin,
  unresolvedMap,
  type LightMap,
} from './installation';
import type { PlanDrawing, PlanInstallation, PlanLine, PlanOval, PlanRun, PropPlan } from './model';
import { partsByRun, planProfile, unresolvedPlan } from './plans';
import { profileLights, routeStrokes } from './props';
import { profileSchema } from './schema';

const inch = MM.in;
function line(id: string, names: string[], ...points: [number, number][]): PlanLine {
  let out: PlanLine = { kind: 'line', id, closed: false, corners: [], sections: [] };
  points.forEach(([x, y], i) => (out = appendCorner(out, { x: x * inch, y: y * inch }, names[i - 1] ?? '', true)));
  return { ...out, sections: out.sections.map((s) => ({ ...s, id: id + ':' + s.name })) };
}
const inches = (...pieces: PlanDrawing['pieces']): PlanDrawing => ({ unit: 'in', pieces });
const arch = () => line('arch', ['Left', 'Top', 'Right'], [0, 0], [0, 36], [24, 36], [24, 0]);
const strip = (patch: Partial<PlanRun> = {}, drawing = inches(arch())) =>
  editRun(addRun(emptyInstallation(), drawing, 'run'), 'run', {
    spacing: 2 * inch,
    start: inch,
    end: inch,
    ...patch,
  });
const sections = (map: LightMap, run = 0) =>
  map.runs[run]!.sections.map((s) => [
    s.name,
    s.first,
    s.last,
    s.count,
    +(s.from! / inch).toFixed(4),
    +(s.to! / inch).toFixed(4),
  ]);
const conflicts = (map: LightMap) => map.issues.filter((i) => i.kind === 'conflict').map((i) => i.message);
const notes = (map: LightMap) => map.issues.filter((i) => i.kind === 'note').map((i) => i.message);
const spot = (map: LightMap, address: number) => {
  const { point } = map.lights.find((l) => l.address === address)!;
  return point && [+(point.x / inch).toFixed(4), +(point.y / inch).toFixed(4)];
};

describe('the practice arch', () => {
  it('predicts 48 lights at two inches with one inch clear at each end', () => {
    const map = mapInstallation(inches(arch()), strip(), null);
    expect(map).toMatchObject({ total: 48, estimated: true, active: 48, dark: 0, issues: [] });
    expect(sections(map)).toEqual([
      ['Left', 1, 18, 18, 1, 35],
      ['Top', 19, 30, 12, 37, 59],
      ['Right', 31, 48, 18, 61, 95],
    ]);
    // No light sits on the first turn.
    expect(spot(map, 18)).toEqual([0, 35]);
    expect(spot(map, 19)).toEqual([1, 36]);
    expect(map.runs[0]!.tail! / inch).toBeCloseTo(1);
    // A prediction is not a count.
    expect(unresolvedMap(map)).toEqual(['counted lights in every run']);
  });

  it('fits 49 after the top grows by two inches while the strip is still open', () => {
    const drawing = inches(setSectionLength(arch(), 1, 26 * inch));
    const map = mapInstallation(drawing, strip(), null);
    expect(map.total).toBe(49);
    expect(sections(map).map((s) => s.slice(0, 4))).toEqual([
      ['Left', 1, 18, 18],
      ['Top', 19, 31, 13],
      ['Right', 32, 49, 18],
    ]);
  });

  it('keeps a 48-light strip at 48, reports the spare length and flags light 31', () => {
    const fixed = strip({ leds: 48 });
    const before = inches(arch()),
      after = inches(setSectionLength(arch(), 1, 26 * inch));
    const old = mapInstallation(before, fixed, 48),
      map = mapInstallation(after, fixed, 48);
    expect(old.issues).toEqual([]);
    expect(map).toMatchObject({ total: 48, estimated: false });
    expect(map.lights.at(-1)).toMatchObject({ address: 48 });
    expect(map.lights.at(-1)!.distance! / inch).toBeCloseTo(95);
    expect(notes(map)).toEqual(['49 lights would fit in Run 1. It has 48, which leaves 3 in at the end.']);
    expect(conflicts(map)).toEqual([]);
    const moves = movedLights(old, map);
    expect(moves.map((m) => describeMove(m, before, after))).toEqual(['Light 31 moved from Right to Top.']);
    expect(movedLights(old, old)).toEqual([]);
  });

  it('puts lights 18 and 31 on the corners when the run is centered', () => {
    const drawing = inches(setSectionLength(arch(), 1, 26 * inch));
    const fixed = strip({ leds: 48 });
    const patch = centerRun(mapInstallation(drawing, fixed, 48).runs[0]!)!;
    expect(patch.start! / inch).toBeCloseTo(2);
    const map = mapInstallation(drawing, editRun(fixed, 'run', patch), 48);
    expect(map.runs[0]!.tail! / inch).toBeCloseTo(2);
    expect(map.lights.filter((l) => l.corner).map((l) => l.address)).toEqual([18, 31]);
    expect(notes(map)).toContain('Light 31 sits on a corner. Decide which part it belongs to.');
  });

  it('keeps a light recorded on the right leg and reports the disagreement', () => {
    const drawing = inches(setSectionLength(arch(), 1, 26 * inch));
    const recorded = setPin(strip({ leds: 48 }), { address: 31, section: 'arch:Right', from: 'start', at: inch });
    expect(conflicts(mapInstallation(inches(arch()), recorded, 48))).toEqual([]);
    const map = mapInstallation(drawing, recorded, 48);
    expect(spot(map, 31)).toEqual([26, 35]);
    expect(spot(map, 18)).toEqual([0, 35]);
    expect(spot(map, 30)).toEqual([23, 36]);
    expect(conflicts(map)).toEqual([
      'Lights 1 and 31 are 62 in apart. At 2 in spacing they would be 60 in apart. Check the route, or measure light 31 again.',
    ]);
    expect(unresolvedMap(map)).toEqual(['answers to the light map conflicts']);
  });

  it('feeds from the other end without moving the drawing', () => {
    const run = strip();
    const map = mapInstallation(
      inches(arch()),
      editRun(run, 'run', { path: reverseLegs(run.runs[0]!.path) }),
      null,
    );
    expect(sections(map).map((s) => s.slice(0, 3))).toEqual([
      ['Right', 1, 18],
      ['Top', 19, 30],
      ['Left', 31, 48],
    ]);
    expect(spot(map, 1)).toEqual([24, 1]);
    expect(conflicts(map)).toEqual([]);
  });

  it('says when a counted strip is too long or runs into the clear end', () => {
    const over = mapInstallation(inches(arch()), strip({ leds: 50 }), null);
    expect(conflicts(over)).toEqual([
      '2 lights in Run 1 do not fit on the drawn path. The last light would be 99 in along a 96 in path.',
    ]);
    expect(over.lights.at(-1)).toMatchObject({ address: 50, point: null, section: null });
    expect(conflicts(mapInstallation(inches(arch()), strip({ leds: 48, end: 2 * inch }), null))).toEqual([
      'Run 1 leaves 1 in after its last light. 2 in should stay clear.',
    ]);
    expect(conflicts(mapInstallation(inches(arch()), strip({ leds: 48 }), 60))).toEqual([
      'The runs end at 48, but the LED count is 60.',
    ]);
  });
});

describe('measured lights', () => {
  const corner = (height: number): PlanDrawing => ({
    unit: 'mm',
    pieces: [
      {
        ...line('c', ['Up', 'Across'], [0, 0], [0, height / inch], [300 / inch, height / inch]),
      },
    ],
  });
  function measured(): PlanInstallation {
    let i = editRun(addRun(emptyInstallation(), corner(500), 'r'), 'r', { leds: 17, spacing: 50 });
    i = setPin(i, { address: 11, section: 'c:Across', from: 'start', at: 0 });
    return setPin(i, { address: 17, section: 'c:Across', from: 'end', at: 0 });
  }
  it('counts a shared corner once across 17 lights', () => {
    const map = mapInstallation(corner(500), measured(), 17);
    expect(conflicts(map)).toEqual([]);
    expect(map.total).toBe(17);
    expect(map.lights[10]!.point).toEqual({ x: 0, y: expect.closeTo(500) });
    expect(map.lights[16]!.point!.x).toBeCloseTo(300);
  });
  it('keeps light 11 on the bend at 520 mm and reports the spacing', () => {
    const map = mapInstallation(corner(520), measured(), 17);
    expect(map.lights[10]!.point!.y).toBeCloseTo(520);
    expect(map.lights[16]!.point!.x).toBeCloseTo(300);
    // The strip keeps its spacing, so the gap shows up next to the recorded light.
    expect(map.lights[1]!.point!.y).toBeCloseTo(50);
    expect(map.lights[9]!.point!.y).toBeCloseTo(450);
    expect(map.lights[11]!.point!.x).toBeCloseTo(50);
    expect(conflicts(map)).toEqual([
      'Lights 1 and 11 are 520 mm apart. At 50 mm spacing they would be 500 mm apart. Check the route, or measure light 11 again.',
    ]);
  });
  it('spreads a counted run between its measured lights only', () => {
    let i = strip({ leds: 12, spacing: null, start: 0, end: 0 });
    i = setPin(i, { address: 6, section: 'arch:Left', from: 'start', at: 30 * inch });
    i = setPin(i, { address: 10, section: 'arch:Top', from: 'start', at: 2 * inch });
    const map = mapInstallation(inches(arch()), i, null);
    expect(map.lights.slice(5, 10).map((l) => +(l.distance! / inch).toFixed(4))).toEqual([30, 32, 34, 36, 38]);
    expect(map.lights.at(-1)!.distance! / inch).toBeCloseTo(96);
    const swapped = setPin(i, { address: 10, section: 'arch:Left', from: 'start', at: 20 * inch });
    expect(conflicts(mapInstallation(inches(arch()), swapped, null))[0]).toContain(
      'Light 10 was recorded before light 6',
    );
    expect(removePin(swapped, 10).pins.map((p) => p.address)).toEqual([6]);
  });
  it('spaces 11 open lights with 10 gaps and 20 loop lights with 20', () => {
    const open = line('o', ['Edge'], [0, 0], [500 / inch, 0]);
    const eleven = strip({ leds: 11, spacing: null, start: 0, end: 0 }, inches(open));
    expect(mapInstallation(inches(open), eleven, null).runs[0]!.implied).toBeCloseTo(50);
    const square = closeLine(arch(), 'Bottom');
    const twenty = strip({ leds: 20, spacing: null, start: 0, end: 0 }, inches(square));
    const map = mapInstallation(inches(square), twenty, null);
    expect(map.runs[0]!.implied! / inch).toBeCloseTo(6);
    expect(new Set(map.lights.map((l) => JSON.stringify(l.point))).size).toBe(20);
  });
  it('asks again about lights that lost their section or their place', () => {
    let i = setPin(strip({ leds: 48 }), { address: 40, section: 'gone', from: 'start', at: 0 });
    i = setPin(i, { address: 60, section: 'arch:Top', from: 'start', at: 0 });
    i = setPin(i, { address: 5, section: 'arch:Left', from: 'start', at: 40 * inch });
    const messages = conflicts(mapInstallation(inches(arch()), i, null)).join('\n');
    expect(messages).toContain('Light 40 was recorded on a section that is gone');
    expect(messages).toContain('no run there has a light 60');
    expect(messages).toContain('Light 5 was recorded 40 in along Left, which is only 36 in long');
  });
});

/** Reported 2026 wiring. The shape is only a sketch, as it is in the notes. */
function band(): { drawing: PlanDrawing; installation: PlanInstallation } {
  const eye: PlanOval = {
    kind: 'oval',
    id: 'eye',
    name: 'Eye',
    x: 40 * inch,
    y: 50 * inch,
    width: 10 * inch,
    height: 6 * inch,
    rotation: 0,
    start: 0,
    clockwise: true,
  };
  const shield = closeLine(line('shield', ['A', 'B', 'C'], [30, 0], [20, 20], [30, 40], [40, 20]), 'D');
  const drawing = inches(line('leg', ['Shin', 'Thigh'], [0, 0], [3, 20], [0, 40]), shield, eye);
  const run = (name: string, leds: number, patch: Partial<PlanRun>): PlanRun => ({
    id: name,
    name,
    use: 'show',
    back: false,
    first: null,
    leds,
    spacing: null,
    start: 0,
    end: 0,
    path: [],
    ...patch,
  });
  const leg = [
    { section: 'leg:Shin', reverse: false },
    { section: 'leg:Thigh', reverse: false },
  ];
  return {
    drawing,
    installation: {
      pins: [],
      runs: [
        run('Leg up', 33, { first: 1, path: leg }),
        run('Leg down', 17, { first: 34, back: true, path: reverseLegs(leg) }),
        run('Route to shield', 27, { first: 51, use: 'dark', back: true }),
        run('Shield', 62, {
          first: 78,
          path: shield.sections.map((s) => ({ section: s.id, reverse: false })),
        }),
        run('Route to eye', 5, { first: 140, use: 'dark', back: true }),
        run('Eye', 20, { first: 145, path: [{ section: 'eye', reverse: false }] }),
      ],
    },
  };
}
describe('the 2026 prop', () => {
  it('reconciles 164 addresses as 132 active and 32 dark', () => {
    const { drawing, installation } = band();
    const map = mapInstallation(drawing, installation, 164);
    expect(map).toMatchObject({ total: 164, active: 132, dark: 32, estimated: false });
    expect(conflicts(map)).toEqual([]);
    expect(map.lights.map((l) => l.address)).toEqual(Array.from({ length: 164 }, (_, i) => i + 1));
    expect(map.lights.filter((l) => l.dark).map((l) => l.address)).toEqual([
      ...Array.from({ length: 27 }, (_, i) => 51 + i),
      ...Array.from({ length: 5 }, (_, i) => 140 + i),
    ]);
    // 115 on the front, 17 on the back and 32 without a drawn position.
    expect(map.lights.filter((l) => l.point && !l.back)).toHaveLength(115);
    expect(map.lights.filter((l) => l.point && l.back)).toHaveLength(17);
    // Matching landmarks on the two leg runs.
    for (const [a, b] of [
      [1, 50],
      [17, 42],
      [33, 34],
    ])
      expect(spot(map, a!)).toEqual(spot(map, b!));
  });
  it('shows an overlap at 140 when the shield grows and moves nobody else', () => {
    const { drawing, installation } = band();
    const map = mapInstallation(drawing, editRun(installation, 'Shield', { leds: 63 }), 164);
    expect(conflicts(map)).toEqual([
      'Shield reaches 140, but Route to eye starts at 140. Check which boundary was counted.',
    ]);
    expect(map.runs.slice(4).map((r) => [r.first, r.last])).toEqual([
      [140, 144],
      [145, 164],
    ]);
    const short = mapInstallation(drawing, editRun(installation, 'Shield', { leds: 60 }), 164);
    expect(conflicts(short)).toEqual(['Lights 138–139 are not in any run. Add a dark run if they exist.']);
  });
  it('gives a plain wire no addresses', () => {
    const { drawing, installation } = band();
    const wired = editRun(
      editRun(installation, 'Route to shield', { use: 'wire', first: null, leds: null }),
      'Shield',
      {
        first: null,
      },
    );
    const map = mapInstallation(drawing, wired, null);
    expect(map.runs[3]).toMatchObject({ first: 51, last: 112 });
    expect(conflicts(map)).toEqual(['Lights 113–139 are not in any run. Add a dark run if they exist.']);
  });
  it('leaves later addresses open while an earlier count is unknown', () => {
    const { drawing, installation } = band();
    let open = editRun(installation, 'Leg down', { leds: null });
    open = editRun(open, 'Route to shield', { first: null });
    const map = mapInstallation(drawing, open, null);
    expect(map.total).toBeNull();
    expect(map.runs[2]).toMatchObject({ first: null, last: null, count: 27 });
    expect(map.runs[3]).toMatchObject({ first: 78, last: 139 });
  });

  const plan = (): PropPlan => ({
    id: 'band',
    name: '2026',
    ...band(),
    ledCount: 164,
    ledType: 0,
    colorOrder: 0,
    brightnessCap: 200,
    parts: [{ name: 'Strip', leds: 164 }],
  });
  it('creates a profile that keeps every mapped position', () => {
    expect(unresolvedPlan(plan())).toEqual([]);
    const profile = planProfile(
      { ...plan(), parts: partsByRun(mapInstallation(plan().drawing, plan().installation, 164)) },
      'p',
    );
    expect(profileSchema.parse(profile)).toEqual(profile);
    expect(profile.design!.parts.map((p) => p.leds)).toEqual([33, 17, 27, 62, 5, 20]);
    const lights = profileLights(profile.design!, 164);
    expect(lights[0]).toEqual(lights[49]);
    expect(lights.slice(50, 77).every((l) => l === null)).toBe(true);
    // A different length cannot reuse the map.
    expect(profileLights(profile.design!, 48)).toHaveLength(48);
    const strokes = routeStrokes(profile.design!, 164, 128);
    expect(strokes).toHaveLength(128);
    const longest = Math.max(...strokes.map((s) => (s ? Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y) : 0)));
    expect(longest).toBeLessThan(40);
  });
  it('needs runs before separate pieces can become a profile', () => {
    expect(unresolvedPlan({ ...plan(), installation: emptyInstallation() })).toEqual([
      'runs that connect the pieces',
    ]);
  });
});

describe('following drawing edits', () => {
  const pinned = () => {
    let i = strip({ leds: 48 });
    i = setPin(i, { address: 10, section: 'arch:Left', from: 'start', at: 19 * inch });
    i = setPin(i, { address: 16, section: 'arch:Left', from: 'end', at: 5 * inch });
    return setPin(i, { address: 25, section: 'arch:Top', from: 'end', at: 11 * inch });
  };
  const same = (a: LightMap, b: LightMap) =>
    a.lights.forEach((l, i) => {
      expect(b.lights[i]!.point!.x).toBeCloseTo(l.point!.x, 4);
      expect(b.lights[i]!.point!.y).toBeCloseTo(l.point!.y, 4);
    });
  it.each([0.2, 0.5, 0.9])('keeps every light when a section is split at %s', (t) => {
    for (const flipped of [false, true]) {
      const before = inches(setSectionCurve(arch(), 0, 40));
      let i = pinned();
      if (flipped) i = { pins: [], runs: editRun(i, 'run', { path: reverseLegs(i.runs[0]!.path) }).runs };
      const after = inches(splitSection(before.pieces[0] as PlanLine, 0, t, 'Upper'));
      const next = followDrawing(i, before, after, 'split');
      const a = mapInstallation(before, i, 48),
        b = mapInstallation(after, next, 48);
      expect(b.runs[0]!.sections).toHaveLength(4);
      expect(conflicts(b)).toEqual(conflicts(a));
      same(a, b);
      expect(movedLights(a, b)).toEqual([]);
    }
  });
  it('keeps the strip in place when the drawing direction is reversed', () => {
    for (const piece of [arch(), closeLine(arch(), 'Bottom')]) {
      const before = inches(piece),
        after = inches(reversePiece(piece));
      const i = pinned();
      const next = followDrawing(i, before, after, 'reverse');
      same(mapInstallation(before, i, 48), mapInstallation(after, next, 48));
    }
  });
  it('joins two sections and asks about lights recorded on them', () => {
    const before = inches(arch()),
      after = inches(removeCorner(arch(), 1));
    const next = followDrawing(pinned(), before, after, 'join');
    expect(next.runs[0]!.path).toHaveLength(2);
    expect(conflicts(mapInstallation(after, next, 48)).filter((m) => m.includes('is gone'))).toHaveLength(3);
  });
  it('drops a deleted section from its run and leaves a new piece without lights', () => {
    const before = inches(arch());
    const after = inches(removeCorner(arch(), 3), mirrorCopy(arch(), 60 * inch, 'copy'));
    const next = followDrawing(strip({ leds: 48 }), before, after);
    expect(next.runs[0]!.path.map((l) => l.section)).toEqual(['arch:Left', 'arch:Top']);
    expect(notes(mapInstallation(after, next, null))).toContain(
      'No lights on Left mirror, Top mirror, Right mirror. Add them to a run if that is wrong.',
    );
    const kept = emptyInstallation();
    expect(followDrawing(kept, before, after)).toBe(kept);
  });
});

it('builds runs in signal order and turns a section to continue the strip', () => {
  const drawing = inches(arch(), line('b', ['Brace'], [40, 0], [24, 0]));
  let i = addRun(emptyInstallation(), drawing, 'one');
  expect(i.runs[0]!.path).toHaveLength(3);
  const longer = addLegs(i, 'one', drawing, ['b:Brace']);
  expect(longer.runs[0]!.path.at(-1)).toEqual({ section: 'b:Brace', reverse: true });
  expect(addLegs(longer, 'one', drawing, ['b:Brace', 'nowhere'])).toBe(longer);
  i = addRun(i, drawing, 'two');
  expect(i.runs[1]).toMatchObject({ name: 'Run 2', path: [] });
  // A return trip starts where the first run stopped.
  const back = addLegs(i, 'two', drawing, ['arch:Left', 'arch:Top', 'arch:Right']);
  expect(back.runs[1]!.path).toEqual(reverseLegs(i.runs[0]!.path));
  expect(moveRun(i, 'two', -1).runs.map((r) => r.id)).toEqual(['two', 'one']);
  expect(moveRun(i, 'one', -1)).toBe(i);
  const apart = editRun(i, 'one', { path: [...i.runs[0]!.path, { section: 'b:Brace', reverse: false }] });
  expect(conflicts(mapInstallation(drawing, apart, null))[0]).toContain('Right does not meet Brace in Run 1');
  expect(sectionLength(arch(), 0) / inch).toBeCloseTo(36);
});
