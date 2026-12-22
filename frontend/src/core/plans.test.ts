import { describe, expect, it } from 'vitest';
import { showBinary } from './binary';
import { compileShow, exportReadiness } from './compile';
import { sketchDrawing } from './drawing';
import type { PropPlan, RoutePoint, Show } from './model';
import { planProfile, savePlan, unresolvedPlan } from './plans';
import { planProposal } from './proposals';
import { parseShow, serializeShow } from './schema';
import { afterglow, designerShow, lightCheck, openingShow, staffShow } from './studio';

const points: RoutePoint[] = [
  { x: 100, y: 280 },
  { x: 100, y: 100 },
  { x: 220, y: 100 },
  { x: 220, y: 280 },
];
const sketch = (): PropPlan => ({
  id: 'arch',
  name: 'Arch',
  drawing: sketchDrawing(points, 'sketch'),
  installation: { runs: [], pins: [] },
  selections: [],
  ledCount: null,
  ledType: null,
  colorOrder: null,
  brightnessCap: 255,
  parts: [],
});
const resolved = (): PropPlan => ({
  ...sketch(),
  ledCount: 48,
  ledType: 0,
  colorOrder: 0,
  parts: [
    { name: 'Left', leds: 18 },
    { name: 'Top', leds: 12 },
    { name: 'Right', leds: 18 },
  ],
});
function planned(plan = sketch()): Show {
  const show = openingShow();
  savePlan(show, plan);
  return show;
}
const bytes = (show: Show) => Buffer.from(showBinary(compileShow(show).wire)).toString('hex');

describe('project format', () => {
  it.each(Object.entries({ afterglow, designerShow, lightCheck, openingShow, staffShow }))(
    'opens format 2 %s and writes the same content back',
    (_, make) => {
      const show = make();
      const { plans: _plans, ...rest } = show;
      const old = { ...rest, schemaVersion: 2 };
      const opened = parseShow(JSON.stringify(old));
      expect(opened).toEqual(show);
      expect(JSON.parse(serializeShow(opened))).toEqual(JSON.parse(JSON.stringify(old)));
      expect(bytes(opened)).toBe(bytes(show));
    },
  );

  it('uses format 3 only while the show has a plan', () => {
    const show = planned();
    const json = serializeShow(show);
    expect(JSON.parse(json).schemaVersion).toBe(3);
    expect(parseShow(json)).toEqual(show);
    show.plans = [];
    expect(JSON.parse(serializeShow(show))).not.toHaveProperty('plans');
    expect(JSON.parse(serializeShow(show)).schemaVersion).toBe(2);
  });

  it('refuses anything it would otherwise lose', () => {
    const data = JSON.parse(serializeShow(planned()));
    expect(() => parseShow(JSON.stringify({ ...data, schemaVersion: 4 }))).toThrow(/newer Studio \(format 4\)/);
    expect(() => parseShow(JSON.stringify({ ...data, schemaVersion: 2 }))).toThrow(/format 2 cannot contain/);
    expect(() => parseShow(JSON.stringify({ ...data, schemaVersion: 1 }))).toThrow(/damaged/);
    for (const change of [
      (plan: any) => (plan.spacing = 50),
      (plan: any) => (plan.drawing.pieces[0].face = 'back'),
      (plan: any) => (plan.drawing.pieces[0].kind = 'freehand'),
    ]) {
      const next = structuredClone(data);
      change(next.plans[0]);
      expect(() => parseShow(JSON.stringify(next))).toThrow(/plan details from a newer Studio/);
    }
  });

  it('opens a milestone 2B plan with no strip and lasting section IDs', () => {
    const data = JSON.parse(serializeShow(planned()));
    const [plan] = data.plans;
    delete plan.installation;
    for (const s of plan.drawing.pieces[0].sections) delete s.id;
    const opened = parseShow(JSON.stringify(data));
    expect(opened.plans).toEqual([sketch()]);
    expect(parseShow(serializeShow(opened))).toEqual(opened);
    // A damaged newer plan is still refused instead of losing its strip.
    const broken = JSON.parse(serializeShow(planned()));
    delete broken.plans[0].drawing.pieces[0].sections[0].id;
    expect(() => parseShow(JSON.stringify(broken))).toThrow(/damaged/);
    broken.plans[0] = { ...sketch(), installation: { runs: [], pins: [], outputs: 2 } };
    expect(() => parseShow(JSON.stringify(broken))).toThrow(/plan details from a newer Studio/);
  });

  it('opens a milestone 2C plan without selections and keeps the ones saved later', () => {
    const data = JSON.parse(serializeShow(planned()));
    delete data.plans[0].selections;
    expect(parseShow(JSON.stringify(data)).plans).toEqual([sketch()]);
    const selection = { id: 's', name: 'Tips', path: [{ from: 34, to: 31 }], checked: true };
    const show = planned();
    show.plans[0]!.selections = [selection];
    expect(parseShow(serializeShow(show))).toEqual(show);
    expect(bytes(show)).toBe(bytes(openingShow()));
    for (const bad of [
      [selection, { ...selection, id: 't', name: 'TIPS' }],
      [{ ...selection, path: [] }],
      [{ ...selection, path: [{ from: 0, to: 4 }] }],
      [{ ...selection, pause: 2 }],
    ]) {
      data.plans[0].selections = bad;
      expect(() => parseShow(JSON.stringify(data))).toThrow();
    }
  });

  it('refuses light positions that do not cover the strip', () => {
    const show = openingShow();
    const [profile] = show.profiles;
    profile!.design = { points, parts: [{ name: 'Strip', leds: profile!.ledCount }], lights: [null] };
    expect(() => parseShow(serializeShow(show))).toThrow(/light positions must cover/);
    profile!.design.lights = Array.from({ length: profile!.ledCount }, () => ({ x: 9, y: 9 }));
    expect(JSON.parse(serializeShow(show)).schemaVersion).toBe(3);
    expect(parseShow(serializeShow(show))).toEqual(show);
    expect(bytes(show)).toBe(bytes(openingShow()));
  });

  it('measures a plan saved on the milestone 2A canvas and marks every length as drawn', () => {
    const data = JSON.parse(serializeShow(planned()));
    const { drawing: _, installation: _i, ...old } = data.plans[0];
    data.plans[0] = { ...old, points };
    const opened = parseShow(JSON.stringify(data));
    expect(opened.plans).toEqual([sketch()]);
    const [piece] = opened.plans[0]!.drawing.pieces;
    expect(piece).toMatchObject({ kind: 'line', closed: false });
    expect(piece!.kind === 'line' && piece!.sections.every((s) => !s.locked)).toBe(true);
    data.plans[0].points = [];
    expect(parseShow(JSON.stringify(data)).plans[0]!.drawing.pieces).toEqual([]);
  });

  it.each<[string, Partial<PropPlan>]>([
    ['parts without a count', { parts: [{ name: 'Left', leds: 18 }] }],
    ['a count without parts', { ledCount: 48 }],
    ['parts that miss lights', { ledCount: 48, parts: [{ name: 'Left', leds: 47 }] }],
    ['an ID shared with a profile', { id: 'std' }],
    ['a zero count', { ledCount: 0 }],
    [
      'a run along a missing section',
      {
        installation: {
          pins: [],
          runs: [
            {
              id: 'r',
              name: 'Run',
              use: 'show' as const,
              back: false,
              first: null,
              leds: 4,
              spacing: null,
              start: 0,
              end: 0,
              path: [{ section: 'nowhere', reverse: false }],
            },
          ],
        },
      },
    ],
    [
      'a line missing a section',
      {
        drawing: {
          unit: 'in',
          pieces: [
            {
              kind: 'line',
              id: 'a',
              closed: false,
              corners: [
                { x: 0, y: 0, fixed: false },
                { x: 9, y: 0, fixed: false },
              ],
              sections: [],
            },
          ],
        },
      },
    ],
  ])('rejects %s', (_, change) => {
    expect(() => parseShow(serializeShow(planned({ ...sketch(), ...change })))).toThrow(/damaged.*plans/);
  });
});

