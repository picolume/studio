import { describe, expect, it } from 'vitest';
import { addKey, keyAt, presetKeys, MAX_KEYS } from './animation';
import { showBinary, lightingDifferences } from './binary';
import { compileShow, HEADER_BYTES, SEGMENT_EVENT_BYTES, receiverVersion } from './compile';
import { ledPositions, profileSteps, resizeParts, routes, readProfiles } from './props';
import { evalClip } from './render';
import { addProfile, updateProfile, setProfile } from './roster';
import { parseShow, serializeShow, showSchema } from './schema';
import { splitSegment, mergeSegment } from './segments';
import { sequenceClips, planSequence } from './sequences';
import { designerShow, openingShow, staffShow } from './studio';
import { tempoMapOf } from './tempo';

const step = { effect: 'solid', length: 2, params: { color: '#ffffff' } };
describe('prop profiles', () => {
  it('spaces pixels by path length and avoids doubling the seam of a closed loop', () => {
    const a = { x: 0, y: 0 },
      b = { x: 10, y: 0 },
      c = { x: 10, y: 30 };
    expect(ledPositions([a, b, c], 5)).toEqual([a, b, { x: 10, y: 10 }, { x: 10, y: 20 }, c]);
    const ring = ledPositions(routes.Ring, 32);
    expect(ring[0]).not.toEqual(ring.at(-1));
    expect(ledPositions([a, a, b], 1)).toEqual([a]);
    expect(ledPositions([], 10)).toEqual([]);
  });
  it('resizes parts without gaps and preserves independent project copies', () => {
    const show = designerShow(),
      profile = show.profiles[0]!;
    const copy = readProfiles(JSON.stringify([profile]))[0]!;
    const resized = resizeParts(copy.design!.parts, 3);
    expect(resized.map((p) => p.leds)).toEqual([1, 1, 1]);
    expect(() => resizeParts(resized, 2)).toThrow();
    const local = addProfile(show, 'copy', copy);
    setProfile(show, [show.performers[0]!.id], local.id);
    expect(show.performers[0]!.profileId).toBe('copy');
    expect(() => updateProfile(show, local.id, { ledCount: 3 })).toThrow();
    local.design!.parts[1]!.name = 'New';
    expect(copy.design!.parts[1]!.name).toBe('Center');
    expect(profileSteps(local.design!.parts)[0]!.segments![1]!.name).toBe('New');
    expect(() => readProfiles(JSON.stringify([{ ...profile, ledCount: 1 }]))).toThrow();
  });
  it('keeps editable routes, sequence keys and clip keys across a project round trip', () => {
    const show = designerShow();
    const saved = parseShow(serializeShow(show));
    expect(saved.profiles).toEqual(show.profiles);
    expect(saved.sequences).toEqual(show.sequences);
    expect(saved.clips).toEqual(show.clips);
    saved.profiles[0]!.design!.points = [
      { x: 3, y: 3 },
      { x: 3, y: 3 },
    ];
    expect(showSchema.safeParse(saved).success).toBe(false);
  });
});
describe('keyframed lighting', () => {
  it('integrates speed through key boundaries and samples all five easing curves', () => {
    const keys = presetKeys(step, 'Accelerate');
    expect(keyAt(keys, 100).averageSpeed).toBeCloseTo(2.1);
    const expanded = addKey(keys, 50);
    expect(expanded[1]!.speed).toBeCloseTo(2.1);
    expect(keyAt(expanded, 50.001).averageSpeed).toBeCloseTo(keyAt(expanded, 49.999).averageSpeed, 3);
    expect(addKey(expanded, 50)).toBe(expanded);
    const fade = presetKeys(step, 'Fade in');
    for (const [curve, value] of [
      ['Smooth', 16],
      ['Hold', 0],
      ['Linear', 25],
      ['Ease in', 6],
      ['Ease out', 44],
    ] as const) {
      const test = fade.map((k) => ({ ...k, curve }));
      expect(keyAt(test, 25).brightness).toBe(value);
      expect(keyAt(test, 100).brightness).toBe(100);
    }
  });
  it('isolates placements, repeats and split effects', () => {
    const keys = presetKeys(step, 'Fade in');
    const split = splitSegment([{ ...step, keys }], 0, 164);
    const clips = sequenceClips(split, 'track', 0, 2);
    clips[0]!.segments![0]!.keys![0]!.brightness = 100;
    expect(clips[1]!.segments![0]!.keys![0]!.brightness).toBe(0);
    expect(clips[0]!.segments![1]!.keys![0]!.brightness).toBe(0);
    expect(mergeSegment(split, 1)[0]!.keys).toEqual(keys);
    const tm = tempoMapOf(openingShow().tempo);
    const sample = (led: number) =>
      evalClip(clips[0]!, { startMs: 0, endMs: 1000 }, tm, 500, led, 164, 1, { x: 0, y: 0 });
    expect(sample(81)).toEqual([255, 255, 255]);
    expect(sample(82)).toEqual([127.5, 127.5, 127.5]);
  });
  it('only upgrades played animations and keeps the cue trailer after the key table', () => {
    const show = designerShow();
    const r = compileShow(show),
      file = showBinary(r.wire);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(file.length).toBe(r.byteSize);
    expect(file[4]).toBe(5);
    expect(file[8]).toBe(42);
    const start = HEADER_BYTES + r.eventCount * SEGMENT_EVENT_BYTES;
    expect(String.fromCharCode(...file.slice(start + 420, start + 424))).toBe('CUE1');
    expect(lightingDifferences(r.wire, file)).toEqual([]);
    file[start + 3] = 90;
    expect(lightingDifferences(r.wire, file)).toContain('lighting events');
    show.clips = staffShow().clips;
    expect(receiverVersion(compileShow(show).wire.events)).toBe(4);
    show.clips = openingShow().clips;
    expect(receiverVersion(compileShow(show).wire.events)).toBe(3);
  });
  it('rejects malformed timing and supports whole-strip v5 until capacity is exceeded', () => {
    const show = openingShow(),
      track = show.tracks[0]!.id;
    const keys = presetKeys(step, 'Swell');
    show.clips = sequenceClips([{ ...step, keys }], track, 0);
    expect(showBinary(compileShow(show).wire)[4]).toBe(5);
    show.clips[0]!.keys![1]!.at = 0;
    expect(showSchema.safeParse(show).success).toBe(false);
    expect(() => showBinary(compileShow(show).wire)).toThrow();
    show.clips = [];
    show.lengthBeats = 1000;
    const plan = planSequence(show, [{ ...step, keys }], track, 0, Math.ceil(MAX_KEYS / 3));
    expect(plan.error).toContain('1024');
  });
});
