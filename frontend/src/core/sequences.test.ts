import { describe, expect, it } from 'vitest';
import { edit, loadDocument, redo, undo, useEditor } from '../state/store';
import { showBinary } from './binary';
import { compileShow } from './compile';
import { EFFECTS, paramsFor } from './effects';
import type { LightSequence } from './model';
import { readShowFile } from './openFile';
import { projectArchive } from './rehearsal';
import { parseShow, serializeShow } from './schema';
import { planSequence, saveSequence, totalBeats } from './sequences';
import { starter } from './studio';

const pattern: LightSequence = {
  id: 'test',
  name: 'Night sky',
  steps: [
    { effect: 'meteor', length: 1.5, params: paramsFor('meteor', { reverse: true }) },
    { effect: 'solid', length: 0.5, params: paramsFor('solid') },
  ],
};
const show = () => starter('Test', 6, 2, 120, 32);

describe('custom strip sequences', () => {
  it('round-trips all native controls in .lum without changing receiver bytes', async () => {
    const project = show();
    const before = showBinary(compileShow(project).wire);
    const steps = Object.values(EFFECTS)
      .filter((d) => d.kind === 'native')
      .map((d) => ({
        effect: d.id,
        length: d.defaultLength,
        params: paramsFor(d.id),
      }));
    saveSequence(project, { ...pattern, steps });
    const archive = projectArchive(serializeShow(project), {});
    const { show: reopened } = await readShowFile(new File([new Uint8Array(archive)], 'Sequence.lum'));
    expect(reopened).toEqual(project);
    expect(showBinary(compileShow(reopened).wire)).toEqual(before);
  });

  it('rejects invalid templates before opening the editor', () => {
    for (const steps of [
      [],
      [{ effect: 'prism', length: 1, params: {} }],
      [{ effect: 'chase', length: 1, params: {} }],
      [{ effect: 'solid', length: 1, params: { color: 'bad' } }],
      [{ effect: 'fire', length: 0, params: {} }],
    ]) {
      expect(() => parseShow(JSON.stringify({ ...show(), sequences: [{ ...pattern, steps }] }))).toThrow(
        /sequences/,
      );
    }
    expect(() => parseShow(JSON.stringify({ ...show(), sequences: [pattern, pattern] }))).toThrow(/duplicate IDs/);
  });

  it('repeats independent clips across tempo changes and exports native v5 events', () => {
    const project = show();
    project.tempo.push({ startBeat: 4, bpm: 60, beatsPerMeasure: 4 });
    expect(totalBeats(pattern.steps)).toBe(2);
    const plan = planSequence(project, pattern.steps, 's0', 2, 2);
    expect(plan.eventCount).toBe(4);
    expect(new Set(plan.ids).size).toBe(4);
    project.clips = plan.clips!;
    const { wire, diagnostics } = compileShow(project);
    expect(diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    expect(wire.events.map((e) => [e.effect, e.startMs, e.durationMs])).toEqual([
      ['solid', 3500, 500],
      ['meteor', 2000, 1500],
      ['solid', 1750, 250],
      ['meteor', 1000, 750],
    ]);
    expect(wire.events[1]).toMatchObject({ props: [1, 2, 3], reverse: true });
    expect(new DataView(showBinary(wire).buffer).getUint16(4, true)).toBe(5);
    project.clips[0]!.params.reverse = false;
    expect(project.clips[2]!.params.reverse).toBe(true);
    expect(pattern.steps[0]!.params.reverse).toBe(true);
  });

  it('keeps other tracks and both trimmed tails, with one undo for save and placement', () => {
    const project = show();
    project.clips = ['s0', 's1'].map((trackId) => ({
      ...pattern.steps[1]!,
      trackId,
      id: trackId,
      start: 0,
      length: 8,
    }));
    loadDocument(project, null, 'next');
    const plan = planSequence(project, pattern.steps, 's0', 2, 1);
    expect(plan.overlaps).toBe(1);
    expect(plan.clips!.slice(0, 3)).toMatchObject([
      { start: 0, length: 2 },
      { start: 4, length: 4 },
      project.clips[1]!,
    ]);
    edit('Place sequence', (d) => {
      saveSequence(d, pattern);
      d.clips = plan.clips!;
    });
    undo();
    expect(useEditor.getState().show).toEqual(project);
    redo();
    expect(useEditor.getState().show.sequences).toEqual([pattern]);
    edit('Rename', (d) => saveSequence(d, { ...pattern, name: 'Variant' }));
    expect(useEditor.getState().show.sequences).toHaveLength(1);
    expect(useEditor.getState().show.clips).toEqual(plan.clips);
  });

  it('blocks missing, locked or unassigned targets, truncation and excessive events', () => {
    const project = show();
    project.tracks[1]!.lock = true;
    for (const id of ['absent', 's1'])
      expect(planSequence(project, pattern.steps, id, 0, 1).error).toMatch(/track/);
    expect(planSequence(project, pattern.steps, 's0', 31, 1).error).toMatch(/end/);
    project.lengthBeats = 1024;
    expect(planSequence(project, pattern.steps, 's0', 0, 256).eventCount).toBe(512);
    project.clips = [{ ...pattern.steps[0]!, trackId: 's1', id: 'other', start: 1 }];
    expect(planSequence(project, pattern.steps, 's0', 0, 256).error).toMatch(/512/);
    expect(planSequence(project, pattern.steps, 's0', 0, 257).error).toMatch(/limit/);
    project.groups[0]!.performerIds = [];
    expect(planSequence(project, pattern.steps, 's0', 0, 1).error).toMatch(/props/);
  });
});