describe('unresolved plans', () => {
  it('lists every open question and never fills one in', () => {
    expect(unresolvedPlan({ ...sketch(), drawing: { unit: 'in', pieces: [] } })).toEqual([
      'route',
      'LED count',
      'LED type',
      'color order',
    ]);
    expect(unresolvedPlan(sketch())).toEqual(['LED count', 'LED type', 'color order']);
    expect(unresolvedPlan(resolved())).toEqual([]);
    const { drawing } = resolved();
    const apart = { ...drawing, pieces: [drawing.pieces[0]!, { ...drawing.pieces[0]!, id: 'other' }] };
    expect(unresolvedPlan({ ...resolved(), drawing: apart })).toEqual(['runs that connect the pieces']);
    for (const key of ['ledCount', 'ledType', 'colorOrder'] as const)
      expect(() => planProfile({ ...resolved(), [key]: null }, 'new')).toThrow(/Resolve/);
  });

  it('leaves receiver output unchanged and says the plan is not in it', () => {
    const before = compileShow(openingShow());
    const after = compileShow(planned());
    expect(after.wire).toEqual(before.wire);
    expect(after.byteSize).toBe(before.byteSize);
    expect(exportReadiness(after)).toMatchObject({ canExport: true });
    const note = after.diagnostics.filter((d) => d.code === 'prop-plan');
    expect(note).toHaveLength(1);
    expect(note[0]).toMatchObject({ severity: 'info' });
    expect(note[0]!.message).toContain('Arch still needs: LED count, LED type, color order.');
  });

  it('cannot make a show ready or stand in for a missing profile', () => {
    const empty = planned(resolved());
    empty.clips = [];
    expect(exportReadiness(compileShow(empty)).canExport).toBe(false);
    const show = planned(resolved());
    show.performers[0]!.profileId = 'arch';
    const check = exportReadiness(compileShow(show));
    expect(check.canExport).toBe(false);
    expect(check.issues.map((d) => d.code)).toContain('no-profile');
  });

  it('is out of reach of assistant layout edits', () => {
    const show = planned(resolved());
    expect(() =>
      planProposal(show, [{ op: 'layout', profile: 'arch', parts: [{ name: 'All', leds: 48 }] }]),
    ).toThrow(/Unknown or ambiguous/);
    expect(show.plans).toEqual([resolved()]);
  });

  it('creates an independent profile once resolved', () => {
    const plan = resolved();
    const profile = planProfile(plan, 'arch-built');
    expect(profile).toMatchObject({ id: 'arch-built', name: 'Arch', ledCount: 48 });
    profile.design!.parts[0]!.name = 'Changed';
    profile.design!.points[0]!.x = 5;
    expect(plan).toEqual(resolved());
    const show = planned(plan);
    show.profiles.push(profile);
    expect(parseShow(serializeShow(show))).toEqual(show);
  });
});
