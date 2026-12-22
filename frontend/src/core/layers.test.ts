import { describe, expect, it } from 'vitest';
import { compileShow } from './compile';
import { sampleCustom, momentAt, startCustom, toHex } from './customEffect';
import { band } from './examples.fixture';
import {
  combine,
  formatLights,
  laterPiece,
  lightPlaces,
  newLayer,
  parseLights,
  retimeLayers,
  toRanges,
} from './layers';
import type { Clip, CustomEffect, LightLayer, Show, StripSegment } from './model';
import { planProfile } from './plans';
import { planProposal } from './proposals';
import { buildFrameContext, performerLeds, propScene, stripScene, type LayerView } from './render';
import { parseShow, serializeShow } from './schema';
import { mergeSegment, splitSegment } from './segments';
import { startingSteps } from './sequenceStart';
import { planSequence } from './sequences';
import { designerShow } from './studio';
import { TempoMap, tempoMapOf } from './tempo';

/** One beat is one second, so beat 315 is 5:15 in the recording. */
const tempo = [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }];
const tm = new TempoMap(tempo);
const [GREEN, LIME, PURPLE, LAVENDER, WHITE] = ['#00ff28', '#5aff00', '#7800dc', '#be37ff', '#ffffff'];
const DARK = [
  { from: 51, to: 77 },
  { from: 140, to: 144 },
];
const part = (name: string, leds: number, color = '#000000'): StripSegment => ({
  name,
  leds,
  effect: 'solid',
  params: { color },
});
const own = (name: string, leds: number, custom: CustomEffect): StripSegment => ({
  name,
  leds,
  effect: 'custom',
  params: {},
  custom,
});
/** Seven-light bands that shift one light every 70 ms, under a head that moves the other way. */
const drive = (): CustomEffect => ({
  ...startCustom('Soft ribbon'),
  color: {
    along: 'path',
    softness: 0,
    size: 35,
    loop: true,
    clock: { value: 2.45, unit: 'seconds' },
    backward: true,
    stops: [GREEN, LIME, PURPLE, LAVENDER, WHITE].flatMap((color, i) =>
      [5, 19, 22, 41, 44, 63, 67, 85, 89, 100]
        .slice(2 * i, 2 * i + 2)
        .map((at) => ({ at, color: color!, name: '' })),
    ),
  },
});
const pulse = (): CustomEffect => ({
  ...startCustom('Slow pulse', PURPLE),
  brightness: { low: 45, high: 240, clock: { value: 1.5, unit: 'seconds' } },
});
const clip = (id: string, start: number, end: number, patch: Partial<Clip>): Clip => ({
  id,
  trackId: 'main',
  start,
  length: end - start,
  effect: 'segments',
  params: {},
  ...patch,
});
const hit = () =>
  clip('hit', 310, 315, {
    segments: [
      part('Leg', 50, '#00ff00'),
      part('Back', 27),
      ...[5, 7, 7, 7, 7, 7, 7, 7, 7, 1].map((n, i) =>
        part('Band ' + i, n, [LIME, PURPLE, LAVENDER, WHITE, GREEN][i % 5]),
      ),
      part('Routing', 5),
      part('Eye', 20, PURPLE),
    ],
  });
const resume = (patch: Partial<Clip> = {}) =>
  clip('resume', 315, 335, {
    segments: [
      part('Leg', 50, '#00c800'),
      part('Back', 27),
      own('Shield', 62, drive()),
      part('Routing', 5),
      own('Eye', 20, pulse()),
    ],
    blend: { kind: 'cross', length: { value: 1, unit: 'seconds' }, hold: false },
    ...patch,
  });
const gold = (patch: Partial<LightLayer> = {}): LightLayer => ({
  ...newLayer('Gold accent', [{ from: 83, to: 89 }]),
  at: 5,
  for: 0.3,
  unit: 'seconds',
  ...patch,
});
const scene = (clips: Clip[], ms: number, view?: LayerView) =>
  stripScene(clips, { tm, count: 164, seed: 0, dark: DARK }, ms, view);
