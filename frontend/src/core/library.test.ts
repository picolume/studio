import { describe, expect, it } from 'vitest';
import { sampleCustom, startCustom } from './customEffect';
import {
  clipPlace,
  describeFit,
  fitLook,
  fitsBuild,
  layerKey,
  layeredNeeds,
  layeredStep,
  linkedTo,
  lookNeeds,
  putLook,
  removeSaved,
  retarget,
  saveToLibrary,
  savedLook,
  suggestRoles,
  updateUses,
  usePaletteColors,
  usesOf,
  paletteOf,
  type Build,
} from './library';
import { withLook, type Look } from './looks';
import type { Clip, LookFit, SavedItem, SequenceStep, Show, StripSegment } from './model';
import { parseShow, serializeShow } from './schema';
import { forPart, withPart } from './segments';
import { sequenceClips } from './sequences';
import { designerShow } from './studio';
import { edit, loadDocument, undo, useEditor } from '../state/store';

const custom = (name: Parameters<typeof startCustom>[0]): Look => ({
  effect: 'custom',
  params: {},
  custom: startCustom(name, '#7800dc'),
});
const solid = (name: string, leds: number, color = '#000000'): StripSegment => ({
  name,
  leds,
  effect: 'solid',
  params: { color },
});
const season = (): StripSegment[] => [
  solid('Leg', 50, '#00c800'),
  solid('Back run', 27),
  { name: 'Shield', leds: 62, ...custom('Soft ribbon') },
  solid('Neck run', 5),
  { name: 'Eye', leds: 20, ...custom('Slow pulse') },
];
function show(): Show {
  const show = structuredClone(designerShow());
  show.sequences = [];
  show.lengthBeats = 200;
  const clip = (id: string, start: number): Clip => ({
    id,
    trackId: show.tracks[0]!.id,
    start,
    length: 20,
    effect: 'segments',
    params: {},
    segments: season(),
  });
  show.clips = [clip('one', 0), clip('two', 20), clip('three', 40)];
  return show;
}
const shield = (id: string) => clipPlace(id, 2);
const ribbon = custom('Soft ribbon');
const fit = (patch: Partial<LookFit> = {}): LookFit => ({ leds: 31, lap: 'time', sizes: 'keep', ...patch });
/** Saves the shield of the first clip and links all three to it. */
function linked() {
  loadDocument(show(), null, 'sample');
  edit('Save', (d) => {
    const { version, fit } = savedLook(ribbon, 62, 'Soft ribbon');
    const link = saveToLibrary(d, { kind: 'effect', name: 'Soft ribbon', note: '', version });
    for (const c of d.clips)
      putLook(c.segments![2]!, { ...structuredClone(version.look), saved: { ...link, fit } });
  });
  return useEditor.getState().show;
}
const now = () => useEditor.getState().show;
const trail = (id: string) => now().clips.find((c) => c.id === id)!.segments![2]!.custom!.motion!.trail;
/** The light the head is on. */
const head = (look: Look, seconds: number, leds: number) =>
  Array.from({ length: leds }, (_, i) =>
    sampleCustom(look.custom!, { ms: seconds * 1000, beats: 0 }, i, leds, null),
  ).findIndex((s) => s.behind === 0);

describe('fitting a saved look', () => {
  it('keeps the lap or the pace on 31 lights', () => {
    const lap = fitLook(ribbon, 62, fit()),
      pace = fitLook(ribbon, 62, fit({ lap: 'step' }));
    expect(describeFit(ribbon, 62).lap).toBe('4.34 seconds · 70 ms per light');
    expect(describeFit(lap, 31).lap).toBe('4.34 seconds · 140 ms per light');
    expect(describeFit(pace, 31).lap).toBe('2.17 seconds · 70 ms per light');
    expect([head(ribbon, 0.7, 62), head(lap, 0.7, 31), head(pace, 0.7, 31)]).toEqual([10, 5, 10]);
    // The faster one is back at the start when the slower one is halfway.
    expect([head(lap, 2.17, 31), head(pace, 2.17, 31)]).toEqual([15, 0]);
    expect(lap.custom!.motion!.trail).toBe(9);
    expect(fitLook(ribbon, 62, fit({ sizes: 'scale' })).custom!.motion!.trail).toBe(5);
    expect(ribbon).toEqual(custom('Soft ribbon'));
  });

  it('changes nothing on the same count and shortens a trail that cannot fit', () => {
    expect(fitLook(ribbon, 62, fit({ leds: 62, lap: 'step', sizes: 'scale' }))).toEqual(ribbon);
    const short = fitLook(ribbon, 62, fit({ leds: 6 })).custom!.motion!;
    expect([short.head, short.trail]).toEqual([1, 5]);
  });

  it('scales a repeating pattern and its drift together', () => {
    const stripes = structuredClone(ribbon);
    stripes.custom!.motion = null;
    Object.assign(stripes.custom!.color, { size: 35, loop: true, clock: { value: 3.5, unit: 'seconds' } });
    const of = (patch: Partial<LookFit>) => fitLook(stripes, 62, fit(patch)).custom!.color;
    expect(of({ lap: 'step' })).toMatchObject({ size: 35, clock: { value: 3.5 } });
    expect(of({ lap: 'step', sizes: 'scale' })).toMatchObject({ size: 18, clock: { value: 1.8 } });
    expect(of({ sizes: 'scale' })).toMatchObject({ size: 18, clock: { value: 3.5 } });
  });

  it('starts from the other end, and turning it twice gives it back', () => {
    const flip = fitLook(ribbon, 62, fit({ leds: 62, flip: true }));
    const colors = (look: Look, i: number) =>
      sampleCustom(look.custom!, { ms: 2100, beats: 0 }, i, 62, null).rgb.map(Math.round);
    for (const i of [0, 12, 31, 61]) expect(colors(flip, 61 - i)).toEqual(colors(ribbon, i));
    expect(fitLook(flip, 62, fit({ leds: 62, flip: true }))).toEqual(ribbon);
    const chase: Look = { effect: 'chase', params: { reverse: false } };
    expect(fitLook(chase, 62, fit({ flip: true })).params.reverse).toBe(true);
  });
});

