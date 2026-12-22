import { applyPatches, enablePatches, produce, produceWithPatches } from 'immer';
import { describe, expect, it } from 'vitest';
import { presetKeys } from './animation';
import { lightingDifferences, showBinary } from './binary';
import { compileShow, exportReadiness } from './compile';
import { sameLook } from './looks';
import { minuteShow } from './minute.fixture';
import type { Show, StripSegment } from './model';
import { clockOf, holdHits } from './music';
import {
  addChange,
  changeLookOf,
  compareLights,
  keepChange,
  moveChange,
  moveEdge,
  parseTime,
  passageLanes,
  phaseOf,
  removeLook,
  timingChanges,
  twins,
  type PhaseRef,
} from './partTiming';
import { buildFrameContext, evalClip, propScene, stripScene } from './render';
import { parseShow, serializeShow } from './schema';
import { clearSpan } from './sequences';
import { tempoMapOf } from './tempo';

enablePatches();
const show = minuteShow();
const track = show.tracks[0]!.id;
const settle = (part: string): PhaseRef => ({ clipId: 'build', part, index: 1 });
const both = [settle('Leg up'), settle('Leg return')];
const strip = (s: Show, ms: number) => {
  const clips = s.clips.filter((c) => c.trackId === track);
  const tm = tempoMapOf(s.tempo);
  const scene = stripScene(clips, { tm, count: 164, seed: 0, dark: s.profiles[0]!.dark }, ms);
  return Array.from({ length: 164 }, (_, i) => scene.color(i));
};
const leg = (i: number) => i < 50;
const startOf = (s: Show, ref: PhaseRef) => phaseOf(s, ref)!.phase.startMs;

describe('shortening the first leg climb', () => {
  const [after, , undo] = produceWithPatches(show, (d) => moveChange(d, both, 277900));

  it('settles at 4:37.900 and the head still reaches the top', () => {
    for (const ref of both) expect(startOf(after, ref)).toBeCloseTo(277900, 6);
    const climb = after.clips[1]!.segments![0]!;
    expect(climb.custom!.motion!.clock).toEqual({ value: 2.9, unit: 'seconds' });
    // The blend is over by 4:38, so compare the last climbing moment with the first settled one.
    expect(strip(show, 278399)[32]![1]).toBeGreaterThan(200);
    expect(strip(show, 278399)[0]).toEqual([0, 0, 0]);
    expect(strip(show, 278400)[0]).toEqual([0, 200, 0]);
    expect(strip(after, 278000)[0]).toEqual([0, 200, 0]);
  });
  it('leaves every other light and time exactly as it was', () => {
    for (let ms = 265000; ms < 340000; ms += 50) {
      const a = strip(show, ms),
        b = strip(after, ms);
      const changed = a.flatMap((c, i) => (c.some((v, k) => v !== b[i]![k]) ? [i] : []));
      expect(changed.every(leg)).toBe(true);
      if (ms < 275000 || ms >= 278400) expect(changed).toEqual([]);
    }
  });
  it('reports what moved, what held and the end of the blend', () => {
    const lines = timingChanges(show, after);
    expect(lines).toEqual([
      'Leg up and Leg return · Climb now ends at 4:37.900 instead of 4:38.400, then Solid plays.',
      'Leg up and Leg return · the blend into this passage lasts until 4:38.000, so its last 0.1 s now shows Solid instead of Climb.',
      expect.stringMatching(/^Leg up and Leg return · Climb: .*2\.9 s/),
    ]);
    const check = compareLights(show, after, track)!;
    expect(check.changed.map((c) => c.part)).toEqual(['Leg up', 'Leg return']);
    expect(check.changed[0]!.to).toBeLessThanOrEqual(278400 + check.stepMs);
    expect(check.same).toEqual(['Back routing', 'Shield', 'Eye routing', 'Eye']);
  });
  it('comes back with undo', () => expect(applyPatches(after, undo)).toEqual(show));
  it('can keep the speed instead of finishing on the boundary', () => {
    const cut = produce(show, (d) => moveChange(d, both, 277900, false));
    expect(cut.clips[1]!.segments![0]!.custom).toEqual(show.clips[1]!.segments![0]!.custom);
  });
});

