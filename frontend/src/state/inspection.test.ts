import { beforeEach, describe, expect, it } from 'vitest';
import { afterglow, openingShow, starter } from '../core/studio';
import { beginGesture, edit, loadDocument, markSaved, redo, undo, useEditor } from './store';
import { inspectProject } from './inspection';

const get = useEditor.getState;
describe('local project inspection', () => {
  beforeEach(() => loadDocument(openingShow(), null, 'sample'));

  it('briefs Field Lights and inspects the finale without touching the live editor', () => {
    const before = get();
    const snapshot = structuredClone(before);
    const report = inspectProject();
    expect(report).toMatchObject({
      revision: 0,
      dirty: false,
      durationMs: 32000,
      props: 18,
      trios: 6,
      readiness: { canExport: true, events: 21, bytes: 2932, keys: 0, issues: [] },
    });
    expect(report.cues.map((c) => c.timeMs)).toEqual([0, 8000, 16000, 24000]);
    const finale = inspectProject({ expected: report, cue: 'D' });
    expect(finale.focus).toMatchObject({ timeMs: 24000, effects: [{ name: 'Energy', props: 18 }] });
    expect(get()).toBe(before);
    expect(get()).toEqual(snapshot);
  });

  it('samples the exact cue beat when export rounds down, and respects preview mute', () => {
    const show = openingShow();
    show.tempo[0]!.bpm = 139;
    loadDocument(show, null, 'sample');
    const report = inspectProject({ cue: 'D' });
    expect(report.cues[3]!.timeMs).toBe(20719);
    expect(report.focus).toMatchObject({ timeMs: 20719, effects: [{ name: 'Energy', props: 18 }] });
    edit('Mute', (d) => {
      d.tracks[0]!.mute = true;
    });
    const muted = inspectProject({ cue: 'D' });
    expect(muted.focus?.effects).toEqual([{ name: 'No clip', props: 18 }]);
    expect(muted.readiness).toMatchObject({ canExport: true, events: 21, issues: [{ code: 'mute-exported' }] });
  });

  it('blocks empty exports and keeps the selector warning separate from blockers', () => {
    loadDocument(starter('Empty', 18, 1, 120, 64), null, 'next');
    const empty = inspectProject();
    expect(empty.readiness.canExport).toBe(false);
    expect(empty.readiness.issues).toContainEqual(expect.objectContaining({ code: 'no-events' }));
    expect(empty.cues[1]!.timeMs).toBeNull();
    expect(inspectProject({ expected: empty, cue: 'B' }).focus).toBeNull();
    loadDocument(afterglow(), null, 'sample');
    const full = inspectProject();
    expect(full.readiness.canExport).toBe(true);
    expect(full.readiness.issues).toContainEqual(
      expect.objectContaining({ code: 'firmware-id', severity: 'warning' }),
    );
  });

  it('reads unsaved changes, checks both revision and session, and follows undo and redo', () => {
    const original = inspectProject();
    edit('Move finale', (d) => {
      d.marks[3]!.beat = 52;
    });
    const changed = inspectProject();
    expect(changed.dirty).toBe(true);
    expect(changed.cues[3]!.timeMs).toBe(26000);
    expect(() => inspectProject({ expected: original })).toThrow(/stale/i);
    undo();
    expect(inspectProject()).toMatchObject({ revision: 2, dirty: false });
    expect(inspectProject().cues[3]!.timeMs).toBe(24000);
    redo();
    expect(inspectProject().revision).toBe(3);
    loadDocument(openingShow(), null, 'sample');
    expect(() => inspectProject({ expected: original })).toThrow(/stale/i);
  });

  it('captures selection and time without revising the document or sharing raw names by default', () => {
    const show = openingShow();
    show.name = 'Private show';
    show.performers[0]!.label = 'Private performer';
    show.performers[1]!.propId = 1;
    show.tracks[0]!.name = 'Private track';
    show.clips[0]!.id = 'Private ID';
    show.marks[0]!.label = 'Private mark';
    loadDocument(show, 'Private path', 'next');
    const first = inspectProject();
    useEditor.setState({
      playheadMs: 4000,
      playing: true,
      selection: { trackId: show.tracks[0]!.id, clipIds: ['Private ID'] },
    });
    const before = get();
    const request = { expected: first, selectedPerformerIds: [show.performers[0]!.id] };
    const report = inspectProject(request);
    expect(JSON.stringify(report)).not.toContain('Private');
    expect(report.selection.performerIds).toBeUndefined();
    expect(report.selection.performerCount).toBe(1);
    expect(report.props).toBe(17);
    expect(report.focus?.effects).toContainEqual({ name: 'Conflicting assignments', props: 1 });
    expect(report.readiness.canExport).toBe(false);
    expect(report.playheadMs).toBe(4000);
    expect(report.selection.clipCount).toBe(1);
    const local = inspectProject(request, 'local');
    expect(local.selection.performerIds).toEqual(request.selectedPerformerIds);
    expect(local.selection).toMatchObject({ trackId: show.tracks[0]!.id, clipIds: ['Private ID'] });
    expect(local.selection.clipIds).not.toBe(before.selection.clipIds);
    expect(get()).toBe(before);
    expect(get().playing).toBe(true);
  });

  it('isolates drag previews and advances the revision only for committed changes', () => {
    const move = (d: ReturnType<typeof openingShow>) => {
      d.marks[3]!.beat = 50;
    };
    const drag = beginGesture();
    drag.preview(move);
    expect(get().show.marks[3]!.beat).toBe(50);
    expect(inspectProject().previewPending).toBe(true);
    expect(inspectProject().cues[3]!.timeMs).toBe(24000);
    drag.cancel();
    expect(inspectProject().previewPending).toBe(false);
    edit('No change', () => {});
    markSaved();
    expect(inspectProject().revision).toBe(0);
    const next = beginGesture();
    next.preview(move);
    next.commit('Move', move);
    expect(inspectProject().revision).toBe(1);
    expect(inspectProject().cues[3]!.timeMs).toBe(25000);
    const stale = beginGesture();
    loadDocument(afterglow(), null, 'sample');
    stale.cancel();
    expect(inspectProject().props).toBe(120);
  });
});