describe('saved effects', () => {
  it('reopens without the prop it came from', () => {
    linked();
    edit('New season', (d) => {
      d.clips = [];
      d.sequences = [];
      d.performers.forEach((p) => (p.profileId = null));
      d.profiles = [];
    });
    const file = serializeShow(now());
    expect(JSON.parse(file).schemaVersion).toBe(3);
    const reopened = parseShow(file);
    expect(reopened).toEqual(now());
    expect(reopened.profiles).toEqual([]);
    const item = reopened.library![0] as Extract<SavedItem, { kind: 'effect' }>;
    expect(item).toMatchObject({ name: 'Soft ribbon', versions: [{ leds: 62, look: ribbon }] });
    const { leds, look } = item.versions[0]!;
    expect(describeFit(fitLook(look, leds, fit({ lap: 'step' })), 31).lap).toBe('2.17 seconds · 70 ms per light');
  });

  it('edits one placement and leaves the saved look and the other uses alone', () => {
    const before = linked();
    edit('Shorten', (d) => void (d.clips[0]!.segments![2]!.custom!.motion!.trail = 4));
    expect([trail('one'), trail('two'), trail('three')]).toEqual([4, 9, 9]);
    expect(now().library).toBe(before.library);
    expect(now().clips.slice(1)).toEqual(before.clips.slice(1));
    expect(usesOf(now(), before.library![0]!.id).map((u) => u.changes)).toEqual([
      ['Trail: 9 lights behind the head → 4 lights behind the head'],
      [],
      [],
    ]);
    // Placed files keep the difference.
    expect(parseShow(serializeShow(now()))).toEqual(now());
  });

  it('saves a version and updates only the chosen uses, each with its own fit', () => {
    const { library } = linked();
    const { id } = library![0]!;
    edit('Shorten here', (d) => void (d.clips[0]!.segments![2]!.custom!.motion!.trail = 4));
    edit('Fit another', (d) => {
      putLook(d.clips[2]!.segments![2]!, {
        ...fitLook(ribbon, 62, fit({ lap: 'step', flip: true })),
        saved: { id, version: 1, fit: fit({ lap: 'step', flip: true }) },
      });
    });
    const base = now();
    edit('Save version', (d) => {
      const { version } = savedLook(base.clips[0]!.segments![2]!, 62, 'Soft ribbon');
      expect(saveToLibrary(d, { kind: 'effect', name: ' soft RIBBON ', note: '', version }).version).toBe(2);
    });
    expect([trail('one'), trail('two'), trail('three')]).toEqual([4, 9, 9]);
    expect(now().library![0]!.versions[0]).toEqual(library![0]!.versions[0]);
    edit('Update', (d) => updateUses(d, id, [shield('three')], 2));
    expect([trail('one'), trail('two'), trail('three')]).toEqual([4, 9, 4]);
    const third = now().clips[2]!.segments![2]!;
    expect(third.custom!.motion).toMatchObject({ clock: { value: 2.17 }, reverse: true });
    expect(linkedTo(now(), third)).toMatchObject({ link: { version: 2 }, changes: [], newest: 2 });
    undo();
    expect(trail('three')).toBe(9);

    // A locked track or a copy that lost its link stops the whole update.
    edit('Lock', (d) => void (d.tracks[0]!.lock = true));
    const locked = now();
    expect(() => edit('Update', (d) => updateUses(d, id, [shield('two')], 2))).toThrow('Unlock');
    expect(now()).toBe(locked);
  });

  it('saves a turned copy the way it first faced', () => {
    const turned = { ...fitLook(ribbon, 62, fit({ leds: 62, flip: true })) };
    const { version, fit: next } = savedLook(
      { ...turned, saved: { id: 'x', version: 1, fit: fit({ leds: 62, flip: true }) } },
      62,
      'Soft ribbon',
    );
    expect(version.look).toEqual(ribbon);
    expect(next.flip).toBe(true);
  });

  it('removes an item without touching what is placed', () => {
    const { library, clips } = linked();
    edit('Remove', (d) => removeSaved(d, library![0]!.id));
    expect(now().library).toEqual([]);
    expect(now().clips.map((c) => c.segments![2]!.custom)).toEqual(clips.map((c) => c.segments![2]!.custom));
    expect(now().clips.some((c) => c.segments![2]!.saved)).toBe(false);
  });

  it('carries the link through copies, comparisons and part edits, and drops it with the look', () => {
    const base = linked();
    const step = base.clips[0]!;
    const { saved } = step.segments![2]!;
    expect(sequenceClips([step], 't', 0)[0]!.segments![2]!.saved).toEqual(saved);
    expect(forPart(step, 2).saved).toEqual(saved);
    expect(withPart(step, 2, { ...forPart(step, 2), saved: undefined }).segments![2]!.saved).toBeUndefined();
    const replaced = withLook(base, { clipId: 'one', part: 'Shield' }, custom('Rising light'));
    expect(replaced.clips[0]!.segments![2]!.saved).toBeUndefined();
    expect(usesOf(replaced, saved!.id)).toHaveLength(2);
  });
});

