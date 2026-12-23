import { describe, expect, it } from 'vitest';
import { reviewAssignment } from './assignment';
import { compileShow, exportReadiness } from './compile';
import {
  customChanges,
  customStarts,
  describeStep,
  momentAt,
  paletteAt,
  sampleCustom,
  startCustom,
  toHex,
  type CustomStart,
} from './customEffect';
import { paramsFor } from './effects';
import type { Clip, CustomEffect, Show, StripSegment } from './model';
import { planProposal } from './proposals';
import { evalClip, performerLeds, buildFrameContext } from './render';
import { parseShow, serializeShow } from './schema';
import { forPart, mergeSegment, splitSegment, withPart } from './segments';
import { planSequence } from './sequences';
import { designerShow } from './studio';
import { TempoMap, tempoMapOf } from './tempo';

const tm = new TempoMap([{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }]);
const ribbon = () => startCustom('Soft ribbon');
const shorter = (e: CustomEffect, trail: number, tail = e.motion!.tail): CustomEffect => ({
  ...e,
  motion: { ...e.motion!, trail, tail },
});
const at = (e: CustomEffect, ms: number, led: number, count = 62, tempo = tm) =>
  sampleCustom(e, momentAt(tempo, 0, ms), led, count, null);
/** Levels by distance behind the leading light, read off the strip. */
function levels(e: CustomEffect, ms: number, count = 62) {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const s = at(e, ms, i, count);
    if (s.behind !== null) out[s.behind] = Math.round(s.motion);
  }
  return out;
}
const solid = (name: string, leds: number, color: string): StripSegment => ({
  name,
  leds,
  effect: 'solid',
  params: { color },
});
/** The five runs of the 2026 prop. Addresses are one-based in the notes. */
const parts = (effect: CustomEffect): StripSegment[] => [
  solid('Leg', 50, '#00c800'),
  solid('Routing', 27, '#000000'),
  { name: 'Shield', leds: 62, effect: 'custom', params: {}, custom: effect },
  solid('Neck', 5, '#000000'),
  { name: 'Eye', leds: 20, effect: 'breathe', params: { color: '#7800dc', speed: 1 } },
];
const clip = (effect: CustomEffect, patch: Partial<Clip> = {}): Clip => ({
  id: 'look',
  trackId: 'all',
  start: 0,
  length: 20,
  effect: 'segments',
  params: {},
  segments: parts(effect),
  ...patch,
});
const strip = (c: Clip, ms: number) =>
  Array.from({ length: 164 }, (_, i) =>
    evalClip(c, { startMs: 0, endMs: 20000 }, tm, ms, i, 164, 0, { x: 0, y: 0 }),
  );
function showWith(effect: CustomEffect): Show {
  const show = structuredClone(designerShow());
  show.clips = [clip(effect, { trackId: show.tracks[0]!.id, length: 8 })];
  show.sequences = [];
  return show;
}

