import { expect, it } from 'vitest';
import { positionAt } from './drill';
import type { Clip, Moment, Phrase, Show, StripSegment } from './model';
import { productionShow } from './production.fixture';
import { addSilence, cutOut, type Piece } from './recordingCuts';
import { buildFrameContext, performerColor } from './render';
import { parseShow, serializeShow } from './schema';
import { changeTime, lockedTracks, type TimeEdit } from './showTime';
import { afterglow, openingShow } from './studio';
import { tempoMapOf } from './tempo';

const insert = (
  at: number,
  length: number,
  more: Partial<Extract<TimeEdit, { kind: 'insert' }>> = {},
): TimeEdit => ({
  kind: 'insert',
  at,
  length,
  across: 'hold',
  music: 'match',
  ...more,
});
const remove = (from: number, to: number, music: TimeEdit['music'] = 'match'): TimeEdit => ({
  kind: 'remove',
  from,
  to,
  music,
});
/** One second to a count, four counts to a measure, with nothing in it. */
function plain(lengthBeats = 64): Show {
  const show = structuredClone(openingShow());
  return {
    ...show,
    lengthBeats,
    tempo: [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }],
    clips: [],
    marks: [],
    cues: { A: null, B: null, C: null, D: null },
    drill: [],
    audio: null,
    music: undefined,
  };
}
const solid = { effect: 'solid', params: { color: '#ffffff' } };
const clip = (id: string, start: number, length: number, more: Partial<Clip> = {}): Clip => ({
  id,
  trackId: openingShow().tracks[0]!.id,
  start,
  length,
  ...structuredClone(solid),
  ...more,
});
const spans = (show: Show) => show.clips.map((c) => [c.start, c.length]);
const set = (label: string, beat: number, moveCounts: number, x: number) => ({
  id: label,
  label,
  beat,
  moveCounts,
  positions: Object.fromEntries(openingShow().performers.map((p) => [p.id, { x, y: 20 }])),
});
const saved = (show: Show) => expect(parseShow(serializeShow(show))).toEqual(JSON.parse(JSON.stringify(show)));

/** Beats where no clip plays across, so nothing has to stretch or start over. */
const quiet = (show: Show, b: number) =>
  !show.clips.some((c) => c.start < b - 1e-6 && c.start + c.length > b + 1e-6);
/** Every prop and every person at a moment. */
function picture(show: Show, ms: number) {
  const tm = tempoMapOf(show.tempo),
    ctx = buildFrameContext(show, tm, ms);
  return show.performers.map((p, i) => {
    const { x, y } = positionAt(show, p.id, tm.msToBeat(ms));
    const color = performerColor(ctx, i) ?? [0, 0, 0];
    return [...color, x, y].map((n) => Math.round(n * 100) / 100);
  });
}

it.each([
  ['the opening show', openingShow],
  ['the full band demo', afterglow],
])('plays %s exactly as before on both sides of new time', (_, make) => {
  const show = structuredClone(make());
  const tm = tempoMapOf(show.tempo);
  const points = tm.measureStarts(show.lengthBeats).filter((b) => quiet(show, b));
  expect(points.length).toBeGreaterThan(2);
  for (const at of [points[0]!, points[points.length >> 1]!, points.at(-2)!]) {
    const { show: after } = changeTime(show, insert(at, 6), 60_000);
    saved(after);
    const cut = tm.beatToMs(at),
      by = tempoMapOf(after.tempo).beatToMs(at + 6) - cut;
    const end = tm.beatToMs(show.lengthBeats);
    // A move that is under way at the point waits, so people are compared only outside it.
    const resting = (ms: number) =>
      show.drill.every((s) => s.beat - s.moveCounts >= at || s.beat <= at || tm.msToBeat(ms) >= s.beat);
    for (let i = 0; i < 60; i++) {
      const ms = ((i + 0.37) / 60) * end;
      const was = picture(show, ms),
        is = picture(after, ms < cut ? ms : ms + by);
      if (resting(ms)) expect(is, at + ' at ' + ms).toEqual(was);
      else expect(is.map((p) => p.slice(0, 3))).toEqual(was.map((p) => p.slice(0, 3)));
    }
    // Nothing is left over in the new time, and taking it out again gives the same show.
    const middle = picture(after, cut + by / 2);
    expect(middle.every(([r, g, b]) => !r && !g && !b)).toBe(true);
    const back = changeTime(after, remove(at, at + 6), 60_000 + by).show;
    expect({ ...back, audio: null, drill: null }).toEqual({ ...show, audio: null, drill: null });
    expect(back.drill.map((s) => [s.id, s.beat])).toEqual(show.drill.map((s) => [s.id, s.beat]));
  }
});

