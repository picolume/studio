import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { compiled, toast } from '../state/store';
import { applyDraft, declineDraft, stopPreview, useDrafts, type AppDraft } from '../state/appDrafts';
import { setPlaying } from '../state/commands';
import { dialog, seek } from './session';
import { ProposalPreview } from './ProposalPreview';
import { useReview } from './useReview';
import './connectApp.css';

/** Keeps showing the draft somebody is reading. A newer one waits until they ask for it. */
export function AppDraftReview() {
  const waiting = useDrafts((s) => s.waiting);
  const [shown, show] = useState(waiting);
  useEffect(() => stopPreview, []);
  if (!shown)
    return waiting ? (
      <button className="primary" onClick={() => show(waiting)}>
        Show the draft
      </button>
    ) : (
      <p>No draft is waiting.</p>
    );
  if (waiting === shown) return <Review key={shown.id} draft={shown} />;
  return (
    <div className="appDraft" role="alert">
      <p>
        {waiting
          ? `“${waiting.app}” replaced the draft you were reading. Nothing was applied.`
          : 'This draft no longer fits, because the show changed or the connection ended. Nothing was applied.'}
      </p>
      <div className="inline">
        {waiting && (
          <button className="primary" onClick={() => show(waiting)}>
            Show the new draft
          </button>
        )}
        <button onClick={() => dialog(null)}>Close</button>
      </div>
    </div>
  );
}

function Review({ draft }: { draft: AppDraft }) {
  const ref = useRef<HTMLDivElement>(null);
  const session = useReview({ kind: 'app' }, ref);
  const playing = useDrafts((s) => (s.playing?.draft === draft.id ? s.playing : null));
  const [error, fail] = useState('');
  const { base, proposal } = draft;
  const before = compiled(base);
  const after = proposal.readiness;

  function apply() {
    try {
      applyDraft(draft, session);
    } catch (e) {
      return fail((e as Error).message);
    }
    setPlaying(false);
    seek(proposal.start);
    dialog(null);
    toast('Applied the draft · Ctrl+Z to undo');
  }
  return (
    <div className="appDraft" ref={ref}>
      <p>
        <b>“{draft.app}” suggests a change.</b> Nothing has changed yet.
      </p>
      {draft.explanation && (
        <blockquote>
          {draft.explanation}
          <small>The app wrote this. Studio worked out the list below.</small>
        </blockquote>
      )}
      <ProposalPreview key={playing?.turn ?? 0} base={base} proposal={proposal} play={playing ?? undefined} />
      <section>
        <b>What would change</b>
        <ul>
          {proposal.changes.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
          <li>
            Receiver events {before.eventCount} → {after.events} of {after.maxEvents}
          </li>
        </ul>
      </section>
      {base.tracks.some((t) => t.solo) && proposal.show.tracks.length > base.tracks.length && (
        <p className="warning">Solo hides a new track in the preview. All tracks will export.</p>
      )}
      {proposal.warnings.map((w, i) => (
        <p className="warning" key={i}>
          {w}
        </p>
      ))}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="between">
        <button
          onClick={() => {
            declineDraft(draft);
            dialog(null);
          }}
        >
          Decline
        </button>
        <div className="inline">
          <button onClick={() => dialog(null)}>Decide later</button>
          <button className="primary" onClick={apply}>
            <Check />
            Apply changes
          </button>
        </div>
      </div>
    </div>
  );
}
