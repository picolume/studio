import { it, expect, vi, afterEach } from 'vitest';
import { edit, beginGesture, loadDocument, useEditor, undo } from './store';
import { startRecovery, useRecovery } from './recovery';
import { openingShow } from '../core/studio';
import { savePlan } from '../core/plans';
import { parseShow } from '../core/schema';

afterEach(() => vi.useRealTimers());
it('captures committed edits, skips drag previews and cancels a stale timer on project switch', async () => {
  vi.useFakeTimers();
  const saveDraft = vi.fn(async (_id: string, _json: string) => {});
  const stop = startRecovery({ saveDraft });
  try {
    edit('name', (d) => {
      d.name = 'One';
    });
    edit('name', (d) => {
      d.name = 'Two';
    });
    expect(useRecovery.getState().phase).toBe('pending');
    const gesture = beginGesture();
    gesture.preview((d) => {
      d.name = 'Transient';
    });
    await vi.advanceTimersByTimeAsync(2600);
    expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(useRecovery.getState().phase).toBe('ready');
    expect(JSON.parse(saveDraft.mock.calls[0]![1]).name).toBe('Two');
    gesture.cancel();
    undo();
    loadDocument(openingShow(), null, 'next', true);
    expect(useRecovery.getState().phase).toBe('idle');
    await vi.advanceTimersByTimeAsync(3000);
    expect(saveDraft).toHaveBeenCalledTimes(1);
    edit('name', (d) => {
      d.name = 'Changed';
    });
    undo();
    expect(useEditor.getState().dirty).toBe(true);
    expect(useEditor.getState().filePath).toBeNull();
  } finally {
    stop();
  }
});
it('recovers an unfinished plan and returns to format 2 once no plans remain', async () => {
  vi.useFakeTimers();
  loadDocument(openingShow(), null, 'next');
  const saveDraft = vi.fn(async (_id: string, _json: string) => {});
  const stop = startRecovery({ saveDraft });
  try {
    edit('Save prop plan', (d) =>
      savePlan(d, {
        id: 'plan',
        name: 'Arch',
        drawing: { unit: 'in', pieces: [] },
        installation: { runs: [], pins: [] },
        selections: [],
        ledCount: null,
        ledType: null,
        colorOrder: null,
        brightnessCap: 255,
        parts: [],
      }),
    );
    await vi.advanceTimersByTimeAsync(2600);
    const json = saveDraft.mock.calls[0]![1];
    expect(JSON.parse(json).schemaVersion).toBe(3);
    loadDocument(parseShow(json), null, 'next', true);
    expect(useEditor.getState().show.plans[0]).toMatchObject({ name: 'Arch', ledCount: null });
    edit('Delete prop plan', (d) => {
      d.plans = [];
    });
    await vi.advanceTimersByTimeAsync(2600);
    expect(JSON.parse(saveDraft.mock.calls[1]![1])).toMatchObject({ schemaVersion: 2 });
  } finally {
    stop();
  }
});