const strip = (clips: Clip[], ms: number, view?: LayerView) => {
  const s = scene(clips, ms, view);
  return Array.from({ length: 164 }, (_, i) => s.color(i));
};
const hexes = (clips: Clip[], ms: number) => strip(clips, ms).map((c) => toHex(c));
const isDark = (i: number) => (i >= 50 && i < 77) || (i >= 139 && i < 144);

function showWith(clips: Clip[]): Show {
  const show = structuredClone(designerShow());
  show.tempo = tempo;
  show.lengthBeats = 400;
  show.sequences = [];
  show.marks = [];
  show.cues = { A: null, B: null, C: null, D: null };
  show.profiles[0]!.dark = DARK;
  show.clips = clips.map((c) => ({ ...c, trackId: show.tracks[0]!.id }));
  return show;
}

describe('the crossfade back to motion at 5:15', () => {
  it('matches the colors recorded from the 2026 program', () => {
    // Printed by npm run check:receiver, which runs the historical source. It rounds down at each step.
    const recorded: Record<number, Record<number, string>> = {
      315500: {
        78: '#3eb200',
        83: '#61696e',
        85: '#7800dc',
        92: '#631c85',
        108: '#008514',
        138: '#9c9c9c',
        139: '#27a73b',
        145: '#6800c0',
      },
      316000: {
        78: '#05000a',
        83: '#1a0031',
        85: '#4b1565',
        92: '#ffffff',
        108: '#040c00',
        138: '#000c01',
        139: '#000c01',
        145: '#5900a4',
      },
    };
    for (const [ms, lights] of Object.entries(recorded))
      for (const [light, color] of Object.entries(lights)) {
        const now = strip([hit(), resume()], +ms)[+light - 1]!;
        const then = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
        now.forEach((v, i) => expect(Math.abs(v - then[i]!), light + ' at ' + ms).toBeLessThanOrEqual(2));
      }
  });

  it('explains light 83 with both looks, the amount and the result', () => {
    const { trace, dark, rgb } = scene([hit(), resume()], 315500).explain(82);
    expect(dark).toBe(false);
    expect(trace!.clipId).toBe('resume');
    expect(trace!.rows).toHaveLength(1);
    expect(trace!.rows[0]).toMatchObject({
      name: 'Shield · Soft ribbon',
      detail: ['color #5AFF00', '2 behind the head 82.7%', 'brightness 100%'],
    });
    expect(toHex(trace!.blend!.own)).toBe('#4ad300');
    expect(trace!.blend).toMatchObject({ amount: 0.5, kind: 'cross', hold: false });
    expect(trace!.blend!.from).toMatchObject({ clipId: 'hit', rgb: [120, 0, 220], blend: null });
    expect(rgb).toEqual(strip([hit(), resume()], 315500)[82]);
    // The incoming head is already seven lights along, then at 92 when the blend ends.
    const head = (ms: number) =>
      78 +
      Array.from({ length: 62 }, (_, i) => sampleCustom(drive(), momentAt(tm, 315000, ms), i, 62, null)).findIndex(
        (s) => s.behind === 0,
      );
    expect([315000, 315500, 316000].map(head)).toEqual([78, 85, 92]);
  });

  it('starts on the outgoing look, ends on the incoming one, and agrees however it is reached', () => {
    const clips = [hit(), resume()];
    expect(strip(clips, 315000)).toEqual(strip([hit()], 314999));
    const { blend: _, ...cut } = resume();
    expect(strip(clips, 316000)).toEqual(strip([hit(), cut], 316000));
    const times = Array.from({ length: 401 }, (_, i) => 313000 + i * 10);
    const played = times.map((ms) => strip(clips, ms));
    for (const i of [400, 250, 0, 251, 200, 399]) expect(strip(clips, times[i]!)).toEqual(played[i]);
  });

  it('keeps the outgoing look moving, or holds its last frame', () => {
    const before = clip('before', 300, 315, { effect: 'custom', custom: drive() });
    const after = (hold: boolean): Clip => ({
      ...clip('after', 315, 330, { effect: 'solid', params: { color: '#000000' } }),
      blend: { kind: 'cross', length: { value: 2, unit: 'counts' }, hold },
    });
    const free = clip('free', 300, 330, { effect: 'custom', custom: drive() });
    const half = (ms: number, hold: boolean) => strip([before, after(hold)], ms).map((c) => c.map((v) => v * 2));
    expect(half(316000, false)).toEqual(strip([free], 316000));
    expect(half(316000, true)).toEqual(strip([free], 314999));
    expect(half(316000, true)).not.toEqual(half(316000, false));
  });

  it('fades through black, follows a blend that is still running and stops at a short clip', () => {
    const solid = (id: string, start: number, end: number, color: string, patch: Partial<Clip> = {}) =>
      clip(id, start, end, { effect: 'solid', params: { color }, ...patch });
    const fade = (kind: 'cross' | 'black', value: number): Partial<Clip> => ({
      blend: { kind, length: { value, unit: 'seconds' }, hold: false },
    });
    const black = [solid('a', 0, 4, '#ff0000'), solid('b', 4, 8, '#0000ff', fade('black', 2))];
    expect([4000, 4500, 5000, 5500, 6000].map((ms) => hexes(black, ms)[0])).toEqual([
      '#ff0000',
      '#800000',
      '#000000',
      '#000080',
      '#0000ff',
    ]);
    // Green took over at 4 and is half in at 5, when white starts. It keeps coming in underneath.
    const chain = [
      solid('a', 0, 4, '#ff0000'),
      solid('b', 4, 5, '#00ff00', fade('cross', 2)),
      solid('c', 5, 9, '#ffffff', fade('cross', 2)),
    ];
    // Green's own one-second clip limits its blend.
    expect(hexes(chain, 4500)[0]).toBe('#808000');
    expect(hexes(chain, 5000)[0]).toBe('#00ff00');
    expect(hexes(chain, 6000)[0]).toBe('#80ff80');
    expect(hexes([solid('first', 0, 4, '#ffffff', fade('cross', 1))], 500)[0]).toBe('#808080');
  });

  it('blends from a lower track when nothing came before on its own', () => {
    const show = showWith([]);
    show.tracks.push({ ...show.tracks[0]!, id: 'below' });
    const a = { effect: 'solid', length: 8, params: { color: '#ff0000' } };
    show.clips = [
      { ...a, id: 'low', trackId: 'below', start: 0 },
      {
        ...a,
        id: 'top',
        trackId: show.tracks[0]!.id,
        start: 4,
        params: { color: '#0000ff' },
        blend: { kind: 'cross', length: { value: 2, unit: 'counts' }, hold: false },
      },
    ];
    const frame = performerLeds(buildFrameContext(show, tm, 5000), 0)!;
    expect(frame[0]).toEqual([127.5, 0, 127.5]);
    show.tracks[1]!.mute = true;
    expect(performerLeds(buildFrameContext(show, tm, 5000), 0)![0]).toEqual([0, 0, 127.5]);
  });
});

