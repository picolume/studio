import { serializeShow } from '../core/schema';
import type { Backend } from '../platform/backend';
import { useEditor, toast } from './store';
import { create } from 'zustand';

type RecoveryStatus = { phase: 'idle' | 'pending' | 'saving' | 'ready' | 'failed'; updated?: number };
export const useRecovery = create<RecoveryStatus>(() => ({ phase: 'idle' }));

// Only committed edits are eligible. Keep the last committed state during long drags.
export function startRecovery(backend: Pick<Backend, 'saveDraft'>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let first: number | undefined;
  let pending = Promise.resolve();
  let warned = false;
  let active = true;
  let generation = 0;
  const stop = useEditor.subscribe((state, prev) => {
    if (state.sessionId !== prev.sessionId || !state.dirty) {
      if (state.sessionId === prev.sessionId && !prev.dirty) return;
      generation++;
      warned = false;
      useRecovery.setState({ phase: 'idle', updated: undefined });
      if (first !== undefined) clearTimeout(timer);
      first = undefined;
      return;
    }
    if (state.past === prev.past) return;
    const { sessionId, show } = state;
    const revision = ++generation;
    useRecovery.setState({ phase: 'pending' });
    clearTimeout(timer);
    first ??= Date.now();
    timer = setTimeout(
      () => {
        first = undefined;
        pending = pending
          .then(async () => {
            if (!active || revision !== generation || useEditor.getState().sessionId !== sessionId) return;
            useRecovery.setState({ phase: 'saving' });
            await backend.saveDraft(sessionId, serializeShow(show));
            if (!active || revision !== generation) return;
            useRecovery.setState({ phase: 'ready', updated: Date.now() });
            warned = false;
          })
          .catch(() => {
            if (!active || revision !== generation) return;
            useRecovery.setState({ phase: 'failed' });
            if (!warned) toast('Could not make a recovery copy. Save a .lum file to keep your work.', 'error');
            warned = true;
          });
      },
      Math.min(2500, Math.max(0, 20000 - (Date.now() - first))),
    );
  });
  return () => {
    active = false;
    stop();
    clearTimeout(timer);
  };
}
