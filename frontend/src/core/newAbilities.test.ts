import { describe, expect, it } from 'vitest';
import { answerAccess, planFacts, propFacts, refs, type AccessSnapshot, type Sharing } from './access';
import { planAppDraft } from './appDraft';
import { compileShow, exportReadiness } from './compile';
import type { Peaks } from './audio';
import type { Show } from './model';
import { chooseFrames } from './pictures';
import { planProposal } from './proposals';
import { openingShow } from './studio';

const all: Sharing = { names: true, positions: true, drafts: true, playback: true };
const quiet: Sharing = { names: false, positions: false, drafts: true, playback: false };
const run = (show: Show, ...actions: object[]) => planProposal(show, actions);
const blank = (): Show => ({ ...openingShow(), clips: [] });
const white = { effect: 'solid', color: '#FFFFFF' };

describe('props', () => {
  it('starts a show with the prop somebody really has', () => {
    const { show, changes } = planAppDraft(
      openingShow(),
      [
        {
          op: 'newShow',
          name: 'Hoops',
          performers: 12,
          beats: 64,
          prop: { name: 'Hoop', leds: 120, stripType: 'SK6812', colorOrder: 'RGB', brightnessPercent: 50 },
        },
      ],
      quiet,
    );
    expect(show.profiles).toMatchObject([{ name: 'Hoop', ledCount: 120, brightnessCap: 128 }]);
    expect(show.performers.every((p) => p.profileId === show.profiles[0]!.id)).toBe(true);
    expect(changes.join()).toMatch(/120 lights · SK6812 · RGB/);
    const plain = planAppDraft(openingShow(), [{ op: 'newShow', name: 'A', performers: 2, beats: 8 }], quiet);
    expect(plain.changes.join()).toContain('did not say what the props are');
  });

  const S = [
    [40, 55],
    [20, 65],
    [0, 50],
    [20, 33],
    [40, 16],
    [20, 0],
    [0, 12],
  ];
  it('draws a smooth S that a person can still edit, and keeps it when only the parts change', () => {
    const { show } = run(blank(), { op: 'prop', name: 'S', leds: 90, shape: [{ points: S, smooth: true }] });
    const p = show.profiles.at(-1)!;
    expect(p.design!.knots).toHaveLength(7);
    expect(p.design!.points.length).toBeGreaterThan(40);
    expect(propFacts(p, true)).toMatchObject({ smooth: true, outline: { length: 7 } });
    const parts = [
      { name: 'Top', leds: 45 },
      { name: 'Bottom', leds: 45 },
    ];
    const next = run(show, { op: 'editProp', prop: p.id, parts }).show.profiles.at(-1)!;
    expect(next.design).toEqual({ ...p.design, parts });
    const some = run(show, { op: 'editProp', prop: p.id, shape: [{ points: S, smooth: [2, 3] }] });
    expect(propFacts(some.show.profiles.at(-1)!, true)).toMatchObject({ smooth: [2, 3] });
    expect(() => run(show, { op: 'editProp', prop: p.id, shape: [{ points: S, smooth: [8] }] })).toThrow(
      /7 points/,
    );
  });

  it('plans a smooth line and refuses a length beside a smooth point', () => {
    const plan = (sections: object[]) =>
      run(blank(), { op: 'plan', name: 'S', unit: 'in', pieces: [{ points: S, smooth: true, sections }] });
    const [made] = plan([]).show.plans;
    expect(planFacts(made!, true).pieces[0]).toMatchObject({ smooth: true, points: S });
    expect(() => plan([{ length: 12 }])).toThrow(/smooth points/);
  });

  it('draws a shape of its own, one place for every light', () => {
    const { show } = run(blank(), {
      op: 'prop',
      name: 'Lollipop',
      leds: 100,
      shape: [
        {
          points: [
            [0, 0],
            [0, 40],
          ],
          leds: 40,
        },
        { arc: { x: 0, y: 55, width: 30, from: -90, to: 270 }, leds: 60 },
      ],
      parts: [
        { name: 'Stick', leds: 40 },
        { name: 'Ring', leds: 60 },
      ],
    });
    const { design } = show.profiles.at(-1)!;
    expect(design!.lights).toHaveLength(100);
    // Up is up: the stick starts below the ring.
    expect(design!.lights![0]!.y).toBeGreaterThan(design!.lights![70]!.y);
    expect(() =>
      run(blank(), {
        op: 'prop',
        name: 'X',
        leds: 10,
        shape: [
          {
            points: [
              [0, 0],
              [0, 4],
            ],
            leds: 9,
          },
        ],
      }),
    ).toThrow('9 lights, but the prop has 10');
  });

  it('says what it did not know instead of guessing', () => {
    const { changes } = run(blank(), { op: 'prop', name: 'Mystery', leds: 50 });
    expect(changes.join(' ')).toMatch(/not say|check|assum/i);
  });

  it('fits split clips to a new light count in the same draft', () => {
    const show = run(blank(), {
      op: 'lighting',
      track: openingShow().tracks[0]!.id,
      start: 0,
      steps: [
        {
          length: 8,
          parts: [
            { name: 'A', leds: 82, ...white },
            { name: 'B', leds: 82, ...white },
          ],
        },
      ],
    }).show;
    const prop = show.profiles[0]!.id;
    expect(() => run(show, { op: 'editProp', prop, leds: 100 })).toThrow();
    const next = run(show, { op: 'editProp', prop, leds: 100 }, { op: 'fitParts' }).show;
    expect(next.clips[0]!.segments!.map((s) => s.leds)).toEqual([50, 50]);
    expect(exportReadiness(compileShow(next)).canExport).toBe(true);
  });
});

