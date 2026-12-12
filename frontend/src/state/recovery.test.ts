import { it, expect, vi, afterEach } from 'vitest';
import { edit, beginGesture, loadDocument, useEditor, undo } from './store';
import { startRecovery, useRecovery } from './recovery';
import { openingShow } from '../core/studio';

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
