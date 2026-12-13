import { it, expect } from 'vitest';
import { sections, sectionAt } from './sections';
import { openingShow } from '../core/studio';

it('finds the active rehearsal cue including exact boundaries and the last frame', () => {
  const parts = sections(openingShow());
  expect(parts.map((p) => p.start)).toEqual([0, 8000, 16000, 24000]);
  expect(parts.map((p) => p.end)).toEqual([8000, 16000, 24000, 32000]);
  expect([0, 7999, 8000, 23999, 32000].map((ms) => sectionAt(parts, ms))).toEqual([0, 0, 1, 2, 3]);
});
it('keeps a playable intro, merges simultaneous cues and accounts for tempo changes', () => {
  const s = openingShow();
  s.tempo.push({ startBeat: 16, bpm: 60, beatsPerMeasure: 4 });
  s.marks[0]!.beat = 16;
  s.marks[3]!.beat = s.lengthBeats;
  expect(sections(s)).toEqual([
    { start: 0, end: 8000, name: 'Start' },
    { start: 8000, end: 24000, name: 'A · Intro / B · Spectrum' },
    { start: 24000, end: 56000, name: 'C · Sweep' },
  ]);
  s.marks = [];
  expect(sections(s)).toEqual([{ start: 0, end: 56000, name: 'Start' }]);
});