describe('lighting', () => {
  const track = openingShow().tracks[0]!.id;
  const lit = () => run(blank(), { op: 'lighting', track, start: 0, steps: [{ length: 8, ...white }] }).show;

  it('goes on with a clip it just made, by the name it gave', () => {
    const { show } = run(
      blank(),
      { op: 'lighting', track, start: 0, steps: [{ length: 8, ...white }], as: 'wash' },
      { op: 'layer', clip: 'wash', name: 'Top', light: { effect: 'sparkle', color: '#FF0000' } },
      { op: 'layer', clip: 'wash', light: white },
      { op: 'editLayer', clip: 'wash', layer: 2, order: 1, amount: 30 },
      { op: 'blend', clip: 'wash', kind: 'black', length: 1, unit: 'seconds' },
      { op: 'copy', clips: ['wash'], start: 16, as: 'again' },
      { op: 'deleteLayer', clip: 'again', layer: 'Top' },
    );
    expect(show.clips[0]).toMatchObject({ blend: { kind: 'black' }, layers: [{ amount: 30 }, { name: 'Top' }] });
    expect(show.clips[1]).toMatchObject({ start: 16, layers: [{ amount: 30 }] });
    expect(() =>
      run(blank(), {
        op: 'lighting',
        track,
        start: 0,
        steps: [
          { length: 1, ...white },
          { length: 1, ...white },
        ],
        as: 'x',
      }),
    ).toThrow('"as"');
  });

  it('keeps what a cut clip plays and refuses a locked track everywhere', () => {
    const show = lit();
    const id = show.clips[0]!.id;
    const cut = run(show, { op: 'splitClip', clip: id, beat: 3 }).show.clips;
    expect(cut.map((c) => [c.start, c.length, c.effect])).toEqual([
      [0, 3, 'solid'],
      [3, 5, 'solid'],
    ]);
    const locked = { ...show, tracks: show.tracks.map((t) => ({ ...t, lock: true })) };
    for (const a of [
      { op: 'deleteClip', clip: id },
      { op: 'splitClip', clip: id, beat: 3 },
      { op: 'layer', clip: id, light: white },
      { op: 'blend', clip: id, kind: 'cross', length: 1 },
      { op: 'recolor', clips: [id], colors: ['#000000'] },
      { op: 'copy', clips: [id], start: 16 },
      { op: 'clear', track, from: 0, to: 8 },
      { op: 'relight', clip: id, light: white },
      { op: 'editTrack', track, name: 'Mine' },
      { op: 'deleteTrack', track },
    ])
      expect(() => run(locked, a), a.op).toThrow(/nlock/);
    // Clearing everything leaves locked tracks alone.
    expect(() => run(locked, { op: 'clear', from: 0, to: 8 })).toThrow('no lighting to clear');
  });

  it('changes a saved effect and every unlocked copy of it', () => {
    const design = { color: { stops: [{ at: 0, color: '#FFFFFF' }] } };
    const { show } = run(
      blank(),
      { op: 'newEffect', name: 'Comet', design },
      { op: 'placeEffect', effect: 'Comet', track, start: 0 },
    );
    const next = run(show, {
      op: 'editEffect',
      effect: 'Comet',
      name: 'Meteor',
      light: { effect: 'custom', design: { color: { stops: [{ at: 0, color: '#FF0000' }] } } },
      updateUses: true,
    }).show;
    expect(next.library![0]).toMatchObject({ name: 'Meteor', versions: [{}, {}] });
    expect(next.clips[0]!.custom!.color.stops[0]!.color).toBe('#FF0000');
    expect(next.clips[0]!.saved!.version).toBe(2);
    expect(run(next, { op: 'deleteEffect', effect: 'Meteor' }).show.clips).toHaveLength(1);
  });

  it('recolors every part and keeps the rest', () => {
    const show = lit();
    const next = run(show, { op: 'recolor', clips: [show.clips[0]!.id], colors: ['#123456'] }).show;
    expect(next.clips[0]).toEqual({ ...show.clips[0], params: { ...show.clips[0]!.params, color: '#123456' } });
  });
});

