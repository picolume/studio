import { lazy, Suspense, useMemo, useState } from 'react';
import { CircleCheck, CircleAlert } from 'lucide-react';
import type { CueSlot } from '../core/model';
import { formatPosition, formatTime } from '../core/tempo';
import { inspectProject } from '../state/inspection';
import { useEditor } from '../state/store';
import { dialog, useSpace } from './session';

const FinaleDraft = lazy(() => import('./FinaleDraft'));

function count(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

export function RehearsalBriefing() {
  const session = useEditor((s) => s.sessionId);
  const revision = useEditor((s) => s.revision);
  const dirty = useEditor((s) => s.dirty);
  const pending = useEditor((s) => s.show !== s.committedShow);
  const selectedPerformerIds = useSpace((s) => s.selected);
  const [request, setRequest] = useState<{ cue?: CueSlot }>({});
  const { cue } = request;
  const [draft, setDraft] = useState<{ session: string; revision: number }>();
  // Keep the snapshot readable during playback. Each click takes a fresh sample.
  const report = useMemo(
    () => inspectProject({ ...request, selectedPerformerIds }, 'local'),
    [session, revision, dirty, pending, request, selectedPerformerIds],
  );
  const { readiness, focus } = report;
  if (draft && cue) {
    const close = () => setDraft(undefined);
    if (pending || session !== draft.session || revision !== draft.revision) {
      return (
        <>
          <p>The project changed. Return to the briefing to start a fresh draft.</p>
          <button onClick={close}>Back to briefing</button>
        </>
      );
    }
    return (
      <Suspense fallback={<p>Loading preview…</p>}>
        <FinaleDraft cue={cue} before={readiness} close={close} />
      </Suspense>
    );
  }
  const warnings = readiness.issues.some((issue) => issue.severity === 'warning');
  return (
    <section className="briefing">
      <div className="between">
        <h3>{report.name || 'Untitled show'}</h3>
        {dirty && <span className="warning">Unsaved changes</span>}
      </div>
      {report.previewPending && <p>Showing the last committed edit. Finish the drag to include it.</p>}
      <p>
        {formatTime(report.durationMs)} · {count(report.props, 'prop')}
        {report.trios > 0 && ` · ${count(report.trios, 'trio')}`} · {count(report.tracks, 'track')} ·{' '}
        {count(report.clips, 'clip')}
      </p>
      <div className="between">
        <h4>Remote cues</h4>
        <button className={cue == null ? 'active' : ''} aria-pressed={cue == null} onClick={() => setRequest({})}>
          At playhead
        </button>
      </div>
      <div className="briefingCues">
        {report.cues.map(({ slot, timeMs, label }) => (
          <button
            key={slot}
            className={cue === slot ? 'active' : 'soft'}
            disabled={timeMs == null}
            aria-pressed={cue === slot}
            onClick={() => setRequest({ cue: slot })}
          >
            <strong>{slot}</strong>
            <span>{timeMs == null ? 'Unassigned' : label || 'Untitled mark'}</span>
            <time>{timeMs != null && formatTime(timeMs)}</time>
          </button>
        ))}
      </div>
      <div className="briefingFocus" aria-live="polite">
        {focus ? (
          <>
            <b>
              {cue ? `Cue ${cue}` : 'Playhead snapshot'} · {formatTime(focus.timeMs)} ·{' '}
              {formatPosition(focus.position)}
            </b>
            <p>
              {focus.effects.map((effect) => `${effect.name} (${count(effect.props, 'prop')})`).join(' · ') ||
                'No prop assignments'}
            </p>
          </>
        ) : (
          'This cue has no assigned mark.'
        )}
      </div>
      {cue && focus ? (
        <button
          className="soft wide"
          disabled={pending || !report.groups}
          onClick={() => setDraft({ session, revision })}
        >
          Draft a finale from cue {cue}
        </button>
      ) : (
        <p>Choose a cue to inspect it or draft a finale without moving the playhead.</p>
      )}
      <hr />
      <div className="between">
        <strong className={`inline ${!readiness.canExport ? 'error' : warnings ? 'warning' : 'ready'}`}>
          {readiness.canExport && !warnings ? <CircleCheck /> : <CircleAlert />}
          {!readiness.canExport
            ? 'Export blocked'
            : warnings
              ? 'Export possible with warnings'
              : 'Ready to export'}
        </strong>
        <div className="inline">
          <button className="soft" onClick={() => dialog('review')}>
            Show review
          </button>
          <button className="soft" onClick={() => dialog('export')}>
            View export checks
          </button>
        </div>
      </div>
      <p>
        v{readiness.format} · {readiness.events}/{readiness.maxEvents} events · {readiness.keys}/
        {readiness.maxKeys.toLocaleString()} keys · {readiness.bytes.toLocaleString()} bytes
      </p>
      {readiness.issues.slice(0, 3).map(({ severity, message }, i) => (
        <p className={severity} key={i}>
          {message}
        </p>
      ))}
      {readiness.issues.length > 3 && <p>{readiness.issues.length - 3} more in export checks</p>}
      <p>This briefing checks the project only. Verify receivers and lights separately.</p>
    </section>
  );
}