it('keeps every light after a cut in the long show on its own moment', () => {
  const show = structuredClone(productionShow());
  const tm = tempoMapOf(show.tempo);
  const edges = [...new Set(show.clips.map((c) => c.start))].filter((b) => quiet(show, b)).sort((a, b) => a - b);
  const from = edges[edges.length >> 2]!,
    to = edges[edges.length >> 1]!;
  const { show: after } = changeTime(show, remove(from, to), null);
  saved(after);
  const [a, b] = [tm.beatToMs(from), tm.beatToMs(to)];
  // A blend at the join starts from what is now before it, so the comparison begins after that.
  const settled = b + 8000;
  const follows = JSON.stringify(show.clips).includes('"follows":"show"');
  for (let i = 0; i < 80; i++) {
    const ms = ((i + 0.37) / 80) * tm.beatToMs(show.lengthBeats);
    if (ms < a) expect(picture(after, ms)).toEqual(picture(show, ms));
    else if (ms > settled && !follows) expect(picture(after, ms - (b - a))).toEqual(picture(show, ms));
  }
});

it('moves what begins at the point and leaves what ends there', () => {
  const show = plain();
  show.clips = [clip('a', 0, 16), clip('b', 16, 8), clip('c', 24, 8)];
  show.marks = [
    { id: 'm1', label: 'A', beat: 0 },
    { id: 'm2', label: 'B', beat: 16 },
  ];
  show.cues.B = 'm2';
  const moment = (id: string, kind: Moment['kind']): Moment => ({ id, label: id, kind, keeps: 'count', at: 16 });
  const phrase = (id: string, start: number, end: number): Phrase => ({ id, label: id, start, end });
  show.music = {
    moments: [moment('hit', 'hit'), moment('release', 'release')],
    phrases: [phrase('one', 0, 16), phrase('two', 16, 32), phrase('whole', 0, 32)],
    rejected: [],
  };
  const { show: s, does, care } = changeTime(show, insert(16, 8), null);
  saved(s);
  expect(spans(s)).toEqual([
    [0, 16],
    [24, 8],
    [32, 8],
  ]);
  expect(s.marks.map((m) => m.beat)).toEqual([0, 24]);
  expect(s.cues.B).toBe('m2');
  expect(s.music!.moments.map((m) => m.at)).toEqual([24, 16]);
  expect(s.music!.phrases.map((p) => [p.start, p.end])).toEqual([
    [0, 16],
    [24, 40],
    [0, 40],
  ]);
  expect(s.lengthBeats).toBe(72);
  expect(care).toEqual([]);
  expect(does).toEqual([
    '2 clips, 1 marker and 1 phrase from measure 5 on come 8 s later.',
    'The show ends at 1:12.000 instead of 1:04.000.',
  ]);
});

it('keeps lights on through new time, or stops them for it', () => {
  const show = plain();
  const part = (later: StripSegment['later']): StripSegment => ({ name: 'All', leds: 154, ...solid, later });
  const look = (value: number, unit: 'counts' | 'seconds') => ({ ...structuredClone(solid), at: { value, unit } });
  const layer = (id: string, at: number, length: number | null) => ({
    id,
    name: id,
    lights: [{ from: 1, to: 10 }],
    mode: 'replace' as const,
    amount: 100,
    at,
    for: length,
    unit: 'counts' as const,
    ...structuredClone(solid),
  });
  show.clips = [
    clip('x', 4, 16, {
      effect: 'segments',
      params: {},
      segments: [
        { name: 'Tip', leds: 10, ...structuredClone(solid) },
        part([look(4, 'counts'), look(6, 'counts'), look(10, 'seconds')]),
      ],
      layers: [layer('before', 0, 6), layer('through', 2, 8), layer('after', 6, 4), layer('always', 0, null)],
    }),
  ];
  const held = changeTime(show, insert(10, 8), null).show;
  saved(held);
  expect(spans(held)).toEqual([[4, 24]]);
  expect(held.clips[0]!.segments![1]!.later!.map((l) => l.at.value)).toEqual([4, 14, 18]);
  expect(held.clips[0]!.layers!.map((l) => [l.at, l.for])).toEqual([
    [0, 6],
    [2, 16],
    [14, 4],
    [0, null],
  ]);
  const dark = changeTime(show, insert(10, 8, { across: 'dark' }), null).show;
  saved(dark);
  expect(spans(dark)).toEqual([
    [4, 6],
    [18, 10],
  ]);
  // The second piece begins with the look that was due then.
  expect(dark.clips[1]!.segments![1]!.later!.map((l) => l.at.value)).toEqual([4]);

  const cut = changeTime(show, remove(7, 12), null).show;
  saved(cut);
  expect(spans(cut)).toEqual([[4, 11]]);
  // Looks at 8 and 10 began inside the cut. Only the last of them is still showing after it.
  expect(cut.clips[0]!.segments![1]!.later!.map((l) => l.at.value)).toEqual([3, 5]);
  expect(cut.clips[0]!.layers!.map((l) => [l.id, l.at, l.for])).toEqual([
    ['before', 0, 3],
    ['through', 2, 3],
    ['after', 3, 2],
    ['always', 0, null],
  ]);
});

