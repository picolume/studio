import { serializeShow } from '../core/schema';
import type { Backend } from '../platform/backend';
import { useEditor, toast } from './store';

// Only committed edits are eligible. Keep the last committed state during long drags.
export function startRecovery(backend: Pick<Backend, 'saveDraft'>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let first: number | undefined;
  let pending = Promise.resolve();
  let warned = false;
  let active = true;
  const stop = useEditor.subscribe((state, prev) => {
    if (state.sessionId !== prev.sessionId || !state.dirty) {
      if (first !== undefined) clearTimeout(timer);
      first = undefined;
      return;
    }
    if (state.past === prev.past) return;
    const { sessionId, show } = state;
    clearTimeout(timer);
    first ??= Date.now();
    timer = setTimeout(
      () => {
        first = undefined;
        pending = pending
          .then(async () => {
            if (!active || useEditor.getState().sessionId !== sessionId) return;
            await backend.saveDraft(sessionId, serializeShow(show));
            warned = false;
          })
          .catch(() => {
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