it('starts each look on its own clock without restarting the parts beside it', () => {
  const [a, b] = [strip(show, 278399), strip(show, 278401)];
  for (let i = 77; i < 164; i++)
    for (const k of [0, 1, 2]) expect(Math.abs(a[i]![k]! - b[i]![k]!)).toBeLessThan(1);
});
it('finds both sides of the leg and lists parts across passages', () => {
  expect(twins(show, both[0]!)).toEqual([both[1]]);
  expect(twins(show, { clipId: 'build', part: 'Eye', index: 0 })).toEqual([]);
  const lanes = passageLanes(show, track, 275000, 310000);
  expect(lanes.map((l) => [l.part, l.blocks.length])).toEqual([
    ['Leg up', 3],
    ['Leg return', 3],
    ['Back routing', 2],
    ['Shield', 2],
    ['Eye routing', 2],
    ['Eye', 2],
  ]);
});
it('saves later looks in format 3, which older releases refuse to open', () => {
  const plain = structuredClone(show);
  for (const clip of plain.clips) {
    delete clip.blend;
    for (const part of clip.segments!) {
      if (part.custom) Object.assign(part, { effect: 'solid', params: { color: '#112233' }, custom: undefined });
      delete part.custom;
    }
  }
  delete plain.profiles[0]!.dark;
  delete plain.music;
  const saved = serializeShow(plain);
  expect(JSON.parse(saved).schemaVersion).toBe(3);
  expect(parseShow(saved)).toEqual(plain);
  expect(parseShow(serializeShow(show)).clips).toEqual(show.clips);
});
describe('later looks on a receiver', () => {
  const tm = tempoMapOf(show.tempo);
  const second = (value: number) => ({ value, unit: 'seconds' as const });
  const solid = (color: string) => ({ effect: 'solid', params: { color } });
  const meteor = (reverse: boolean) => ({
    effect: 'meteor',
    params: { color: '#00ff00', speed: 0.3, width: 0.2, reverse },
  });
  const breathe = { effect: 'breathe', params: { color: '#7800dc', speed: 0.9 } };
  type Part = Omit<StripSegment, 'name' | 'leds'>;
  const strip = (leg: Part, shield: Part, eye: Part) =>
    produce(show, (d) => {
      delete d.profiles[0]!.dark;
      d.clips = [
        { id: 'one', trackId: track, start: 275, length: 10, effect: 'segments', params: {}, segments: [] },
      ];
      d.clips[0]!.segments = [
        { name: 'Leg', leds: 50, ...leg },
        { name: 'Shield', leds: 94, ...shield },
        { name: 'Eye', leds: 20, ...eye },
      ];
    });
  /** Plays a file the way the firmware does: the first group that is running, from its own start. */
  function receiver({ wire }: ReturnType<typeof compileShow>, ms: number) {
    const at = wire.events.findIndex((e) => ms >= e.startMs && ms < e.startMs + e.durationMs);
    if (at < 0) return null;
    const out: number[][] = [];
    for (let i = at; out.length < 164; i++) {
      const e = wire.events[i]!;
      const clip = {
        id: '',
        trackId: '',
        start: 0,
        length: 1,
        effect: e.effect,
        params: { ...e },
        keys: e.keys,
      } as never;
      for (let led = 0; led < e.range!.count; led++)
        out.push(
          evalClip(clip, { startMs: e.startMs, endMs: e.startMs + e.durationMs }, tm, ms, led, e.range!.count, 0, {
            x: 0,
            y: 0,
          }),
        );
    }
    return out;
  }
  function agrees(made: Show) {
    const result = compileShow(made);
    expect(exportReadiness(result).canExport).toBe(true);
    expect(lightingDifferences(result.wire, showBinary(result.wire))).toEqual([]);
    const context = buildFrameContext(made, tm, 0);
    for (let ms = 274990; ms < 285010; ms += 10) {
      context.tMs = ms;
      const scene = propScene(context, 0)!;
      const plays = receiver(result, ms) ?? Array.from({ length: 164 }, () => [0, 0, 0]);
      expect(plays, 'at ' + ms).toEqual(plays.map((_, led) => scene.color(led)));
    }
    return result;
  }
  it('settles one part without restarting the parts that keep moving', () => {
    const made = strip(
      { ...meteor(false), later: [{ at: second(3.4), ...solid('#00c800') }] },
      meteor(true),
      breathe,
    );
    const { wire } = agrees(made);
    // The second group starts with the clip, so the shield and eye keep their place. The first hides it.
    expect(wire.events.map((e) => [e.startMs, e.durationMs, e.range!.offset])).toEqual([
      [275000, 3400, 0],
      [275000, 3400, 50],
      [275000, 3400, 144],
      [275000, 10000, 0],
      [275000, 10000, 50],
      [275000, 10000, 144],
    ]);
  });
  it('starts a moving look at its own time over steady parts', () => {
    agrees(
      strip(
        { ...solid('#00ff00'), later: [{ at: second(2), ...meteor(false) }] },
        solid('#123456'),
        solid('#7800dc'),
      ),
    );
    agrees(
      strip(
        {
          ...solid('#00ff00'),
          later: [
            { at: second(2), ...meteor(false) },
            { at: second(6), ...solid('#ffffff') },
          ],
        },
        { ...solid('#123456'), later: [{ at: second(8), ...solid('#654321') }] },
        { ...breathe, later: [{ at: second(2), ...solid('#7800dc') }] },
      ),
    );
  });
  it('refuses parts that would need two starts at once, and names them', () => {
    const made = strip(
      { ...solid('#00ff00'), later: [{ at: second(2), ...meteor(false) }] },
      solid('#123456'),
      breathe,
    );
    const result = compileShow(made);
    expect(exportReadiness(result).canExport).toBe(false);
    expect(result.diagnostics[0]).toMatchObject({ code: 'part-clocks', clipIds: ['one'] });
    expect(result.diagnostics[0]!.message).toContain('“Leg” and “Eye”');
    // Keys are spread over the whole look, so a change elsewhere would cut them short.
    const keyed = { ...solid('#7800dc'), keys: presetKeys({ ...solid('#7800dc'), length: 10 }, 'Swell') };
    const cut = strip(
      { ...solid('#00ff00'), later: [{ at: second(2), ...solid('#ff0000') }] },
      solid('#123456'),
      keyed,
    );
    expect(compileShow(cut).diagnostics[0]!.code).toBe('part-clocks');
    agrees(strip(solid('#00ff00'), solid('#123456'), keyed));
  });
});