describe('layers over chosen lights', () => {
  it('ends an accent on the motion that kept running underneath', () => {
    const plain = [hit(), resume()],
      accented = [hit(), resume({ layers: [gold()] })];
    for (let ms = 319900; ms <= 320500; ms += 20) {
      const a = strip(plain, ms),
        b = strip(accented, ms);
      const on = ms >= 320000 && ms < 320300;
      b.forEach((rgb, i) => {
        if (on && i >= 82 && i < 89) expect(toHex(rgb)).toBe('#ff8200');
        else expect(rgb).toEqual(a[i]);
      });
    }
  });

  it('keeps dark lights black under every clip, layer and blend', () => {
    const everything = gold({ lights: [], at: 0, for: null, mode: 'add' });
    const clips = [
      clip('lit', 310, 315, { effect: 'solid', params: { color: '#ffffff' }, layers: [everything] }),
      resume({ layers: [everything] }),
    ];
    for (let ms = 310000; ms < 335000; ms += 230)
      strip(clips, ms).forEach((rgb, i) => {
        if (isDark(i)) expect(rgb).toEqual([0, 0, 0]);
        else expect(Math.max(...rgb)).toBeGreaterThan(0);
      });
    expect(scene(clips, 311000).explain(60)).toMatchObject({ dark: true, rgb: [0, 0, 0] });
  });

  it('builds the ribbon from a still gradient and a moving brightness', () => {
    const ribbon = startCustom('Soft ribbon');
    const light: LightLayer = {
      ...newLayer('Moving brightness', []),
      mode: 'scale',
      custom: { ...ribbon, color: startCustom('Steady', '#000000').color },
    };
    const made = clip('made', 0, 20, { effect: 'custom', custom: { ...ribbon, motion: null }, layers: [light] });
    const whole = clip('whole', 0, 20, { effect: 'custom', custom: ribbon });
    for (const ms of [0, 500, 4339, 4340, 9000])
      strip([made], ms).forEach((rgb, i) =>
        rgb.forEach((v, c) => expect(v).toBeCloseTo(strip([whole], ms)[i]![c]!, 6)),
      );
  });

  it('combines by the stated rule and stacks from the bottom up', () => {
    const below: [number, number, number] = [200, 100, 0],
      own: [number, number, number] = [100, 200, 40];
    expect(combine('replace', 10, below, own, 1)).toEqual(own);
    expect(combine('mix', 50, below, own, 1)).toEqual([150, 150, 20]);
    expect(combine('scale', 100, below, own, 0.5)).toEqual([100, 50, 0]);
    expect(combine('scale', 50, below, own, 0)).toEqual([100, 50, 0]);
    expect(combine('add', 50, below, own, 1)).toEqual([250, 200, 20]);
    expect(combine('add', 100, below, own, 1)).toEqual([255, 255, 40]);

    const base = { effect: 'solid', params: { color: '#ff0000' } };
    const red = newLayer('White', [{ from: 1, to: 10 }], '#ffffff'),
      dim = { ...newLayer('Half', [{ from: 6, to: 20 }], '#0000ff'), mode: 'mix' as const, amount: 50 };
    const look = clip('c', 0, 8, { ...base, layers: [red, dim] });
    expect([0, 5, 10, 20].map((i) => hexes([look], 0)[i])).toEqual(['#ffffff', '#8080ff', '#800080', '#ff0000']);
    look.layers!.reverse();
    expect(hexes([look], 0)[5]).toBe('#ffffff');
    look.layers![0]!.off = true;
    expect(hexes([look], 0)[10]).toBe('#ff0000');
    // Black is a color, not a gap.
    look.layers = [newLayer('Out', [{ from: 3, to: 3 }], '#000000')];
    expect(hexes([look], 0).slice(1, 4)).toEqual(['#ff0000', '#000000', '#ff0000']);
  });

  it('hides or isolates a layer without changing the clip', () => {
    const a = newLayer('A', [{ from: 1, to: 4 }], '#00ff00'),
      b = newLayer('B', [{ from: 3, to: 6 }], '#0000ff');
    const look = clip('c', 0, 8, { effect: 'solid', params: { color: '#ff0000' }, layers: [a, b] });
    const see = (view: Omit<LayerView, 'clipId'>) =>
      strip([look], 0, { clipId: 'c', ...view })
        .slice(0, 7)
        .map((c) => 'RGB-'[c.findIndex((v) => v > 0)] ?? '-')
        .join('');
    expect(see({ hidden: [], only: null })).toBe('GGBBBBR');
    expect(see({ hidden: [b.id], only: null })).toBe('GGGGRRR');
    expect(see({ hidden: [], only: b.id })).toBe('--BBBB-');
    expect(hexes([look], 0)[4]).toBe('#0000ff');
  });

  it('runs a path in the order it was written, and can keep time with the show', () => {
    const path = parseLights('10-6, 20-22', 164)!;
    expect([...lightPlaces(path)]).toEqual([9, 8, 7, 6, 5, 19, 20, 21].map((n, i) => [n, i]));
    const run = (custom: CustomEffect) =>
      clip('c', 10, 30, {
        effect: 'solid',
        params: { color: '#000000' },
        layers: [{ ...newLayer('Run', path), custom }],
      });
    const steps: CustomEffect = {
      ...startCustom('Traveling light', '#ffffff'),
      motion: { ...startCustom().motion!, clock: { value: 8, unit: 'seconds' }, trail: 0, rest: 0 },
    };
    const lit = (c: Clip, ms: number) => strip([c], ms).findIndex((v) => v[0] > 0) + 1;
    expect([0, 1, 4, 5, 7].map((s) => lit(run(steps), 10000 + s * 1000))).toEqual([10, 9, 6, 20, 22]);
    // Two seconds into the second lap of the show.
    expect(lit(run({ ...steps, follows: 'show' }), 10000)).toBe(8);
  });

  it('shows native effects in a layer with their own timing', () => {
    const { custom: _, ...rest } = gold({ at: 2, for: 4 });
    const wipe = { ...rest, effect: 'wipe', params: { color: '#ffffff', reverse: false } };
    const look = clip('c', 0, 8, { effect: 'solid', params: { color: '#000000' }, layers: [wipe] });
    const lit = (ms: number) => strip([look], ms).filter((v) => v[0] > 0).length;
    expect([1999, 2000, 4000, 5990, 6000].map(lit)).toEqual([0, 0, 3, 6, 0]);
  });
});