it('trims, deletes and joins clips around a cut', () => {
  const show = plain();
  show.clips = [
    clip('left', 0, 12),
    clip('inside', 12, 4),
    clip('right', 14, 10),
    clip('all', 4, 40),
    clip('later', 30, 4),
  ];
  const { show: s, does } = changeTime(show, remove(8, 20), null);
  expect(s.clips.map((c) => [c.id, c.start, c.length])).toEqual([
    ['left', 0, 8],
    ['right', 8, 4],
    ['all', 4, 28],
    ['later', 18, 4],
  ]);
  expect(does).toContain('1 clip is deleted and 3 clips get shorter.');
});

it('names the markers and cues that a cut takes with it', () => {
  const show = plain();
  show.marks = [8, 16, 20].map((beat, i) => ({ id: 'm' + i, label: 'ABC'[i]!, beat }));
  show.cues = { A: 'm0', B: 'm1', C: 'm2', D: null };
  const { show: s, care } = changeTime(show, remove(8, 20), null);
  saved(s);
  expect(s.marks).toEqual([{ id: 'm2', label: 'C', beat: 8 }]);
  expect(s.cues).toEqual({ A: null, B: null, C: 'm2', D: null });
  expect(care).toEqual(['Markers A and B are deleted. Cues A and B on the remote will need a new marker.']);
});

it('keeps the tempo of the music that follows a cut', () => {
  const show = plain(96);
  show.tempo.push(
    { startBeat: 16, bpm: 120, beatsPerMeasure: 3 },
    { startBeat: 40, bpm: 90, beatsPerMeasure: 4 },
    { startBeat: 64, bpm: 60, beatsPerMeasure: 4 },
  );
  const tempo = (from: number, to: number) =>
    changeTime(show, remove(from, to), null).show.tempo.map((t) => [t.startBeat, t.bpm]);
  // Starts in the first tempo and ends in the second.
  expect(tempo(8, 22)).toEqual([
    [0, 60],
    [8, 120],
    [26, 90],
    [50, 60],
  ]);
  expect(tempo(0, 40)).toEqual([
    [0, 90],
    [24, 60],
  ]);
  // Both sides already match, so no change is needed at the join.
  expect(tempo(8, 64)).toEqual([[0, 60]]);
  // New time is counted like the music before it.
  expect(changeTime(show, insert(16, 8), null).show.tempo.map((t) => t.startBeat)).toEqual([0, 24, 48, 72]);
  expect(changeTime(show, insert(0, 8), null).show.tempo.map((t) => t.startBeat)).toEqual([0, 24, 48, 72]);
});

