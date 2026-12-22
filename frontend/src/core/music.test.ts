import { produce } from 'immer';
import { expect, it } from 'vitest';
import { computePeaks } from './audio';
import { compileShow } from './compile';
import { findLandmarks, nearestSound, openLandmarks } from './landmarks';
import type { Clip, Moment, Recording, Show } from './model';
import {
  addMoment,
  addPhrase,
  clockOf,
  exactTime,
  holdHits,
  keepMoment,
  momentBeat,
  momentShowMs,
  needsCheck,
  recordingChange,
  reviewTiming,
  tempoToReach,
  useRecording,
} from './music';
import { planProposal } from './proposals';
import { parseShow, serializeShow } from './schema';
import { designerShow } from './studio';
import { tempoMapOf } from './tempo';

const mix: Recording = { id: 'mix', name: 'Mix v3.wav', durationMs: 490773 };
const hit: Moment = { id: 'hit', label: 'Big hit', kind: 'hit', keeps: 'time', at: 310000 };
/** At 120 BPM the recording's 5:10 hit is beat 620. A 64-count build ends on it. */
function season(): Show {
  const show = structuredClone(designerShow());
  show.tempo = [
    { startBeat: 0, bpm: 120, beatsPerMeasure: 4 },
    { startBeat: 400, bpm: 120, beatsPerMeasure: 4 },
  ];
  show.lengthBeats = 1000;
  show.audio = { file: 'audio/mix.wav', name: mix.name, offsetMs: 0 };
  show.sequences = [];
  const trackId = show.tracks[0]!.id;
  const clip = (id: string, start: number, length: number): Clip => ({
    id,
    trackId,
    start,
    length,
    effect: 'solid',
    params: { color: '#00ff28' },
  });
  show.clips = [clip('early', 100, 20), clip('build', 556, 64), clip('land', 620, 10), clip('later', 700, 8)];
  show.marks = [
    { id: 'm-hit', label: 'Hit', beat: 620 },
    { id: 'm-later', label: 'Later', beat: 700 },
  ];
  show.cues = { A: null, B: null, C: 'm-hit', D: 'm-later' };
  show.drill = [];
  addMoment(show, mix, structuredClone(hit));
  addPhrase(show, mix, { id: 'phrase', label: 'Build', role: 'Build', start: 556, end: 620 });
  return show;
}
function change(show: Show, recipe: (d: Show) => void) {
  let problems: string[] = [];
  const after = produce(show, (d) => {
    const before = clockOf(d);
    recipe(d);
    problems = holdHits(d, before);
  });
  return { after, review: reviewTiming(show, after, problems) };
}
const slower = (d: Show) => void (d.tempo[1]!.bpm = 110);

it('keeps the 5:10 hit in place while a counted phrase follows its beats', () => {
  const show = season();
  const { after, review } = change(show, slower);
  const tm = tempoMapOf(after.tempo);
  const m = after.music!.moments[0]!;
  expect(m).toEqual(show.music!.moments[0]);
  expect(momentShowMs(after, m)).toBe(310000);
  expect(momentBeat(after, m)).toBeCloseTo(601.6667, 3);

  // The phrase keeps beats 556–620, so its end is now ten seconds later.
  expect(after.music!.phrases).toEqual(show.music!.phrases);
  expect(tm.beatToMs(620)).toBeCloseTo(320000);
  expect(review.needed).toBe(true);
  expect(review.conflicts).toEqual([
    'Big hit stays at 5:10.000 in the recording. Build ended on it and now ends 10 s after it.',
  ]);

  // The lights and the remote cue on the hit stay on it. Everything else follows its count.
  const at = (id: string) => after.clips.find((c) => c.id === id)!;
  expect(tm.beatToMs(at('land').start)).toBeCloseTo(310000, 6);
  expect(at('build').start).toBe(556);
  expect(tm.beatToMs(at('build').start + at('build').length)).toBeCloseTo(310000, 6);
  expect(at('land').start + at('land').length).toBe(630);
  expect([at('early'), at('later')]).toEqual([show.clips[0], show.clips[3]]);
  expect(after.marks.map((x) => +tm.beatToMs(x.beat).toFixed(3))).toEqual([310000, 363636.364]);
  expect(review.held).toBe(2);
  expect(review.shifted.clips).toBe(3);
  expect(review.cues.map((c) => [c.slot, exactTime(c.from), exactTime(c.to)])).toEqual([
    ['C', '5:10.000', '5:10.000'],
    ['D', '5:50.000', '6:03.636'],
  ]);
  const events = compileShow(after).wire.events;
  expect(events.some((e) => e.startMs === 310000)).toBe(true);
});

