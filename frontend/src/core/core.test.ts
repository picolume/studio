import { describe, expect, it } from 'vitest';
import { TempoMap, formatPosition } from './tempo';
import { countsForSeconds, drillStateAt, positionAt, transitionTiming } from './drill';
import { compileShow, RECEIVER_MAX_EVENTS, scaleHex } from './compile';
import { importLegacyProject } from './legacy';
import { parseShow, serializeShow } from './schema';
import { sampleShow } from './sample';
import { formatIdRange, parseIdRange } from './ids';
import type { Show } from './model';

describe('TempoMap', () => {
  const tm = new TempoMap([
    { startBeat: 0, bpm: 120, beatsPerMeasure: 4 },
    { startBeat: 8, bpm: 60, beatsPerMeasure: 3 },
  ]);

  it('converts beats and milliseconds both ways across tempo changes', () => {
    expect(tm.beatToMs(8)).toBe(4000);
    expect(tm.beatToMs(9)).toBe(5000);
    expect(tm.msToBeat(4500)).toBeCloseTo(8.5);
    for (const b of [0, 3.25, 8, 10.5, 20]) expect(tm.msToBeat(tm.beatToMs(b))).toBeCloseTo(b);
  });

  it('numbers measures through meter changes', () => {
    expect(formatPosition(tm.position(0))).toBe('m1 · 1');
    expect(formatPosition(tm.position(7))).toBe('m2 · 4');
    expect(formatPosition(tm.position(8))).toBe('m3 · 1');
    expect(formatPosition(tm.position(11.5))).toBe('m4 · 1.5');
    expect(tm.beatOf(4, 2)).toBe(12);
  });

  it('lists measure starts and the final barline', () => {
    expect(tm.measureStarts(14)).toEqual([0, 4, 8, 11, 14]);
  });

  it('rejects maps that do not start at 0', () => {
    expect(() => new TempoMap([{ startBeat: 4, bpm: 100, beatsPerMeasure: 4 }])).toThrow();
  });
});

describe('drill', () => {
  const show = sampleShow();

  it('holds, then moves into the next set over its move counts', () => {
    expect(drillStateAt(show.drill, 34)).toMatchObject({ setIndex: 2, moving: false, holdCountsLeft: 14 });
    const s = drillStateAt(show.drill, 60); // set 3 at 32, set 4 at 64 with 16-count move
    expect(s).toMatchObject({ setIndex: 2, moving: true, count: 13, moveCounts: 16 });
  });

  it('interpolates positions linearly during a move', () => {
    const a = show.drill[2]!.positions.B1!;
    const c = show.drill[3]!.positions.B1!;
    const mid = positionAt(show, 'B1', 56);
    expect(mid.x).toBeCloseTo((a.x + c.x) / 2);
    expect(positionAt(show, 'B1', 40)).toEqual(a);
  });

  it('times a transition across tempo changes and bounds it by the two formations', () => {
    const tempo = new TempoMap([
      { startBeat: 0, bpm: 120, beatsPerMeasure: 4 },
      { startBeat: 8, bpm: 60, beatsPerMeasure: 4 },
    ]);
    const from = { ...show.drill[0]!, beat: 2 };
    const to = { ...show.drill[1]!, beat: 12, moveCounts: 6 };
    expect(transitionTiming(from, to, tempo)).toEqual({ counts: 6, start: 6, hold: 4, seconds: 5, maxSeconds: 7 });
    expect(countsForSeconds(from, to, tempo, 5)).toBe(6);
    expect(countsForSeconds(from, to, tempo, 1.25)).toBe(1.25);
    expect(countsForSeconds(from, to, tempo, 9)).toBe(10);
    to.moveCounts = 16;
    expect(transitionTiming(from, to, tempo)).toMatchObject({ counts: 10, hold: 0, start: 2 });
    to.moveCounts = countsForSeconds(from, to, tempo, 0);
    expect(drillStateAt([from, to], 11.99).moving).toBe(false);
    expect(drillStateAt([from, to], 12).setIndex).toBe(1);
  });
});

