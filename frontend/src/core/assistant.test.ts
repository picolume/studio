import { describe, expect, it } from 'vitest';
import { interpretReply } from './assistant';
import { describeShow } from './aiContext';
import { designerShow, openingShow } from './studio';
import { parseShow, serializeShow } from './schema';
import { edit, loadDocument, useEditor, undo } from '../state/store';
import { compileShow } from './compile';

const plan = (...actions: unknown[]) => JSON.stringify({ message: 'Draft', actions });
const lights = {
  op: 'lighting',
  track: 'All props',
  start: 8,
  steps: [{ effect: 'chase', length: 4, color: '#112233', animation: 'Swell' }],
  saveAs: 'Pulse',
};
describe('desktop assistant', () => {
  it('previews a combined show change, preserving lighting outside the span and supporting undo', () => {
    const show = openingShow();
    const old = serializeShow(show);
    const { proposal } = interpretReply(
      show,
      plan(
        lights,
        { op: 'move', beat: 16, seconds: 4 },
        { op: 'marker', name: 'Feature', beat: 12, cue: 'D' },
        { op: 'formation', beat: 40, shape: 'Rings', counts: 8 },
        { op: 'position', beat: 40, performer: 'P01', x: 15, y: 17 },
      ),
    );
    const next = proposal!.show;
    expect(serializeShow(show)).toBe(old);
    expect(
      next.clips
        .filter((c) => c.start < 16)
        .map((c) => [c.start, c.length])
        .sort((a, b) => a[0]! - b[0]!),
    ).toEqual([
      [0, 8],
      [8, 4],
      [12, 4],
    ]);
    expect(next.sequences![0]?.steps[0]?.keys).toHaveLength(3);
    expect(next.drill[1]?.moveCounts).toBe(8);
    expect(next.drill.find((s) => s.beat === 40)?.positions[show.performers[0]!.id]).toEqual({ x: 15, y: 17 });
    expect(next.cues.D).toBe(next.marks.find((m) => m.beat === 12)?.id);
    expect(parseShow(serializeShow(next))).toEqual(next);
    loadDocument(show, null, 'sample');
    edit('AI show edits', () => next);
    undo();
    expect(useEditor.getState().show).toEqual(show);
  });
  it('supports groups, layouts, repeated part effects, cues and tempo edits', () => {
    const show = openingShow();
    const parts = [
      { name: 'Left', leds: 82 },
      { name: 'Right', leds: 82 },
    ];
    const next = interpretReply(
      show,
      plan(
        { op: 'group', name: 'Pair', performers: ['P01', 'P02'] },
        { op: 'track', group: 'Pair', name: 'Duo' },
        { op: 'layout', profile: show.profiles[0]!.id, route: 'Arch', parts },
        {
          op: 'lighting',
          start: 0,
          track: 'Duo',
          steps: [{ length: 4, parts: parts.map((p) => ({ ...p, effect: 'rainbow' })) }],
          saveAs: 'Sides',
        },
        { op: 'place', track: 'Duo', start: 4, repeats: 2, sequence: 'Sides' },
        { op: 'extend', length: 80 },
        { op: 'tempo', beat: 64, bpm: 90 },
      ),
    ).proposal!.show;
    expect(next.clips.filter((c) => c.segments)).toHaveLength(3);
    expect(next.tracks[0]?.name).toBe('Duo');
    expect(compileShow(next).diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });
  it('changes just one part of a placed clip and retains all action details for revisions', () => {
    const show = designerShow();
    const clip = show.clips.find((c) => c.segments)!;
    const keys = [0, 50, 100].map((at) => ({
      at,
      brightness: at,
      color: '#224466',
      speed: 1,
      width: 0.25,
      curve: 'Linear',
    }));
    const action = { op: 'relight', clip: clip.id, part: 'Center', light: { effect: 'chase', keys } };
    const draft = interpretReply(show, plan(action)).proposal!;
    expect(draft.actions).toEqual([action]);
    const changed = draft.show.clips.find((c) => c.id === clip.id)!;
    expect(changed.segments![1]!.keys).toEqual(keys);
    expect(changed.segments![0]).toEqual(clip.segments![0]);
    expect(changed.start).toBe(clip.start);
    expect(changed.length).toBe(clip.length);
    expect(draft.show.sequences).toEqual(show.sequences);
    expect(() =>
      interpretReply(show, plan({ ...action, light: { effect: 'solid', keys: keys.slice(1) } })),
    ).toThrow();
    show.tracks[0]!.lock = true;
    expect(() => interpretReply(show, plan(action))).toThrow(/unlocked/);
  });
  it('rejects bad operations, locked tracks, excessive moves and invalid effects without partial changes', () => {
    const show = openingShow();
    const before = serializeShow(show);
    for (const invalid of [
      { op: 'upload' },
      { op: 'move', beat: 16, counts: 20 },
      { ...lights, start: 63 },
      { ...lights, steps: [{ length: 8, effect: 'fake' }] },
      { ...lights, steps: [{ length: 8, effect: 'solid', color: 'red' }] },
    ]) {
      expect(() => interpretReply(show, plan({ op: 'marker', name: 'New', beat: 1 }, invalid))).toThrow();
      expect(serializeShow(show)).toBe(before);
    }
    show.tracks[0]!.lock = true;
    expect(() => interpretReply(show, plan(lights))).toThrow(/unlocked/);
  });
  it('omits files, soundtrack names and unselected positions from a focused request', () => {
    const show = openingShow();
    const snapshot = describeShow(show, 'Selection', 0, null, [show.clips[0]!.id], [], null);
    expect(snapshot.clips).toHaveLength(1);
    expect(snapshot.performers).toEqual([]);
    expect(JSON.stringify(snapshot)).not.toContain(show.audio!.file);
    expect(interpretReply(show, 'Advice only').proposal).toBeUndefined();
  });
});