it('keeps recording time when the first beat moves', () => {
  const { after, review } = change(season(), (d) => void (d.audio!.offsetMs = 500));
  expect(momentShowMs(after, after.music!.moments[0]!)).toBe(309500);
  const tm = tempoMapOf(after.tempo);
  // Half a second earlier in the show is the same place in the music.
  expect(tm.beatToMs(after.clips[2]!.start) + 500).toBeCloseTo(310000, 6);
  expect(review.shifted.mostMs).toBeCloseTo(500);
  expect(review.conflicts[0]).toContain('Build ended on it and now ends 0.5 s after it.');
});

it('explains lights that cannot stay on a hit', () => {
  const locked = season();
  locked.tracks[0]!.lock = true;
  const held = change(locked, slower);
  expect(held.after.clips).toEqual(locked.clips);
  expect(held.review.conflicts.filter((c) => c.includes('the track is locked'))).toHaveLength(2);

  // A clip that starts at beat 610 is after the hit once the hit is beat 601.7.
  const short = season();
  Object.assign(short.clips[1]!, { start: 610, length: 10 });
  const { after, review } = change(short, slower);
  expect(after.clips[1]).toEqual(short.clips[1]);
  expect(review.conflicts).toContainEqual(expect.stringContaining('would have no length if it stayed on Big hit'));
  expect(review.conflicts).toContainEqual(expect.stringMatching(/^Two clips now overlap on .+ near 5:14\.545\.$/));

  const outside = change(season(), (d) => void (d.lengthBeats = 610));
  expect(outside.review.conflicts[0]).toContain('The show now ends before it.');
  expect(outside.review.conflicts.at(-1)).toContain('The music now runs');
});

it('asks for no review when nothing in the map moves', () => {
  expect(change(season(), (d) => void (d.tempo[1]!.beatsPerMeasure = 3)).review.needed).toBe(false);
  const plain = season();
  delete plain.music;
  expect(change(plain, slower).review.needed).toBe(false);
});

it('switches what a moment keeps without moving it', () => {
  const show = produce(season(), (d) => keepMoment(d, 'hit', 'count'));
  expect(show.music!.moments[0]!.at).toBe(620);
  const after = change(show, slower).after;
  expect(momentShowMs(after, after.music!.moments[0]!)).toBeCloseTo(320000);
  const back = produce(after, (d) => keepMoment(d, 'hit', 'time'));
  expect(back.music!.moments[0]!.at).toBeCloseTo(320000);
});

it('finds the tempo that lands a count where somebody heard it', () => {
  const show = season();
  expect(tempoToReach(show, 620, 320000)).toEqual({ index: 1, bpm: expect.closeTo(110, 9) });
  // Earlier sections keep their tempo.
  expect(tempoToReach(show, 400, 210000)).toEqual({ index: 0, bpm: expect.closeTo(114.2857, 3) });
  expect(() => tempoToReach(show, 0, 1000)).toThrow('after beat one');
  expect(() => tempoToReach(show, 620, 200100)).toThrow('20 to 400 BPM');
});

it('keeps the map when the recording is replaced and asks for another listen', () => {
  const copy: Recording = { id: 'copy', name: 'Mix v3.m4a', durationMs: 490773 };
  const show = season();
  expect(recordingChange(show.music, mix)).toBeNull();
  expect(recordingChange(show.music, copy)).toEqual({ from: mix, longerMs: 0 });
  const same = produce(show, (d) => useRecording(d, copy, true));
  expect(needsCheck(same.music!, same.music!.moments[0]!)).toBe(false);
  const other = produce(show, (d) => useRecording(d, copy, false));
  expect(needsCheck(other.music!, other.music!.moments[0]!)).toBe(true);
  expect(other.music!.moments[0]!.at).toBe(310000);
  expect(recordingChange(other.music, copy)).toBeNull();
});

