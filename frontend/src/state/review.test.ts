import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showBinary } from '../core/binary';
import { compileShow } from '../core/compile';
import { initialFinale } from '../core/finale';
import { parseShow } from '../core/schema';
import { afterglow, openingShow } from '../core/studio';
import { startRecovery } from './recovery';
import { createReview } from './review';
import { beginGesture, edit, loadDocument, redo, undo, useEditor } from './store';

const get = useEditor.getState;
const assistant = () => createReview({ kind: 'assistant' }, () => false);
const finale = (blocked = () => false) => createReview({ kind: 'finale', cue: 'D' }, blocked);
const reply = (...actions: unknown[]) => JSON.stringify({ message: 'Draft', actions });
const rename = (name: string) => reply({ op: 'marker', beat: 48, name });
const change = () =>
  edit('Rename', (d) => {
    d.name = 'Changed';
  });

describe('review and Apply in the editor', () => {
  beforeEach(() => loadDocument(openingShow(), null, 'sample'));
  afterEach(() => vi.useRealTimers());

  it('installs the exact finale once, recovers it and reverses the entire edit byte for byte', async () => {
    vi.useFakeTimers();
    const saveDraft = vi.fn(async (_id: string, _json: string) => {});
    const stop = startRecovery({ saveDraft });
    try {
      const base = get().show;
      const original = showBinary(compileShow(base).wire);
      const review = finale();
      const draft = review.finale(initialFinale(base));
      const expected = structuredClone(draft.show);
      expect(Object.isFrozen(draft.show.clips[5])).toBe(true);
      useEditor.setState({ playheadMs: 1800, selection: { trackId: base.tracks[0]!.id, clipIds: [] } });
      expect(review.apply(draft)).toBe(true);
      expect(review.apply(draft)).toBe(false);
      expect(get().show).toStrictEqual(expected);
      expect(get().show.audio).toBe(base.audio);
      expect(get().past).toHaveLength(1);
      expect(get().dirty).toBe(true);
      expect(compileShow(get().show)).toMatchObject({ eventCount: 23, byteSize: 3036 });
      await vi.advanceTimersByTimeAsync(2600);
      expect(saveDraft).toHaveBeenCalledTimes(1);
      expect(parseShow(saveDraft.mock.calls[0]![1])).toEqual(expected);
      expect(undo()).toBe('Apply finale');
      expect(get().show).toStrictEqual(base);
      expect(get().dirty).toBe(false);
      expect(compileShow(get().show).eventCount).toBe(21);
      expect(showBinary(compileShow(get().show).wire)).toEqual(original);
      expect(review.apply(draft)).toBe(false);
      expect(redo()).toBe('Apply finale');
      expect(get().show).toStrictEqual(expected);
      expect(compileShow(get().show).eventCount).toBe(23);
    } finally {
      stop();
    }
  });

  it('applies the assistant’s ten editable fields in one undo step with the reviewed IDs', () => {
    const base = get().show;
    const review = assistant();
    const request = review.beginRequest();
    const text = reply(
      { op: 'extend', length: 80 },
      { op: 'group', name: 'Pair', performers: ['P01', 'P02'] },
      { op: 'track', name: 'Duo', group: 'Pair' },
      {
        op: 'lighting',
        track: 'Duo',
        start: 48,
        steps: [{ effect: 'solid', color: '#ffffff', length: 4 }],
        saveAs: 'Flash pair',
      },
      { op: 'place', track: 'Duo', sequence: 'Flash pair', start: 60 },
      { op: 'relight', clip: 'rainbow', light: { effect: 'chase' } },
      { op: 'layout', profile: 'std', route: 'Arch', parts: [{ name: 'Strip', leds: 164 }] },
      { op: 'formation', beat: 72, shape: 'Rings' },
      { op: 'move', beat: 72, counts: 4 },
      { op: 'position', beat: 72, performer: 'P01', x: 1, y: 2 },
      { op: 'marker', beat: 70, name: 'Encore', cue: 'D' },
      { op: 'tempo', beat: 64, bpm: 100 },
    );
    const draft = review.receive(request, text)!.proposal!;
    expect(review.receive(request, text)).toBeUndefined();
    const expected = structuredClone(draft.show);
    expect(review.apply(draft)).toBe(true);
    expect(get().show).toStrictEqual(expected);
    expect(
      get()
        .past[0]!.patches.map((p) => p.path[0])
        .sort(),
    ).toEqual([
      'clips',
      'cues',
      'drill',
      'groups',
      'lengthBeats',
      'marks',
      'profiles',
      'sequences',
      'tempo',
      'tracks',
    ]);
    undo();
    expect(get().show).toStrictEqual(base);
    redo();
    expect(get().show).toStrictEqual(expected);
  });

  it('invalidates discarded, superseded and foreign previews and ignores canceled replies', () => {
    const before = get();
    const review = assistant();
    const first = review.receive(review.beginRequest(), rename('One'))!.proposal!;
    const canceled = review.beginRequest();
    expect(() => review.apply(first)).toThrow(/current draft/);
    review.cancelRequest();
    expect(review.receive(canceled, rename('Canceled'))).toBeUndefined();
    const stale = review.beginRequest();
    const current = review.beginRequest();
    expect(review.receive(stale, rename('Old'))).toBeUndefined();
    const replacement = review.receive(current, rename('Two'))!.proposal!;
    expect(() => review.apply(first)).toThrow(/current draft/);
    expect(() => review.apply(structuredClone(replacement))).toThrow(/current draft/);
    expect(() => finale().apply(replacement)).toThrow(/current draft/);
    review.discard();
    expect(() => review.apply(replacement)).toThrow(/current draft/);
    const manual = finale();
    const discarded = manual.finale(initialFinale(before.show));
    manual.discard();
    expect(() => manual.apply(discarded)).toThrow();
    expect(get()).toBe(before);
  });

  it('retains a previous draft after failed, advisory or canceled follow-ups', () => {
    const review = assistant();
    const draft = review.receive(review.beginRequest(), rename('Keep'))!.proposal!;
    expect(() => review.receive(review.beginRequest(), reply({ op: 'upload' }))).toThrow();
    expect(review.receive(review.beginRequest(), 'Advice')?.proposal).toBeUndefined();
    review.beginRequest();
    review.cancelRequest();
    expect(review.apply(draft)).toBe(true);
    expect(get().show.marks[3]!.label).toBe('Keep');
  });

  it('blocks Apply throughout a gesture or another modal edit and allows retry after cancellation', () => {
    let blocked = false;
    const review = finale(() => blocked);
    const draft = review.finale(initialFinale(get().show));
    const drag = beginGesture();
    expect(() => review.apply(draft)).toThrow(/other edit/);
    drag.preview((d) => {
      d.name = 'Temp';
    });
    expect(() => review.apply(draft)).toThrow(/other edit/);
    drag.cancel();
    blocked = true;
    expect(() => review.apply(draft)).toThrow(/other edit/);
    expect(get().past).toHaveLength(0);
    blocked = false;
    expect(review.apply(draft)).toBe(true);
  });

  it.each(['edit', 'undo', 'redo', 'reload'])('rejects a reviewed draft after %s', (action) => {
    if (action === 'undo' || action === 'redo') change();
    if (action === 'redo') undo();
    const review = finale();
    const draft = review.finale(initialFinale(get().show));
    if (action === 'edit') change();
    if (action === 'undo') undo();
    if (action === 'redo') redo();
    if (action === 'reload') loadDocument(get().show, null, 'sample');
    const before = get();
    expect(() => review.apply(draft)).toThrow(/project changed/);
    expect(get()).toBe(before);
  });

  it('rejects late responses before interpreting them against a different project', () => {
    const review = assistant();
    const ticket = review.beginRequest();
    loadDocument(afterglow(), null, 'sample');
    const next = get();
    expect(() => review.receive(ticket, rename('Wrong project'))).toThrow(/project changed/);
    expect(() => review.beginRequest()).toThrow(/project changed/);
    expect(get()).toBe(next);
  });

  it('keeps New Drill Set constrained to the original timing even if the setup changes', () => {
    const timing = { beat: 72, label: 'Arrival', moveCounts: 4 };
    const review = createReview({ kind: 'newSet', timing }, () => false);
    timing.beat = 8;
    expect(() => review.receive(review.beginRequest(), rename('Wrong action'))).toThrow();
    const draft = review.receive(
      review.beginRequest(),
      reply({ op: 'formation', beat: 72, shape: 'Rings' }),
    )!.proposal!;
    expect(review.apply(draft)).toBe(true);
    expect(get().show.drill.at(-1)).toMatchObject({ beat: 72, label: 'Arrival', moveCounts: 4 });
    expect(get().show.lengthBeats).toBe(72);
    expect(
      get()
        .past[0]!.patches.map((p) => p.path[0])
        .sort(),
    ).toEqual(['drill', 'lengthBeats']);
  });
});