it('keeps later downbeats when the change is not a whole number of measures', () => {
  const meters = (edit: TimeEdit, tempo = [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }]) => {
    const show = { ...plain(), tempo };
    const s = changeTime(show, edit, null).show;
    saved(s);
    // Every downbeat after the join is one that was a downbeat before.
    const point = edit.kind === 'insert' ? edit.at : edit.to,
      by = s.lengthBeats - show.lengthBeats;
    const old = tempoMapOf(show.tempo)
      .measureStarts(64)
      .filter((b) => b >= point);
    const now = tempoMapOf(s.tempo)
      .measureStarts(s.lengthBeats)
      .filter((b) => b >= (old[0] ?? 0) + by);
    expect(now).toEqual(old.map((b) => b + by));
    const map = tempoMapOf(s.tempo);
    // Without the barline at the very end.
    const numbers = map
      .measureStarts(s.lengthBeats)
      .slice(0, -1)
      .map((b) => map.position(b).measure);
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    return s.tempo.map((t) => [t.startBeat, t.beatsPerMeasure]);
  };
  expect(meters(insert(16, 6))).toEqual([
    [0, 4],
    [20, 2],
    [22, 4],
  ]);
  expect(meters(insert(18, 6))).toEqual([
    [0, 4],
    [24, 2],
    [26, 4],
  ]);
  expect(meters(insert(18, 8))).toEqual([[0, 4]]);
  expect(meters(insert(0, 3))).toEqual([
    [0, 3],
    [3, 4],
  ]);
  expect(meters(remove(17, 24))).toEqual([
    [0, 4],
    [16, 1],
    [17, 4],
  ]);
  expect(meters(remove(0, 6))).toEqual([
    [0, 2],
    [2, 4],
  ]);
  // A cut that leaves one tempo part way through a measure and joins another part way through one.
  const two = [
    { startBeat: 0, bpm: 60, beatsPerMeasure: 4 },
    { startBeat: 24, bpm: 90, beatsPerMeasure: 3 },
  ];
  expect(meters(remove(18, 28), two)).toEqual([
    [0, 4],
    [16, 2],
    [18, 2],
    [20, 3],
  ]);
  expect(meters(insert(24, 5), two)).toEqual([
    [0, 4],
    [28, 1],
    [29, 3],
  ]);
});

it('keeps the counts of every move and says when there is no longer room', () => {
  const show = plain();
  show.drill = [set('1', 0, 0, 10), set('2', 16, 8, 30), set('3', 32, 16, 50), set('4', 48, 8, 70)];
  const timing = (edit: TimeEdit) =>
    changeTime(show, edit, null).show.drill.map((s) => [s.label, s.beat, s.moveCounts]);
  // People arrive with the old music and leave with the new.
  expect(timing(insert(16, 8))).toEqual([
    ['1', 0, 0],
    ['2', 16, 8],
    ['3', 40, 16],
    ['4', 56, 8],
  ]);
  const middle = changeTime(show, insert(12, 8), null);
  expect(middle.show.drill.map((s) => [s.beat, s.moveCounts])).toEqual([
    [0, 0],
    [24, 8],
    [40, 16],
    [56, 8],
  ]);
  expect(middle.care[0]).toMatch(/^The move into set 2 was under way at measure 4\. It keeps its counts/);

  const cut = changeTime(show, remove(16, 32), null);
  expect(cut.show.drill.map((s) => [s.label, s.beat])).toEqual([
    ['1', 0],
    ['2', 16],
    ['4', 32],
  ]);
  expect(cut.care).toEqual(['Drill set 3 is deleted. Everybody goes from set 2 straight to set 4.']);
  const tight = changeTime(show, remove(18, 30), null);
  expect(tight.show.drill.map((s) => [s.label, s.beat, s.moveCounts])[2]).toEqual(['3', 20, 4]);
  expect(tight.care).toEqual([
    'Set 3 gets 4 counts to move instead of 16. Check that people can cover the distance.',
  ]);
  // Without its opening, a show starts where people were standing by then.
  const opening = changeTime(show, remove(0, 20), null);
  expect(opening.show.drill.map((s) => [s.label, s.beat])).toEqual([
    ['2', 0],
    ['3', 12],
    ['4', 28],
  ]);
  expect(opening.care[0]).toBe('Drill set 1 is deleted. Everybody starts in set 2.');
});