describe('compileShow', () => {
  const minimal = (): Show => ({
    ...sampleShow(),
    tracks: [
      { id: 'top', name: 'Top', groupId: 'brass', mute: false, solo: false, lock: false },
      { id: 'low', name: 'Low', groupId: 'all', mute: false, solo: false, lock: false },
    ],
    clips: [
      { id: 'low1', trackId: 'low', effect: 'solid', start: 0, length: 16, params: { color: '#0000ff' } },
      { id: 'top1', trackId: 'top', effect: 'flash', start: 4, length: 1, params: { color: '#ffffff' } },
      { id: 'top2', trackId: 'top', effect: 'solid', start: 8, length: 4, params: { color: '#ff0000' } },
    ],
  });

  it('orders events by track priority, later clips first, with no gap fills', () => {
    const r = compileShow(minimal());
    expect(r.wire.events.map((e) => [e.effect, e.startMs])).toEqual([
      ['solid', Math.round((8 * 60000) / 144)],
      ['flash', Math.round((4 * 60000) / 144)],
      ['solid', 0],
    ]);
    expect(r.wire.events[0]!.props).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(r.wire.events.every((e) => e.effect !== 'off')).toBe(true);
  });

  it('expands Beat Pulse into a colored hit and a blackout per count, full brightness on count 1', () => {
    const s = minimal();
    s.clips = [
      { id: 'p', trackId: 'top', effect: 'beatPulse', start: 0, length: 8, params: { color: '#ffffff' } },
    ];
    const ev = compileShow(s).wire.events;
    expect(ev).toHaveLength(16);
    expect(ev.every((e) => e.effect === 'solid')).toBe(true);
    expect(ev.filter((_, i) => i % 2 === 1).every((e) => e.color === '#000000')).toBe(true);
    expect(ev.filter((_, i) => i % 2 === 0).map((e) => e.color)).toEqual([
      '#ffffff',
      '#8c8c8c',
      '#8c8c8c',
      '#8c8c8c',
      '#ffffff',
      '#8c8c8c',
      '#8c8c8c',
      '#8c8c8c',
    ]);
  });

  it('splits Field Wipe into position bands with two events each', () => {
    const s = minimal();
    s.clips = [
      {
        id: 'w',
        trackId: 'low',
        effect: 'fieldWipe',
        start: 0,
        length: 8,
        params: { color: '#ffffff', color2: '#000000', direction: 'lr' },
      },
    ];
    const r = compileShow(s);
    expect(r.eventsPerClip.w).toBeGreaterThan(2);
    expect(r.eventsPerClip.w! % 2).toBe(0);
    const covered = r.wire.events.flatMap((e) => e.props);
    expect(new Set(covered).size).toBe(40);
  });

  it('writes cue times from rehearsal marks', () => {
    const r = compileShow(sampleShow());
    expect(r.wire.cues[0]).toBe(0);
    expect(r.wire.cues[1]).toBe(Math.round((64 * 60000) / 144));
    expect(r.wire.cues[3]).toBeNull();
  });

  it('reports the sample show problems and stays inside the receiver budget', () => {
    const r = compileShow(sampleShow());
    const codes = r.diagnostics.map((d) => d.code);
    expect(codes).toContain('no-profile');
    expect(codes).toContain('overlap');
    expect(codes).toContain('cue-unassigned');
    expect(r.eventCount).toBeLessThanOrEqual(RECEIVER_MAX_EVENTS);
    expect(r.byteSize).toBe(16 + 1792 + r.eventCount * 52 + 32);
  });

  it('flags shows over the receiver event limit', () => {
    const s = minimal();
    s.lengthBeats = 2000;
    s.clips = [
      { id: 'p', trackId: 'top', effect: 'beatPulse', start: 0, length: 600, params: { color: '#ffffff' } },
    ];
    expect(compileShow(s).diagnostics.find((d) => d.code === 'event-limit')?.severity).toBe('error');
  });

  it('scales colors', () => {
    expect(scaleHex('#ff8000', 0.5)).toBe('#804000');
  });
});