describe('the trailing light from the 2026 shield', () => {
  it('matches the written levels and shortens to four without moving anything else', () => {
    const long = ribbon();
    expect(levels(long, 4270).slice(0, 12)).toEqual([255, 233, 211, 189, 167, 145, 123, 101, 79, 57, 12, 12]);
    const short = shorter(long, 4, 55);
    expect(levels(short, 4270).slice(0, 7)).toEqual([255, 205, 155, 105, 55, 12, 12]);
    // Changing only the length keeps both ends of the trail.
    expect(levels(shorter(long, 4), 4270).filter((v) => v > 12)).toEqual([255, 206, 156, 107, 57]);

    // Every part over two laps, every 10 ms.
    const before = clip(long),
      after = clip(short);
    for (let ms = 0; ms < 8680; ms += 10) {
      const a = strip(before, ms),
        b = strip(after, ms);
      const head = 77 + (Math.floor(ms / 70 + 1e-6) % 62);
      expect(b[head]).toEqual(a[head]);
      expect([...b.slice(0, 77), ...b.slice(139)]).toEqual([...a.slice(0, 77), ...a.slice(139)]);
      const lit = at(short, ms, head - 77);
      expect([lit.behind, lit.motion]).toEqual([0, 255]);
    }
    expect(customChanges(long, shorter(long, 4))).toEqual([
      'Trail: 9 lights behind the head → 4 lights behind the head',
    ]);
  });

  it('reaches the written checkpoints and wraps inside its own part', () => {
    const c = clip(ribbon());
    const head = (ms: number) => 78 + [...Array(62).keys()].findIndex((i) => at(ribbon(), ms, i).behind === 0);
    expect([0, 69, 70, 500, 1000, 4339, 4340].map(head)).toEqual([78, 78, 79, 85, 92, 139, 78]);
    // Two behind at 83 is level 211. Its wrapped trail includes 139 and 138.
    expect(at(ribbon(), 500, 5)).toMatchObject({ behind: 2, motion: 211 });
    expect([139, 138, 137].map((n) => Math.round(at(ribbon(), 500, n - 78).motion))).toEqual([79, 57, 12]);
    const frame = strip(c, 500);
    for (const n of [77, 140, 51, 144]) expect(frame[n - 1]).toEqual([0, 0, 0]);
    expect(describeStep(ribbon().motion!.clock, 62)).toBe('70 ms per light');
  });

  it('lets the trail leave an open path and starts clean', () => {
    const open: CustomEffect = { ...ribbon(), motion: { ...ribbon().motion!, closed: false } };
    expect(at(open, 0, 61)).toMatchObject({ behind: null, motion: 12 });
    // On the second pass the first trail is still leaving the far end.
    expect(at(open, 4340, 61).behind).toBe(1);
    const back: CustomEffect = { ...open, motion: { ...open.motion!, reverse: true } };
    expect([at(back, 700, 51).behind, at(back, 700, 52).behind, at(back, 700, 50).behind]).toEqual([0, 1, null]);
    // Turning the head around leaves the colors where they were.
    expect(at(back, 700, 20).color).toEqual(at(open, 700, 20).color);
  });

  it('gives the same frame after a seek as after playing up to it', () => {
    const c = clip(ribbon());
    const direct = strip(c, 5500);
    for (let ms = 0; ms < 5500; ms += 20) strip(c, ms);
    expect(strip(c, 5500)).toEqual(direct);
  });
});

describe('colors', () => {
  const color = (patch: Partial<CustomEffect['color']>): CustomEffect['color'] => ({
    ...ribbon().color,
    ...patch,
  });
  it('covers the path once and widens edges from the midpoints', () => {
    const e = ribbon();
    expect([0, 61].map((i) => toHex(at(e, 0, i).color))).toEqual(['#00ff28', '#ffffff']);
    const crisp = color({ softness: 0 });
    expect([0, 12, 13, 37, 38, 87, 88].map((n) => toHex(paletteAt(crisp, n)))).toEqual([
      '#00ff28',
      '#00ff28',
      '#5aff00',
      '#5aff00',
      '#7800dc',
      '#be37ff',
      '#ffffff',
    ]);
    expect(paletteAt(color({ softness: 100 }), 12.5)).toEqual([45, 255, 20]);
    // Halfway soft blends only the middle half of the gap.
    expect(toHex(paletteAt(color({ softness: 50 }), 6))).toBe('#00ff28');
    expect(paletteAt(color({ softness: 50 }), 12.5)).toEqual([45, 255, 20]);
  });
  it('repeats equal stripes and joins the last color to the first', () => {
    const e = { ...ribbon(), color: color({ softness: 0, size: 35, loop: true }) };
    const runs: [string, number][] = [];
    for (let i = 0; i < 62; i++) {
      const c = toHex(at(e, 0, i).color);
      if (runs.at(-1)?.[0] === c) runs.at(-1)![1]++;
      else runs.push([c, 1]);
    }
    expect(runs.slice(1, 6).map(([, n]) => n)).toEqual([7, 7, 7, 7, 7]);
    expect(runs[5]![0]).toBe('#00ff28');
  });
  it('plays over time on every light at once, then stops or returns', () => {
    const c = { along: 'time', clock: { value: 6, unit: 'seconds' } } as const;
    const once = {
      ...ribbon(),
      color: color({ ...c, stops: [ribbon().color.stops[0]!, { at: 100, color: '#7800dc', name: '' }] }),
    };
    for (const i of [0, 30, 61]) expect(at(once, 3000, i).color).toEqual([60, 127.5, 130]);
    expect(toHex(at(once, 9000, 4).color)).toBe('#7800dc');
    const looping = { ...once, color: { ...once.color, loop: true } };
    expect(toHex(at(looping, 6000, 4).color)).toBe('#00ff28');
  });
  it('moves separately from the head', () => {
    const e = { ...ribbon(), color: color({ clock: { value: 62, unit: 'seconds' }, loop: true }) };
    expect(at(e, 1000, 1).color).toEqual(at(e, 0, 0).color);
    expect(at(e, 1000, 14).behind).toBe(0);
    const back = { ...e, color: { ...e.color, backward: true } };
    expect(at(back, 1000, 0).color).toEqual(at(back, 0, 1).color);
  });
  it('carries colors on the head', () => {
    const e = { ...ribbon(), color: color({ along: 'head' }) };
    expect(toHex(at(e, 1400, 20).color)).toBe('#00ff28');
    expect(toHex(at(e, 1400, 11).color)).toBe('#ffffff');
    expect(toHex(at(e, 1400, 40).color)).toBe('#ffffff');
  });
  it('gives level lights the same color and follows the path when undrawn', () => {
    const show = designerShow();
    const design = {
      points: [
        { x: 0, y: 300 },
        { x: 0, y: 100 },
        { x: 100, y: 100 },
        { x: 100, y: 300 },
      ],
      parts: [{ name: 'Arch', leds: 11 }],
    };
    const e: CustomEffect = { ...startCustom('Steady'), color: color({ along: 'height' }) };
    const c = { ...show.clips[0]!, effect: 'custom', params: {}, segments: undefined, custom: e };
    const paint = (d?: typeof design) =>
      Array.from({ length: 11 }, (_, i) =>
        toHex(evalClip(c, { startMs: 0, endMs: 1000 }, tm, 0, i, 11, 0, { x: 0, y: 0 }, d)),
      );
    const drawn = paint(design);
    expect(drawn[0]).toBe('#00ff28');
    expect(drawn).toEqual([...drawn].reverse());
    expect(drawn[5]).toBe('#ffffff');
    expect(paint()[10]).toBe('#ffffff');
  });
});