describe('editing', () => {
  it('adds, replaces and removes a look in one part', () => {
    const added = produce(show, (d) => addChange(d, [{ clipId: 'fast', part: 'Eye' }], 300000, 'counts'));
    const ref = { clipId: 'fast', part: 'Eye', index: 1 };
    expect(startOf(added, ref)).toBeCloseTo(300000, 6);
    expect(added.clips[2]!.segments!.find((p) => p.name === 'Eye')!.later![0]!.at).toEqual({
      value: 15,
      unit: 'counts',
    });
    const white = { effect: 'solid', params: { color: '#ffffff' } };
    const changed = produce(added, (d) => changeLookOf(d, ref, white));
    expect(sameLook(phaseOf(changed, ref)!.phase.look, white)).toBe(true);
    expect(produce(changed, (d) => removeLook(d, [ref]))).toEqual(show);
    const first = produce(changed, (d) => removeLook(d, [{ ...ref, index: 0 }]));
    const eye = first.clips[2]!.segments!.find((p) => p.name === 'Eye')!;
    expect(sameLook(eye, white)).toBe(true);
    expect(eye.later).toBeUndefined();
  });
  it('will not cross a neighbor, a fixed hit or a locked track', () => {
    expect(() => produce(show, (d) => moveChange(d, both, 285000))).toThrow('between 4:35.050 and 4:44.950');
    expect(() => produce(show, (d) => moveEdge(d, track, 310000, 309000))).toThrow('Big hit is fixed at 5:10.000');
    const locked = produce(show, (d) => void (d.tracks[0]!.lock = true));
    expect(() => produce(locked, (d) => moveChange(d, both, 277900))).toThrow('Unlock');
  });
  it('moves a passage edge while part changes keep their times', () => {
    const early = produce(show, (d) => moveEdge(d, track, 275000, 274000));
    expect(early.clips[0]!.length).toBe(9);
    expect(early.clips[1]!.start).toBe(274);
    expect(startOf(early, both[0]!)).toBeCloseTo(278400, 6);
    expect(early.clips[1]!.segments![0]!.custom!.motion!.clock.value).toBe(4.4);
    expect(() => produce(show, (d) => moveEdge(d, track, 275000, 278400))).toThrow('changes at 4:38.400');
  });
  it('keeps each half when a clip is divided after a change', () => {
    const cut = structuredClone(show.clips);
    const rest = clearSpan(cut, show.tracks, 280, 281, tempoMapOf(show.tempo));
    const pieces = rest.filter(
      (c) => c.segments!.some((p) => p.name === 'Leg up') && c.start >= 275 && c.start < 285,
    );
    const later = pieces.find((c) => c.start === 281)!;
    expect(later.segments![0]).toMatchObject({ name: 'Leg up', leds: 33, params: { color: '#00c800' } });
    expect(later.segments![0]!.later).toBeUndefined();
    expect(later.segments![0]!.custom).toBeUndefined();
  });
  it('keeps the time or the count when the tempo changes', () => {
    const counts = produce(show, (d) => keepChange(d, [both[0]!], 'counts'));
    expect(startOf(counts, both[0]!)).toBeCloseTo(278400, 6);
    const faster = produce(counts, (d) => void (d.tempo[0]!.bpm = 120));
    const clip = tempoMapOf(faster.tempo).beatToMs(275);
    expect(startOf(faster, both[0]!) - clip).toBeCloseTo(1700, 6);
    expect(startOf(faster, both[1]!) - clip).toBeCloseTo(3400, 6);
  });
  it('holds a part change on a fixed hit through a tempo change', () => {
    const pinned = produce(show, (d) => {
      d.music!.moments.push({ id: 'x', label: 'Settle', kind: 'hit', keeps: 'time', at: 278400 });
      keepChange(d, both, 'counts');
    });
    const after = produce(pinned, (d) => {
      const before = clockOf(d as Show);
      d.tempo = [{ startBeat: 0, bpm: 61, beatsPerMeasure: 4 }];
      holdHits(d as Show, before);
    });
    for (const ref of both) expect(startOf(after, ref)).toBeCloseTo(278400, 3);
  });
});
it('reads times the way people write them', () => {
  expect(['4:37.9', '277.9', '4:37.900', '0:05', '4:61', 'soon', ''].map(parseTime)).toEqual([
    277900,
    277900,
    277900,
    5000,
    null,
    null,
    null,
  ]);
});