describe('moving a layered look', () => {
  const step = (): SequenceStep => ({
    effect: 'segments',
    params: {},
    length: 20,
    segments: season(),
    layers: [
      {
        id: 'accent',
        name: 'Gold accent',
        lights: [{ from: 89, to: 83 }],
        mode: 'replace',
        amount: 100,
        at: 5,
        for: 0.3,
        unit: 'seconds',
        effect: 'solid',
        params: { color: '#ff8200' },
      },
      {
        id: 'eye',
        name: 'Eye flash',
        lights: [{ from: 145, to: 164 }],
        mode: 'add',
        amount: 50,
        at: 0,
        for: null,
        unit: 'counts',
        effect: 'solid',
        params: { color: '#ffffff' },
      },
    ],
    blend: { kind: 'cross', length: { value: 1, unit: 'seconds' }, hold: false },
  });
  const arch: Build = {
    leds: 48,
    parts: [
      { name: 'Left', leds: 12 },
      { name: 'shield', leds: 31 },
      { name: 'Tip', leds: 5 },
    ],
  };

  it('fills in matching names only and lists what is left out', () => {
    expect(suggestRoles(step(), arch)).toEqual([null, { from: 2 }, null]);
    expect(fitsBuild(step(), arch)).toBe(false);
    const saved = step();
    const result = retarget([saved], 164, arch, [{ from: 0 }, { from: 2 }, { from: null }], {
      lap: 'step',
      sizes: 'keep',
    });
    const [moved] = result.steps;
    expect(moved!.segments!.map((p) => [p.name, p.leds, p.effect])).toEqual([
      ['Left', 12, 'solid'],
      ['shield', 31, 'custom'],
      ['Tip', 5, 'solid'],
    ]);
    expect(moved!.segments![1]!.custom!.motion!.clock.value).toBe(2.17);
    expect(moved!.segments![2]!.params.color).toBe('#000000');
    expect(result.unused).toEqual(['Back run', 'Neck run', 'Eye']);
    // Lights 83–89 are 6–12 of 62. On 31 lights starting at 13 that is 16–18, still climbing down.
    expect(result.layers.map((l) => l.after)).toEqual([[{ from: 18, to: 16 }], null]);
    expect(moved!.layers).toHaveLength(1);
    expect(moved!.layers![0]).toMatchObject({ at: 5, for: 0.3, lights: [{ from: 18, to: 16 }] });
    expect(moved!.blend).toEqual(saved.blend);
    expect(saved).toEqual(step());
    expect(fitsBuild(moved!, arch)).toBe(true);
  });

  it('lets somebody choose a layer’s lights and play one part twice', () => {
    const twin: Build = {
      leds: 62,
      parts: [
        { name: 'A', leds: 31 },
        { name: 'B', leds: 31 },
      ],
    };
    const roles = [{ from: 2 }, { from: 2, flip: true }];
    const both = retarget([step()], 164, twin, roles, { lap: 'time', sizes: 'keep' });
    expect(both.layers[0]!.after).toEqual([
      { from: 6, to: 4 },
      { from: 57, to: 59 },
    ]);
    const lights = { [layerKey(0, 'accent')]: [{ from: 1, to: 3 }] };
    const chosen = retarget([step()], 164, twin, roles, { lap: 'time', sizes: 'keep' }, lights);
    expect(chosen.steps[0]!.layers![0]!.lights).toEqual([{ from: 1, to: 3 }]);
  });

  it('puts one part on a prop without parts', () => {
    const { steps } = retarget([step()], 164, { leds: 31, parts: [] }, [{ from: 2 }], {
      lap: 'time',
      sizes: 'keep',
    });
    expect(steps[0]).toMatchObject({ effect: 'custom', length: 20, custom: { name: 'Soft ribbon' } });
    expect(steps[0]!.segments).toBeUndefined();
  });

  it('keeps every light once when stretches shrink onto each other', () => {
    const long = step();
    long.segments = undefined;
    Object.assign(long, custom('Steady'));
    long.layers = [
      { ...long.layers![0]!, lights: Array.from({ length: 10 }, (_, i) => ({ from: i * 2 + 1, to: i * 2 + 1 })) },
    ];
    const { steps } = retarget([long], 20, { leds: 5, parts: [] }, [], { lap: 'time', sizes: 'keep' });
    const lit = steps[0]!.layers![0]!.lights.flatMap(({ from, to }) =>
      Array.from({ length: to - from + 1 }, (_, i) => from + i),
    );
    expect(lit).toEqual([1, 2, 3, 4, 5]);
  });

  it('saves everything a clip plays and says what it needs', () => {
    const base = show();
    base.clips = [{ ...step(), id: 'one', trackId: base.tracks[0]!.id, start: 8 }];
    saveToLibrary(base, {
      kind: 'layered',
      name: 'Return',
      note: '',
      version: { leds: 164, step: layeredStep(base.clips[0]!) },
    });
    const reopened = parseShow(serializeShow(base));
    expect(reopened).toEqual(base);
    expect(reopened.library![0]!.versions).toEqual([{ leds: 164, step: step() }]);
    const needs = layeredNeeds(step(), 164);
    expect(needs[0]).toBe(
      'Needs lights for Leg, Back run, Shield, Neck run, Eye. On another prop, you choose them.',
    );
    expect(needs).toContain('Layer: Gold accent on 89–83.');
    expect(needs).toContain('Crossfade over 1 second from whatever plays before it.');
  });
});