describe('people, tracks, drill and music', () => {
  it('adds and changes people without two props answering to one ID', () => {
    const show = blank();
    const { show: next } = run(
      show,
      { op: 'performer', name: 'New' },
      { op: 'editPerformer', performer: show.performers[1]!.id, propId: 1 },
      { op: 'removePerformers', performers: [show.performers[2]!.id] },
    );
    const ids = next.performers.flatMap((p) => p.propId ?? []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(next.performers.find((p) => p.label === 'New')!.profileId).toBe(show.profiles[0]!.id);
    expect(next.performers).toHaveLength(18);
    expect(JSON.stringify([next.groups, next.drill])).not.toContain(show.performers[2]!.id + '"');
  });

  it('makes a formation in one step and moves its arrival', () => {
    const show = blank();
    const [a, b] = show.performers;
    const { show: next } = run(
      { ...show, lengthBeats: 128 },
      { op: 'arrange', beat: 90, name: 'Mine', counts: 6, positions: [{ performer: a!.id, x: 10, y: 5 }] },
      { op: 'editSet', set: 'Mine', beat: 92 },
    );
    const set = next.drill.find((s) => s.label === 'Mine')!;
    expect(set).toMatchObject({ beat: 92, positions: { [a!.id]: { x: 10, y: 5 } } });
    expect(set.positions[b!.id]).toEqual(show.drill.at(-1)!.positions[b!.id]);
  });

  it('clears a cue with its marker', () => {
    const show = blank();
    const id = show.cues.B!;
    expect(run(show, { op: 'deleteMarker', marker: id }).show.cues.B).toBeNull();
  });

  it('never says that somebody listened to a moment', () => {
    const { show } = run(blank(), { op: 'moment', name: 'Hit', seconds: 3 });
    expect(show.music!.moments[0]).toMatchObject({ keeps: 'time', at: 3000 });
    expect(show.music!.moments[0]).not.toHaveProperty('recording');
  });
});

describe('apps that may not read names', () => {
  const show = run(
    blank(),
    { op: 'section', name: 'Secret section', performers: [openingShow().performers[0]!.id] },
    { op: 'palette', name: 'Secret colors', colors: [{ color: '#112233', name: 'Secret red' }] },
    {
      op: 'plan',
      name: 'Secret plan',
      unit: 'in',
      pieces: [
        {
          points: [
            [0, 0],
            [0, 9],
          ],
        },
      ],
    },
    { op: 'phrase', name: 'Secret verse', from: 0, to: 8 },
    { op: 'moment', name: 'Secret hit', beat: 4 },
  ).show;
  const draft = (action: object, sharing = quiet) => planAppDraft(show, [action], sharing);

  it('cannot find one out by using it, or by asking for it again', () => {
    for (const action of [
      { op: 'deleteSection', section: 'Secret section' },
      { op: 'deletePalette', palette: 'Secret colors' },
      { op: 'deletePlan', plan: 'Secret plan' },
      { op: 'deletePhrase', phrase: 'Secret verse' },
      { op: 'deleteMoment', moment: 'Secret hit' },
      { op: 'deletePlan', plan: show.plans[0]!.id },
      { op: 'editGroup', group: 'group1', add: [show.performers[0]!.label] },
    ])
      expect(() => draft(action), action.op).toThrow(/ref from this revision/);
    // A taken name gets a number, which says nothing to the app.
    const { show: next } = draft({ op: 'section', name: 'Secret section' });
    expect(next.sections.at(-1)!.name).toMatch(/^Secret section .*2/);
    expect(
      draft({ op: 'section', section: refs(show).section.get(show.sections[0]!.id), name: 'Brass' }).show
        .sections[0]!.name,
    ).toBe('Brass');
  });

  it('cannot place people without positions', () => {
    expect(() => draft({ op: 'arrange', beat: 4, positions: [{ performer: 'person1', x: 1, y: 1 }] })).toThrow(
      /positions/,
    );
  });

  it('reads everything new without a name in it', () => {
    const peaks = null;
    for (const topic of [
      'sections',
      'sequences',
      'palettes',
      'plans',
      'props',
      'timing',
      'clips',
      'groups',
      'actions',
    ]) {
      const snapshot = {
        document: 'd',
        revision: 1,
        dirty: false,
        dragging: false,
        show,
        result: compileShow(show),
        effects: [],
        peaks,
        context: { playheadMs: 0, selection: { clipIds: [], trackId: null }, selectedPerformerIds: [] },
      } as unknown as AccessSnapshot;
      const read = JSON.stringify(
        answerAccess('studio_inspect', { document: 'd', revision: 1, topic }, quiet, snapshot),
      );
      expect(read, topic).not.toMatch(/Secret/);
      const named = JSON.stringify(
        answerAccess('studio_inspect', { document: 'd', revision: 1, topic }, all, snapshot),
      );
      if (['sections', 'palettes', 'plans', 'timing'].includes(topic)) expect(named, topic).toMatch(/Secret/);
    }
  });
});

describe('what an app can see and hear', () => {
  const show = { ...openingShow() };
  it('shows a prop with its data input, parts and dark lights', () => {
    const r = refs(show);
    const { frames } = chooseFrames({ prop: r.prop.get(show.profiles[0]!.id) }, show, show, quiet);
    expect(frames).toMatchObject([{ kind: 'prop', caption: 'prop1' }]);
    const frame = frames[0]!;
    if (frame.kind !== 'prop') throw Error();
    expect(frame.lights).toHaveLength(164);
    expect(frame.labels).toEqual(expect.arrayContaining([1, 164]));
  });
  it('shows a prop from a draft by the name it gave, and never one it only guessed', () => {
    const next = run(show, { op: 'prop', name: 'Hoop', leds: 30 }).show;
    expect(chooseFrames({ prop: 'Hoop' }, show, next, quiet).frames).toHaveLength(1);
    expect(() => chooseFrames({ prop: show.profiles[0]!.name }, show, next, quiet)).toThrow(/no prop like that/);
  });
  it('draws a plan the right way up', () => {
    const next = run(show, {
      op: 'plan',
      name: 'Post',
      unit: 'in',
      pieces: [
        {
          points: [
            [0, 0],
            [0, 60],
          ],
        },
      ],
      runs: [{ leds: 50, path: [{ section: 1 }] }],
    }).show;
    const frame = chooseFrames({ plan: 'Post' }, show, next, quiet).frames[0]!;
    if (frame.kind !== 'prop') throw Error();
    // It starts at the bottom, which is further down the picture.
    expect(frame.lights[0]!.at.y).toBeGreaterThan(frame.lights[49]!.at.y);
  });
  it('keeps positions and names out of a picture unless they are shared', () => {
    expect(() => chooseFrames({ beats: [0], camera: 'Overhead' }, show, show, quiet)).toThrow(/not shared/);
    const frame = chooseFrames({ beats: [0] }, show, show, quiet).frames[0]!;
    if (frame.kind !== 'show') throw Error();
    expect(frame.camera).toBe('Strips');
    expect(frame.show.performers[0]!.label).toBe('1');
    for (const bad of [
      {},
      { beats: [] },
      { beats: [9999] },
      { beats: [0], prop: 'prop1' },
      { beats: Array(9).fill(0) },
    ])
      expect(() => chooseFrames(bad, show, show, all)).toThrow();
  });
  it('measures the music by beat', () => {
    // Quiet for 16 seconds, then loud.
    const data = Float32Array.from({ length: 6400 }, (_, i) => (i % 2 ? 1 : -1) * (i < 3200 ? 0.1 : 0.8));
    const peaks: Peaks = { durationMs: 32000, perSecond: 100, data };
    const snapshot = {
      document: 'd',
      revision: 1,
      dirty: false,
      dragging: false,
      show,
      result: compileShow(show),
      effects: [],
      peaks,
      context: { playheadMs: 0, selection: { clipIds: [], trackId: null }, selectedPerformerIds: [] },
    } as unknown as AccessSnapshot;
    const { items } = answerAccess(
      'studio_inspect',
      { document: 'd', revision: 1, topic: 'music' },
      quiet,
      snapshot,
    ) as any;
    expect(items[0]).toMatchObject({ ref: 'recording', durationMs: 32000 });
    expect(items[1].percent[0]).toBeLessThan(20);
    expect(items[1].percent.at(-1)).toBeGreaterThan(60);
    expect(() =>
      answerAccess('studio_inspect', { document: 'd', revision: 1, topic: 'music' }, quiet, {
        ...snapshot,
        peaks: null,
      }),
    ).toThrow(/not loaded/);
  });
});