describe('editing around layers and blends', () => {
  const look = () => resume({ layers: [gold(), gold({ id: 'all', name: 'All', at: 0, for: null })] });

  it('keeps accents on the same moment when a clip is split, trimmed or partly replaced', () => {
    const original = [hit(), look()];
    const right = { ...laterPiece(original[1]!, 320.1, tm), id: 'right' };
    expect(right.blend).toBeUndefined();
    expect(right.layers!.map((l) => [l.at, l.for])).toEqual([
      [0, 0.2],
      [0, null],
    ]);
    expect(laterPiece(original[1]!, 325, tm).layers!.map((l) => l.id)).toEqual(['all']);
    const trimmed = retimeLayers(original[1]!, 315, 313, tm);
    expect(trimmed.layers![0]).toMatchObject({ at: 7, for: 0.3 });

    const show = showWith([{ ...look(), start: 100 }]);
    const plan = planSequence(
      show,
      [{ effect: 'solid', length: 2, params: { color: '#ffffff' } }],
      show.tracks[0]!.id,
      102,
      1,
    );
    const tail = plan.clips!.find((c) => c.start === 104)!;
    expect(tail.layers![0]).toMatchObject({ at: 1, for: 0.3 });
    expect(tail.blend).toBeUndefined();
    expect(plan.clips!.find((c) => c.start === 100)!.blend).toBeDefined();
  });

  it('keeps both when the strip is split or merged', () => {
    const { id: _, trackId: _t, start: _s, segments: _p, ...step } = look();
    const plain = { ...step, effect: 'solid', params: { color: '#ffffff' } };
    const split = splitSegment([plain], 0, 164);
    expect(split[0]).toMatchObject({ layers: plain.layers, blend: plain.blend });
    expect(mergeSegment(split, 0)[0]).toEqual({ ...plain, keys: undefined, custom: undefined });
  });

  it('saves and reopens, refuses damaged layers and keeps ordinary shows in format 2', () => {
    const show = showWith([hit(), look()]);
    show.sequences = [
      {
        id: 's',
        name: 'With layers',
        steps: [{ effect: 'solid', length: 4, params: { color: '#ffffff' }, layers: [gold()] }],
      },
    ];
    expect(JSON.parse(serializeShow(show)).schemaVersion).toBe(3);
    expect(parseShow(serializeShow(show))).toEqual(show);

    const plain = showWith([hit()]);
    expect(JSON.parse(serializeShow(plain)).schemaVersion).toBe(3);
    delete plain.profiles[0]!.dark;
    expect(JSON.parse(serializeShow(plain)).schemaVersion).toBe(2);
    for (const patch of [
      {
        lights: [
          { from: 1, to: 5 },
          { from: 9, to: 4 },
        ],
      },
      { lights: [{ from: 0, to: 5 }] },
      { for: 0 },
      { at: -1 },
      { mode: 'screen' },
      { custom: undefined },
      { extra: 1 },
    ]) {
      const bad = structuredClone(show);
      Object.assign(bad.clips[1]!.layers![0]!, patch);
      expect(() => parseShow(JSON.stringify(bad)), JSON.stringify(patch)).toThrow(/damaged/);
    }
  });

  it('blocks export by name until layers are off and blends are cuts', () => {
    const issues = (clips: Clip[]) =>
      compileShow(showWith(clips))
        .diagnostics.filter((d) => d.severity === 'error')
        .map((d) => d.message);
    const solid = clip('s', 0, 4, { effect: 'solid', params: { color: '#000000' } });
    expect(issues([solid])).toEqual([]);
    expect(issues([{ ...solid, layers: [gold()] }])).toEqual([
      expect.stringMatching(
        /^A layer over “Solid” on All props only plays in Studio\..*leave them out of that clip/,
      ),
    ]);
    expect(issues([{ ...solid, layers: [gold({ off: true })] }])).toEqual([]);
    expect(issues([{ ...solid, blend: resume().blend }])).toEqual([
      expect.stringMatching(/^A crossfade into “Solid” .*Choose Cut for that clip/),
    ]);
  });

  it('reports dark lights a receiver would light', () => {
    const check = (clips: Clip[]) =>
      compileShow(showWith(clips)).diagnostics.find((d) => d.code === 'dark-lights');
    expect(check([hit()])).toBeUndefined();
    const rainbow = clip('r', 0, 4, { effect: 'rainbow', params: { speed: 1 } });
    expect(check([rainbow, hit()])).toMatchObject({
      severity: 'error',
      clipIds: ['r'],
      message: expect.stringContaining('would light 32 lights that Standard strip keeps dark (51–77, 140–144)'),
    });
    const show = showWith([]);
    expect(() =>
      planProposal(show, [
        { op: 'lighting', track: show.tracks[0]!.name, start: 0, steps: [{ length: 4, effect: 'rainbow' }] },
      ]),
    ).toThrow(/keeps dark/);
  });

  it('carries dark runs from a plan into the profile and its first sequence', () => {
    const { drawing, installation } = band();
    const profile = planProfile(
      {
        id: 'p',
        name: 'Band prop',
        drawing,
        installation,
        selections: [],
        ledCount: 164,
        ledType: 0,
        colorOrder: 0,
        brightnessCap: 200,
        parts: installation.runs.map((r) => ({ name: r.name, leds: r.leds! })),
      },
      'built',
    );
    expect(profile.dark).toEqual(DARK);
    const steps = startingSteps(profile, 'profile', 2);
    expect(steps.every((s) => [2, 4].every((i) => s.segments![i]!.params.color === '#000000'))).toBe(true);
    expect(steps[0]!.segments![0]!.params.color).not.toBe('#000000');
    const show = showWith([]);
    show.profiles[0] = { ...profile, id: show.profiles[0]!.id };
    const plan = planSequence(show, steps, show.tracks[0]!.id, 0, 1);
    expect(plan.dark).toBeUndefined();
    expect(plan.previewOnly).toBe(false);
  });
});