describe('palettes and files', () => {
  it('keeps color places when the count matches and spreads the rest', () => {
    const { color } = startCustom('Soft ribbon');
    const colors = paletteOf(color);
    expect(colors[1]).toEqual({ color: '#5aff00', name: 'Lime' });
    const uneven = { ...color, stops: color.stops.map((s, i) => ({ ...s, at: i * 10 })) };
    expect(usePaletteColors(uneven, [...colors].reverse()).stops.map((s) => s.at)).toEqual([0, 10, 20, 30, 40]);
    expect(usePaletteColors(uneven, colors.slice(0, 3)).stops.map((s) => s.at)).toEqual([0, 50, 100]);
    expect(usePaletteColors(uneven, colors.slice(0, 1)).stops).toEqual([
      { at: 0, color: '#00ff28', name: 'Green' },
    ]);
  });

  it('refuses library details it cannot keep, and an empty library stays format 2', () => {
    const base = show();
    const file = (patch: object) => JSON.stringify({ ...base, library: [patch] });
    const palette = {
      id: 'p',
      kind: 'palette',
      name: 'Shield',
      note: '',
      versions: [{ colors: [{ color: '#ffffff', name: '' }] }],
    };
    expect(parseShow(file(palette)).library).toEqual([palette]);
    expect(() => parseShow(file({ ...palette, season: 2027 }))).toThrow('damaged');
    expect(() => parseShow(file({ ...palette, versions: [] }))).toThrow('damaged');
    base.clips = [];
    base.library = [];
    base.profiles.forEach((p) => {
      delete p.dark;
      if (p.design) delete p.design.lights;
    });
    expect(JSON.parse(serializeShow(base)).schemaVersion).toBe(2);
  });

  it('names the conditions a look depends on', () => {
    expect(lookNeeds(ribbon, 62)).toEqual([
      'Set up on 62 lights. On another count, you choose what stays the same.',
      'Receivers cannot play it yet. It only previews in Studio.',
    ]);
    expect(lookNeeds(custom('Rising light'), 62).slice(0, 2)).toEqual([
      'Colors by height need a drawn prop. Without one they follow the strip.',
      'Counts follow the tempo of the show it is in.',
    ]);
    expect(lookNeeds({ effect: 'meteor', params: {} }, 62)).toEqual(['Meteor plays on any number of lights.']);
  });
});