it('pulses between its two levels and follows counts through a tempo change', () => {
  const pulse: CustomEffect = {
    ...startCustom('Slow pulse', '#ffffff'),
    brightness: { low: 45, high: 240, clock: { value: 1.5, unit: 'seconds' } },
  };
  expect([0, 750, 1500].map((ms) => at(pulse, ms, 3).brightness)).toEqual([45, 240, 45]);
  const counted = { ...pulse, brightness: { ...pulse.brightness, clock: { value: 2, unit: 'counts' as const } } };
  const map = new TempoMap([
    { startBeat: 0, bpm: 60, beatsPerMeasure: 4 },
    { startBeat: 2, bpm: 120, beatsPerMeasure: 4 },
  ]);
  expect(at(counted, 1000, 0, 62, map).brightness).toBeCloseTo(240);
  expect(at(counted, 2500, 0, 62, map).brightness).toBeCloseTo(240);
  expect(at(pulse, 2250, 0, 62, map).brightness).toBeCloseTo(240);
});

describe('in a show', () => {
  it('saves as format 3 and reopens unchanged', () => {
    const show = showWith(ribbon());
    show.sequences = [
      { id: 's', name: 'Ribbon', steps: [{ effect: 'custom', length: 4, params: {}, custom: ribbon() }] },
    ];
    const text = serializeShow(show);
    expect(JSON.parse(text).schemaVersion).toBe(3);
    expect(parseShow(text)).toEqual(show);
    show.clips = [];
    expect(JSON.parse(serializeShow(show)).schemaVersion).toBe(3);
    show.sequences = [];
    expect(JSON.parse(serializeShow(show)).schemaVersion).toBe(2);
    for (const name of Object.keys(customStarts) as CustomStart[])
      expect(parseShow(serializeShow(showWith(startCustom(name)))).clips[0]!.segments![2]!.custom).toEqual(
        startCustom(name),
      );
  });
  it('refuses settings it cannot keep or play', () => {
    const open = (change: (part: any) => void) => {
      const data = JSON.parse(serializeShow(showWith(ribbon())));
      change(data.clips[0].segments[2]);
      return () => parseShow(JSON.stringify(data));
    };
    expect(open(() => {})).not.toThrow();
    for (const change of [
      (p: any) => (p.custom.sparkle = 1),
      (p: any) => (p.custom.color.stops[1].at = 0),
      (p: any) => (p.custom.color.along = 'time'),
      (p: any) => (p.custom.brightness.low = 256),
      (p: any) => ((p.custom.motion = null), (p.custom.color.along = 'head')),
      (p: any) => delete p.custom,
      (p: any) => (p.effect = 'solid'),
      (p: any) => (p.custom.motion.clock.value = 0),
    ])
      expect(open(change)).toThrow(/damaged/);
  });
  it('exports in the newer format and names the firmware it needs', () => {
    const show = structuredClone(designerShow());
    const plain = compileShow(show);
    const first = show.clips[0]!;
    show.clips.push(clip(ribbon(), { trackId: first.trackId, start: first.start, length: 1 }));
    const result = compileShow(show);
    expect(plain.wire.layered).toBeUndefined();
    expect(result.wire.layered).toBeTruthy();
    const check = exportReadiness(result);
    expect(check).toMatchObject({ canExport: true, format: 7, maxEvents: 2048 });
    expect(result.eventsPerClip.look).toBe(5);
    const issue = check.issues.find((d) => d.code === 'new-receivers')!;
    expect(issue).toMatchObject({ severity: 'info', clipIds: ['look'] });
    expect(issue.message).toMatch(/custom effects\. Receivers need firmware 0\.4\.0 or later/);
    expect(result.wire.profiles).toEqual(plain.wire.profiles);
  });
  it('goes on the timeline and survives splitting, merging and part edits', () => {
    const show = structuredClone(designerShow());
    const steps = [{ effect: 'custom', length: 2, params: {}, custom: ribbon() }];
    const plan = planSequence(show, steps, show.tracks[0]!.id, 0, 2);
    expect(plan.error).toBeUndefined();
    expect(plan.maxEvents).toBe(2048);
    expect(plan.clips!.filter((c) => c.custom).length).toBe(2);
    const split = splitSegment(steps, 0, 164);
    expect(split[0]!.custom).toBeUndefined();
    expect(split[0]!.segments!.map((p) => p.custom?.name)).toEqual(['Soft ribbon', 'Soft ribbon']);
    const solidPart = withPart(split[0]!, 1, { effect: 'solid', length: 2, params: paramsFor('solid') });
    expect(solidPart.segments!.map((p) => !!p.custom)).toEqual([true, false]);
    expect(forPart(solidPart, 0).custom).toEqual(ribbon());
    expect(mergeSegment([solidPart], 0)[0]).toMatchObject({ effect: 'custom', custom: ribbon() });
    expect(mergeSegment([solidPart], 1)[0]!.custom).toBeUndefined();
  });
  it('shows the same light in the field as in the editor', () => {
    const show = showWith(ribbon());
    const tempo = tempoMapOf(show.tempo);
    const field = performerLeds(buildFrameContext(show, tempo, 500), 0)!;
    expect(field.map(toHex)).toEqual(
      Array.from({ length: 164 }, (_, i) =>
        toHex(evalClip(show.clips[0]!, { startMs: 0, endMs: 4000 }, tempo, 500, i, 164, 0, { x: 0, y: 0 })),
      ),
    );
  });
  it('lets the assistant work around it, and asks for a design to make one', () => {
    const show = showWith(ribbon());
    const marker = planProposal(show, [{ op: 'marker', beat: 4, name: 'Turn' }]);
    expect(marker.show.clips).toEqual(show.clips);
    expect(marker.readiness).toMatchObject({ canExport: true, format: 7 });
    const relit = planProposal(show, [
      { op: 'relight', clip: 'look', part: 'Shield', light: { effect: 'meteor', color: '#ffffff' } },
    ]);
    expect(relit.changes[0]).toContain('remove custom effect “Soft ribbon”');
    expect(relit.show.clips[0]!.segments![2]!.custom).toBeUndefined();
    expect(relit.readiness).toMatchObject({ canExport: true, format: 5 });
    expect(() =>
      planProposal(show, [{ op: 'relight', clip: 'look', part: 'Leg', light: { effect: 'custom' } }]),
    ).toThrow(/needs its design/);
  });
  it('is listed when a build is reversed', () => {
    const before = showWith(ribbon());
    before.clips = [
      {
        ...clip(ribbon()),
        trackId: before.tracks[0]!.id,
        effect: 'custom',
        segments: undefined,
        custom: ribbon(),
      },
    ];
    // A shape with two different ends. The sample wings look the same from either one.
    for (const p of before.profiles)
      p.design!.points = [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 90 },
      ];
    const after = structuredClone(before);
    for (const p of after.profiles) p.design!.points.reverse();
    expect(reviewAssignment(before, after).clips.map((c) => c.kind)).toEqual(['direction']);
    before.clips[0]!.custom = after.clips[0]!.custom = startCustom('Steady');
    expect(reviewAssignment(before, after).clips).toEqual([]);
  });
});