it('shows the same colors in the field and the inspector', () => {
  const show = showWith([hit(), resume({ layers: [gold()] })]);
  for (const ms of [314000, 315500, 320100, 325000]) {
    const ctx = buildFrameContext(show, tempoMapOf(show.tempo), ms);
    const s = propScene(ctx, 0)!;
    performerLeds(ctx, 0)!.forEach((rgb, i) => expect(s.explain(i).rgb).toEqual(rgb));
  }
});

it('reads light lists the way people write them', () => {
  expect(parseLights('83–89, 100', 164)).toEqual([
    { from: 83, to: 89 },
    { from: 100, to: 100 },
  ]);
  expect(parseLights(' 5 - 1 ', 164)).toEqual([{ from: 5, to: 1 }]);
  expect(parseLights('', 164)).toEqual([]);
  for (const bad of ['1-5, 4', '0-3', '160-170', 'all', '1--3']) expect(parseLights(bad, 164), bad).toBeNull();
  expect(
    formatLights([
      { from: 50, to: 34 },
      { from: 7, to: 7 },
    ]),
  ).toBe('50–34, 7');
  expect(toRanges([1, 2, 3, 7, 9, 10])).toEqual([
    { from: 1, to: 3 },
    { from: 7, to: 7 },
    { from: 9, to: 10 },
  ]);
});