it('keeps hits through an assistant tempo change', () => {
  const show = season();
  show.tempo.pop();
  const plan = planProposal(show, [{ op: 'tempo', beat: 400, bpm: 110 }]);
  expect(momentShowMs(plan.show, plan.show.music!.moments[0]!)).toBe(310000);
  expect(tempoMapOf(plan.show.tempo).beatToMs(plan.show.clips[2]!.start)).toBeCloseTo(310000);
  expect(plan.changes.join()).toContain('Keep fixed hits');
});

it('saves the map in format 3 and leaves other shows in format 2', () => {
  const show = season();
  const text = serializeShow(show);
  expect(JSON.parse(text).schemaVersion).toBe(3);
  expect(parseShow(text)).toEqual(show);
  delete show.music;
  expect(JSON.parse(serializeShow(show)).schemaVersion).toBe(2);
  const broken = season();
  broken.music!.phrases[0]!.end = 500;
  expect(() => parseShow(serializeShow(broken))).toThrow('a phrase ends before it starts');
});

/** 1.2 s of silence, quiet, a loud section from 8 s, a rest at 14 s, and sound again until 24 s. */
function sketch() {
  const rate = 8000;
  const samples = new Float32Array(rate * 26);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const level = t < 1.2 ? 0 : t < 8 ? 0.12 : t < 14 ? 0.8 : t < 16 ? 0 : t < 24 ? 0.4 : 0;
    samples[i] = level * Math.sin(2 * Math.PI * 220 * t);
  }
  return computePeaks([samples], rate);
}

it('suggests clear changes in level across the whole recording', () => {
  const found = findLandmarks(sketch());
  expect(found.map((l) => l.why)).toEqual(['begins', 'louder', 'silence', 'returns', 'ends']);
  [1200, 8000, 14000, 16000, 24000].forEach((ms, i) =>
    expect(Math.abs(found[i]!.ms - ms)).toBeLessThanOrEqual(15),
  );
  expect(findLandmarks(computePeaks([new Float32Array(80000)], 8000))).toEqual([]);
  expect(Math.abs(nearestSound(sketch(), 8140)! - 8000)).toBeLessThanOrEqual(10);
  expect(nearestSound(sketch(), 11000)).toBeNull();
});

it('prefers the start beside a tap over a louder beat after it', () => {
  const rate = 8000;
  const samples = Float32Array.from({ length: rate * 4 }, (_, i) => {
    const t = i / rate;
    return (t < 2 ? 0.05 : t >= 2.18 && t < 2.24 ? 0.95 : 0.5) * Math.sin(2 * Math.PI * 440 * t);
  });
  const peaks = computePeaks([samples], rate);
  expect(Math.abs(nearestSound(peaks, 2000)! - 2000)).toBeLessThanOrEqual(10);
  expect(Math.abs(nearestSound(peaks, 2150)! - 2180)).toBeLessThanOrEqual(10);
});

it('keeps a rejected suggestion rejected through tempo edits, recalculation and a saved copy', () => {
  const peaks = sketch();
  let show = season();
  show.music!.moments = [];
  const open = (s: Show, more = false) => openLandmarks(s, findLandmarks(peaks, more), 'mix').map((l) => l.why);
  expect(open(show)).toContain('louder');
  show = produce(show, (d) => void d.music!.rejected.push({ at: 8010, recording: 'mix' }));
  const rest = ['begins', 'silence', 'returns', 'ends'];
  expect(open(show)).toEqual(rest);
  show = change(show, slower).after;
  show = change(show, (d) => void (d.audio!.offsetMs = 1200)).after;
  expect(open(show)).toEqual(rest);
  expect(open(show, true)).toEqual(rest);
  expect(open(parseShow(serializeShow(show)))).toEqual(rest);
  // An accepted one is not offered again either.
  const accepted = produce(show, (d) =>
    addMoment(d, mix, { id: 'rest', label: 'Rest', kind: 'release', keeps: 'time', at: 14000 }),
  );
  expect(open(accepted)).toEqual(['begins', 'returns', 'ends']);
  // It was only turned down for this performance.
  expect(openLandmarks(show, findLandmarks(peaks), 'other')).toHaveLength(5);
});
