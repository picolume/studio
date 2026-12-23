import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { getBackend, notifyDirty } from '../platform/backend';
import { serializeShow } from '../core/schema';
import { keepProblem, problemReport } from '../state/problems';
import { saveProject } from '../state/commands';
import { useEditor } from '../state/store';
import { space } from './session';

const restarted = 'PicoLume.restarted';
/** True once after a restart that left a recovery copy behind. */
export function takeRestart() {
  const was = sessionStorage.getItem(restarted) !== null;
  sessionStorage.removeItem(restarted);
  return was;
}

/** Replaces a blank window when the interface cannot be drawn. The show itself is still in memory. */
export class CrashScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error, { componentStack }: ErrorInfo) {
    keepProblem('The window could not be drawn', error, componentStack ?? '');
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Problem
        again={() => {
          // Whatever was open is the likeliest cause.
          space({
            dialog: null,
            compare: null,
            partTiming: null,
            effect: null,
            editing: null,
            picked: null,
            newDrillSet: false,
          });
          this.setState({ failed: false });
        }}
      />
    );
  }
}

function Problem({ again }: { again: () => void }) {
  const dirty = useEditor((s) => s.dirty);
  const [copy, setCopy] = useState<'saving' | 'saved' | 'failed'>('saving');
  const [report, load] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // The usual recovery timer stopped together with the editor.
    const { sessionId, committedShow } = useEditor.getState();
    if (useEditor.getState().dirty)
      void (async () => getBackend().saveDraft(sessionId, serializeShow(committedShow)))().then(
        () => setCopy('saved'),
        (e) => {
          keepProblem('No recovery copy after a crash', e);
          setCopy('failed');
        },
      );
    void problemReport().then(load);
  }, []);
  async function restart() {
    setBusy(true);
    if (dirty) sessionStorage.setItem(restarted, '1');
    notifyDirty(false);
    await getBackend()
      .resetAudio()
      .catch(() => undefined);
    location.reload();
  }
  return (
    <main className="crash">
      <div role="alert">
        <h1>Studio ran into a problem</h1>
        <p>
          {!dirty
            ? 'You had no unsaved changes.'
            : copy === 'saving'
              ? 'Making a recovery copy of your changes…'
              : copy === 'saved'
                ? 'Your changes are in a recovery copy. After a restart, choose Restore to get them back.'
                : 'Studio could not make a recovery copy. Save the show before you restart.'}
        </p>
      </div>
      <div className="inline">
        <button className="primary" onClick={again}>
          Try again
        </button>
        <button disabled={busy || (dirty && copy === 'saving')} onClick={() => void restart()}>
          Restart Studio
        </button>
        {dirty && <button onClick={() => void saveProject(true)}>Save show as…</button>}
      </div>
      {report && (
        <details>
          <summary>What went wrong</summary>
          <textarea className="problemLog" readOnly aria-label="Problem log" value={report} />
          <button
            onClick={() =>
              void navigator.clipboard.writeText(report).then(
                () => setCopied(true),
                () => undefined,
              )
            }
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </details>
      )}
    </main>
  );
}
