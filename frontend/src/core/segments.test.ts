import { describe, expect, it } from 'vitest';
import { showBinary, lightingDifferences } from './binary';
import { HEADER_BYTES, EVENT_BYTES, compileShow } from './compile';
import { paramsFor } from './effects';
import { buildFrameContext, performerLeds } from './render';
import { parseShow, serializeShow } from './schema';
import { forPart, mergeSegment, moveBoundary, splitSegment, withPart } from './segments';
import { planSequence, sequenceClips } from './sequences';
import { templateSteps } from './sequenceStart';
import { staffShow, starter } from './studio';
import { tempoMapOf } from './tempo';

describe('segmented sequences', () => {
  it('splits and resizes every step without gaps, and merges using the selected effect', () => {
    const initial = ['solid', 'wipe'].map((effect) => ({ effect, length: 2, params: paramsFor(effect) }));
    const halves = splitSegment(initial, 0, 165);
    const thirds = splitSegment(halves, 1, 165);
    const sized = moveBoundary(moveBoundary(thirds, 0, 32), 1, 132);
    for (const s of sized) expect(s.segments!.map((p) => p.leds)).toEqual([32, 100, 33]);
    expect(moveBoundary(sized, 0, 500)[0]!.segments![1]!.leds).toBe(1);
    expect(moveBoundary(sized, 1, 0)[1]!.segments![1]!.leds).toBe(1);
    const changed = withPart(sized[0]!, 2, { effect: 'fire', length: 2, params: {} });
    expect(forPart(changed, 1).effect).toBe('solid');
    expect(forPart(sized[0]!, 2).effect).toBe('solid');
    const merged = mergeSegment([changed, sized[1]!], 2);
    expect(mergeSegment(merged, 1).map((s) => s.effect)).toEqual(['fire', 'wipe']);
    expect(mergeSegment(halves, 0)).toEqual(initial);
  });
  it('runs a reversed wipe in local coordinates without disturbing either neighbor', () => {
    const show = starter('Demo', 1, 1, 120, 8);
    show.profiles[0]!.ledCount = 8;
    show.clips = sequenceClips(
      [
        {
          effect: 'segments',
          params: {},
          length: 4,
          segments: [
            { name: 'A', leds: 2, effect: 'solid', params: { color: '#ff0000' } },
            { name: 'B', leds: 4, effect: 'wipe', params: { color: '#00ff00', reverse: true } },
            { name: 'C', leds: 2, effect: 'solid', params: { color: '#0000ff' } },
          ],
        },
      ],
      's0',
      0,
    );
    const frame = buildFrameContext(show, tempoMapOf(show.tempo), 1000);
    expect(performerLeds(frame, 0)).toEqual([
      [255, 0, 0],
      [255, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 255, 0],
      [0, 255, 0],
      [0, 0, 255],
      [0, 0, 255],
    ]);
  });
  it('preserves segment order and whole-strip records, cue offsets and priority', () => {
    const show = staffShow();
    const result = compileShow(show);
    expect(result.eventCount).toBe(38);
    expect(result.diagnostics.map((d) => d.code)).toEqual([]);
    const wire = result.wire;
    const bytes = showBinary(wire);
    const view = new DataView(bytes.buffer);
    expect(view.getUint16(4, true)).toBe(5);
    expect(bytes.length).toBe(result.byteSize);
    expect(view.getUint32(HEADER_BYTES + 48, true)).toBe(0);
    const i = wire.events.length - 3;
    expect(wire.events.slice(i).map((e) => [e.startMs, e.effect, e.range])).toEqual([
      [0, 'sparkle', { offset: 0, count: 55 }],
      [0, 'wipe', { offset: 55, count: 54 }],
      [0, 'breathe', { offset: 109, count: 55 }],
    ]);
    expect(view.getUint16(HEADER_BYTES + (i + 1) * EVENT_BYTES + 48, true)).toBe(55);
    expect(view.getUint16(HEADER_BYTES + (i + 1) * EVENT_BYTES + 50, true)).toBe(54);
    expect(new TextDecoder().decode(bytes.slice(-32, -28))).toBe('CUE1');
    expect(lightingDifferences(wire, bytes)).toEqual([]);
    const whole = compileShow({ ...show, clips: show.clips.filter((c) => !c.segments) });
    expect(lightingDifferences(whole.wire, bytes)).not.toEqual([]);
    const legacy = bytes.slice();
    legacy[4] = 4;
    expect(() => lightingDifferences(wire, legacy)).toThrow(/v5/);
    expect(showBinary(whole.wire)[4]).toBe(5);
    expect(() => showBinary({ ...wire, events: wire.events.slice(0, -1) })).toThrow(/Incomplete/);
    wire.events[i + 1]!.range!.offset++;
    expect(() => showBinary(wire)).toThrow(/Invalid segment/);
  });
  it('checks hardware after reassignment and counts every part in repeated placements', () => {
    const show = starter('Demo', 2, 1, 120, 1024);
    const steps = templateSteps(164, 3);
    expect(planSequence(show, steps, 's0', 0, 56).eventCount).toBe(504);
    expect(planSequence(show, steps, 's0', 0, 57).error).toContain('512');
    show.profiles.push({ ...show.profiles[0]!, id: 'short', ledCount: 10 });
    show.performers[0]!.profileId = 'short';
    expect(planSequence(show, steps, 's0', 0, 1).error).toContain('164 LEDs');
    show.clips = sequenceClips(steps, 's0', 0);
    expect(compileShow(show).diagnostics[0]).toMatchObject({ severity: 'error', code: 'segment-size' });
  });
  it('rejects corrupt layouts and keeps template and placed effects independent', () => {
    const show = staffShow();
    const project = parseShow(serializeShow(show));
    const step = project.sequences![0]!.steps[0]!;
    const copies = sequenceClips([step], 's0', 0, 2);
    copies[0]!.segments![0]!.params.color = '#000000';
    expect(copies[1]!.segments![0]!.params.color).toBe('#ffdf58');
    expect(step.segments![0]!.params.color).toBe('#ffdf58');
    step.segments![0]!.leds++;
    expect(() => parseShow(serializeShow(project))).toThrow(/layouts/);
    show.clips[0]!.segments![0]!.leds = 0;
    expect(() => parseShow(serializeShow(show))).toThrow(/clips/);
  });
});
