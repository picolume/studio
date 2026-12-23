import { useEffect, useRef, useState } from 'react';
import type { Host } from '../platform/backend';
import { useEditor } from '../state/store';
import { saveProject } from '../state/commands';

/** Asks about unsaved changes when somebody closes the window. It works even after the editor crashed. */
export function CloseGuard({ host }: { host?: Host }) {
  const [asking, ask] = useState<{ others: boolean } | null>(null);
  useEffect(
    () =>
      host?.onClosing(() => {
        void host.closeAsked();
        ask((now) => now ?? { others: !!document.querySelector('dialog[open]') });
      }),
    [host],
  );
  return host && asking ? <Question host={host} others={asking.others} done={() => ask(null)} /> : null;
}

function Question({ host, others, done }: { host: Host; others: boolean; done: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const name = useEditor((s) => s.show.name);
  const [state, set] = useState<'ready' | 'saving' | 'unsaved'>('ready');
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  async function save() {
    set('saving');
    await saveProject();
    if (useEditor.getState().dirty) set('unsaved');
    else await host.close();
  }
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Unsaved changes"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (state !== 'saving') done();
      }}
    >
      <div className="title">
        <h2>Unsaved changes</h2>
      </div>
      <div className="dialogBody">
        <p>Save the changes to “{name || 'Untitled'}” before closing?</p>
        {others && <p>Another window is open in Studio. What you changed there is not in the show yet.</p>}
        {state === 'unsaved' && (
          <p role="alert" className="warning">
            The show was not saved, so Studio is still open.
          </p>
        )}
        <div className="inline">
          <button autoFocus className="primary" disabled={state === 'saving'} onClick={() => void save()}>
            Save and close
          </button>
          <button disabled={state === 'saving'} onClick={() => void host.close()}>
            Close without saving
          </button>
          <button disabled={state === 'saving'} onClick={done}>
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}