describe('legacy import', () => {
  it('preserves layout, Meteor tails, and separately timed audio', () => {
    const input = {
      ...legacy,
      settings: {
        ...legacy.settings,
        fieldLayout: { 1: { x: 10, y: 50 }, 2: { x: 60, y: 25 }, 3: { x: 110, y: 50 } },
      },
      tracks: [
        {
          ...legacy.tracks[0],
          clips: [
            { id: 'a', type: 'audio', startTime: 500, duration: 2000, bufferId: 'a' },
            { id: 'b', type: 'audio', startTime: 1250, duration: 2000, bufferId: 'ab', props: { volume: 0.4 } },
          ],
        },
        {
          ...legacy.tracks[1],
          clips: [{ id: 'm', type: 'meteor', startTime: 0, duration: 1000, props: { tailLen: 0.6 } }],
        },
      ],
    };
    const { show } = importLegacyProject(JSON.stringify(input), ['audio/ab.bin', 'audio/a.bin']);
    expect(show.audio?.offsetMs).toBe(-500);
    expect(show.audio?.segments).toEqual([
      { file: 'audio/a.bin', startMs: 0, durationMs: 2000, volume: 1 },
      { file: 'audio/ab.bin', startMs: 750, durationMs: 2000, volume: 0.4 },
    ]);
    expect(show.drill[0]!.positions.prop_2!.x).toBe(50);
    expect(show.drill[0]!.positions.prop_2!.y).toBeGreaterThan(show.drill[0]!.positions.prop_1!.y);
    expect(compileShow(show).wire.events[0]!.width).toBe(0.6);
    expect(parseShow(serializeShow(show))).toEqual(show);
  });
  const legacy = {
    name: 'Old Show',
    duration: 30000,
    settings: {
      profiles: [
        { id: 'p1', name: 'Std', assignedIds: '1-4', ledCount: 60, ledType: 0, colorOrder: 0, brightnessCap: 200 },
      ],
      patch: { '4': 'p1' },
    },
    propGroups: [
      { id: 'g_all', name: 'All', ids: '1-4' },
      { id: 'g_odd', name: 'Odd', ids: '1,3' },
    ],
    tracks: [
      {
        id: 't1',
        type: 'audio',
        label: 'Audio',
        groupId: null,
        clips: [
          {
            id: 'a',
            type: 'audio',
            startTime: 0,
            duration: 30000,
            bufferId: 'audio_x',
            props: { name: 'song.mp3' },
          },
        ],
      },
      {
        id: 't2',
        type: 'led',
        label: 'Main',
        groupId: 'g_all',
        clips: [
          {
            id: 'c1',
            type: 'alternate',
            startTime: 1000,
            duration: 2500,
            props: { colorA: '#ff0000', colorB: '#0000ff' },
          },
          { id: 'c2', type: 'mystery', startTime: 0, duration: 10, props: {} },
        ],
      },
    ],
    cues: [
      { id: 'A', timeMs: 2000, enabled: true },
      { id: 'B', timeMs: null, enabled: false },
    ],
  };

  it('does not turn the default profile into 224 performers', () => {
    const { show } = importLegacyProject(
      JSON.stringify({
        ...legacy,
        settings: { profiles: [{ id: 'p_default', ledCount: 164, assignedIds: '1-224' }] },
        propGroups: [{ id: 'g_all', ids: '1-18' }],
      }),
    );
    expect(show.performers).toHaveLength(18);
    expect(show.performers.every((p) => p.profileId === 'p_default')).toBe(true);
  });
  it('keeps clip times exact on a 120 BPM map', () => {
    const { show, notes } = importLegacyProject(JSON.stringify(legacy), ['audio/audio_x.mp3']);
    expect(show.lengthBeats).toBe(60);
    expect(show.clips).toHaveLength(1);
    const c = show.clips[0]!;
    expect([c.start, c.length]).toEqual([2, 5]);
    expect(c.params).toMatchObject({ color: '#ff0000', color2: '#0000ff' });
    expect(show.performers.map((p) => p.propId)).toEqual([1, 2, 3, 4]);
    expect(show.groups[1]!.performerIds).toEqual(['prop_1', 'prop_3']);
    expect(show.cues.A).toBe('mark_cue_A');
    expect(show.audio).toMatchObject({ file: 'audio/audio_x.mp3', name: 'song.mp3' });
    expect(notes.join(' ')).toMatch(/left out/);
    const r = compileShow(show);
    expect(r.wire.events[0]).toMatchObject({ startMs: 1000, durationMs: 2500, effect: 'alternate' });
    expect(r.wire.cues[0]).toBe(2000);
  });

  it('round-trips through the v2 schema', () => {
    const { show } = importLegacyProject(JSON.stringify(legacy));
    expect(parseShow(serializeShow(show))).toEqual(show);
  });
});

describe('schema', () => {
  it('round-trips the sample show', () => {
    const s = sampleShow();
    expect(parseShow(serializeShow(s))).toEqual(s);
  });

  it('rejects broken references with a readable message', () => {
    const s = sampleShow();
    s.clips[0]!.trackId = 'nope';
    expect(() => parseShow(JSON.stringify(s))).toThrow(/missing track/);
  });

  it('refuses newer formats', () => {
    expect(() => parseShow(JSON.stringify({ schemaVersion: 99 }))).toThrow(/newer Studio/);
  });
});

describe('id ranges', () => {
  it('parses and formats', () => {
    expect(parseIdRange('5-3, 9, x, 300')).toEqual([3, 4, 5, 9]);
    expect(formatIdRange([1, 2, 3, 5, 7, 8])).toBe('1–3, 5, 7–8');
  });
});
