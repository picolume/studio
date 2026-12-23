import { useState } from 'react';
import { Check } from 'lucide-react';
import type { Proposal } from '../core/proposals';
import { saveProject, setPlaying } from '../state/commands';
import { toast, useEditor } from '../state/store';
import { mode, select, space } from './session';

/** What somebody loses by opening a drafted show. */
export function ClosesShow({ name }: { name: string }) {
  const unsaved = useEditor((s) => s.dirty);
  return (
    <p className="warning">
      This closes “{name || 'Untitled'}”. Undo cannot bring it back.
      {unsaved && ' It has changes that are not saved.'}
    </p>
  );
}

/** Save comes first while there is something to save. */
export function OpenShow({
  name,
  proposal,
  open,
  fail,
  done,
  disabled,
}: {
  /** The show it closes. */
  name: string;
  proposal: Proposal;
  open: () => Promise<void>;
  fail: (why: string) => void;
  done: () => void;
  disabled?: boolean;
}) {
  const unsaved = useEditor((s) => s.dirty);
  const [busy, work] = useState(false);
  async function start() {
    fail('');
    work(true);
    setPlaying(false);
    try {
      await open();
    } catch (e) {
      work(false);
      return fail((e as Error).message);
    }
    mode('Sequence');
    done();
    select([], proposal.show.tracks[0]?.id);
    space({ tab: 'Effects' });
    toast('Opened the new show · Save it to give it a file');
  }
  async function save() {
    work(true);
    await saveProject();
    work(false);
  }
  return (
    <>
      {unsaved && (
        <button className="primary" disabled={busy || disabled} onClick={() => void save()}>
          Save “{name || 'Untitled'}”
        </button>
      )}
      <button className={unsaved ? '' : 'primary'} disabled={busy || disabled} onClick={() => void start()}>
        <Check />
        {unsaved ? 'Open without saving' : 'Open new show'}
      </button>
    </>
  );
}