it('cuts and pauses the recording together with the show', () => {
  const show = plain();
  show.audio = { file: 'audio/a.wav', name: 'a.wav', offsetMs: 2000 };
  const hit = (id: string, at: number): Moment => ({ id, label: id, kind: 'hit', keeps: 'time', at });
  show.music = {
    moments: [hit('early', 6000), hit('mid', 15000), hit('late', 30000)],
    phrases: [],
    rejected: [{ at: 40000 }],
  };
  const added = changeTime(show, insert(8, 4), 60000).show;
  saved(added);
  expect(added.audio).toEqual({
    ...show.audio,
    segments: [
      { file: 'audio/a.wav', startMs: 0, durationMs: 10000, volume: 1 },
      { file: 'audio/a.wav', startMs: 14000, durationMs: 50000, volume: 1, fromMs: 10000 },
    ],
  });
  expect(added.music!.moments.map((m) => m.at)).toEqual([6000, 19000, 34000]);
  expect(added.music!.rejected).toEqual([{ at: 44000 }]);

  const cut = changeTime(show, remove(8, 20), 60000).show;
  saved(cut);
  expect(cut.audio!.segments).toEqual([
    { file: 'audio/a.wav', startMs: 0, durationMs: 10000, volume: 1 },
    { file: 'audio/a.wav', startMs: 10000, durationMs: 38000, volume: 1, fromMs: 22000 },
  ]);
  expect(cut.audio!.offsetMs).toBe(2000);
  expect(cut.music!.moments.map((m) => [m.id, m.at])).toEqual([
    ['early', 6000],
    ['late', 18000],
  ]);

  // Before the music starts, only the start of the music moves.
  show.audio.offsetMs = -5000;
  expect(changeTime(show, insert(0, 4), 60000).show.audio).toEqual({ ...show.audio, offsetMs: -9000 });
  expect(changeTime(show, remove(0, 4), 60000).show.audio).toEqual({ ...show.audio, offsetMs: -1000 });
  const both = changeTime(show, remove(0, 8), 60000).show.audio!;
  expect(both.offsetMs).toBe(0);
  expect(both.segments).toEqual([{ file: 'audio/a.wav', startMs: 0, durationMs: 57000, volume: 1, fromMs: 3000 }]);

  show.audio.offsetMs = 0;
  const left = changeTime(show, insert(8, 4, { music: 'leave' }), 60000);
  expect(left.show.audio).toEqual(show.audio);
  expect(left.show.music!.moments).toEqual(show.music.moments);
  expect(left.care).toEqual([
    'The recording stays as it is, so from measure 3 on the show runs 4 s behind it.',
    '2 fixed hits after measure 3 stay with the recording and no longer line up with the lights.',
  ]);
  // After the music is over there is nothing to pause.
  expect(changeTime(show, insert(62, 4), 20000).show.audio).toEqual(show.audio);
  expect(() => changeTime(show, insert(8, 4), null)).toThrow(/finish loading/);
  expect(() => changeTime(show, remove(0, 30), 20000)).toThrow(/all of the music/);
  expect(() => changeTime(show, insert(8, 4), 1_199_000)).toThrow(/20 minutes/);
});

it('plays the same piece of the file after any cut or pause', () => {
  const whole: Piece[] = [
    { file: 'a', startMs: 0, durationMs: 40000, volume: 1 },
    { file: 'b', startMs: 45000, durationMs: 20000, volume: 0.5, fromMs: 3000 },
  ];
  const at = (pieces: Piece[], ms: number) => {
    const p = pieces.find((p) => ms >= p.startMs && ms < p.startMs + p.durationMs);
    return p ? p.file + ':' + Math.round((p.fromMs ?? 0) + ms - p.startMs) : 'silence';
  };
  const points = Array.from({ length: 131 }, (_, i) => i * 500 + 7);
  for (const from of [0, 12345, 39000, 42000, 50000])
    for (const length of [250, 5000, 21000]) {
      const cut = cutOut(whole, from, from + length),
        added = addSilence(whole, from, length);
      for (const ms of points) {
        expect(at(cut, ms), 'cut ' + from + ' ' + length).toBe(at(whole, ms < from ? ms : ms + length));
        if (ms < from) expect(at(added, ms)).toBe(at(whole, ms));
        else expect(at(added, ms + length)).toBe(at(whole, ms));
      }
      // Taking the silence out again leaves no seam.
      expect(cutOut(added, from, from + length)).toEqual(whole);
    }
});

it('refuses what cannot be done and keeps locked tracks out', () => {
  const show = plain();
  show.clips = [clip('a', 0, 8)];
  expect(() => changeTime(show, remove(8, 8), null)).toThrow(/end after the start/);
  expect(() => changeTime(show, remove(0, 64), null)).toThrow(/nothing of the show/);
  expect(() => changeTime(show, insert(80, 8), null)).toThrow(/inside the show/);
  expect(() => changeTime(show, insert(8, 99999), null)).toThrow(/at most/);
  show.tracks[0]!.lock = true;
  expect(lockedTracks(show, insert(4, 4))).toHaveLength(1);
  // Nothing on it would move.
  expect(lockedTracks(show, insert(8, 4))).toEqual([]);
});
