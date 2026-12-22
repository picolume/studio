import { useEffect, useMemo, useRef } from 'react';
import { produce } from 'immer';
import { create } from 'zustand';
import type { AffectedClips, AssignmentReview as Review, BuildChange } from '../core/assignment';
import { reviewAssignment } from '../core/assignment';
import type { HardwareProfile, Id, Show } from '../core/model';
import { compareLabels } from '../core/roster';
import { tempoMapOf } from '../core/tempo';
import { edit, useEditor } from '../state/store';
import './assignment.css';

type Recipe = (show: Show) => void;
interface Request {
  label: string;
  recipe: Recipe;
  /** Runs after the change lands. */
  done?: () => void;
  /** Runs when somebody keeps the current hardware. */
  cancel?: () => void;
  /** Keeps the work without touching any assignment. */
  instead?: { label: string; run: () => void };
}
const useRequest = create<{ request?: Request }>(() => ({}));

/** Applies a hardware change at once when it leaves nothing behind. Otherwise asks first. */
export function changeHardware(request: Request) {
  const show = useEditor.getState().committedShow;
  // A rejected recipe throws here, before anything is shown or changed.
  if (reviewAssignment(show, produce(show, request.recipe)).needed) useRequest.setState({ request });
  else {
    edit(request.label, request.recipe);
    request.done?.();
  }
}

export function AssignmentReview() {
  const request = useRequest((s) => s.request);
  const show = useEditor((s) => s.committedShow);
  const session = useEditor((s) => s.sessionId);
  const opened = useRef(session);
  // The request belongs to the show it was made for.
  useEffect(() => {
    if (opened.current !== session) useRequest.setState({ request: undefined });
    opened.current = session;
  }, [session]);
  return request ? <ReviewDialog request={request} show={show} /> : null;
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const buildName = (h: HardwareProfile | null) => (h ? `${h.name} · ${h.ledCount} LEDs` : 'No hardware');
function buildTitle({ from, to }: BuildChange) {
  if (!from || from.id !== to?.id) return `${buildName(from)} → ${buildName(to)}`;
  return from.ledCount === to.ledCount
    ? `${buildName(to)} · edited for everyone who uses it`
    : `${to.name} · ${from.ledCount} → ${to.ledCount} LEDs for everyone who uses it`;
}

function ReviewDialog({ request, show }: { request: Request; show: Show }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  // Recomputed if the show changes underneath, so the list always matches what would be applied.
  const { after, review } = useMemo(() => {
    const after = produce(show, request.recipe);
    return { after, review: reviewAssignment(show, after) };
  }, [show, request]);
  const tm = tempoMapOf(after.tempo);
  const labels = new Map(after.performers.map((p) => [p.id, p.label]));
  const close = () => useRequest.setState({ request: undefined });
  function keep() {
    close();
    request.cancel?.();
  }
  const people = (ids: Id[]) => {
    const names = ids.map((id) => labels.get(id) ?? id).sort(compareLabels);
    return names.slice(0, 8).join(', ') + (names.length > 8 ? ` and ${names.length - 8} more` : '');
  };
  const when = (c: AffectedClips) => {
    const first = tm.position(c.start).measure,
      last = tm.position(Math.max(c.start, c.end - 1e-6)).measure;
    return first === last ? `Measure ${first}` : `Measures ${first}–${last}`;
  };
  const row = (c: AffectedClips) => (
    <li key={c.trackId + c.kind + c.clipIds[0]}>
      <b>
        {after.tracks.find((t) => t.id === c.trackId)?.name} · {when(c)}
      </b>
      <span>
        {plural(c.clipIds.length, 'clip')}
        {c.parts.length ? ` · ${c.parts.join(' / ')}` : ' · whole strip'}
        {c.kind === 'size' && ` · made for ${c.leds} LEDs`}
      </span>
      <span>
        {c.performerIds.length} of {plural(c.targets, 'prop')} on this track: {people(c.performerIds)}
      </span>
    </li>
  );
  const of = (kind: AffectedClips['kind']) => review.clips.filter((c) => c.kind === kind);
  const [size, parts, direction] = [of('size'), of('parts'), of('direction')];
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Review hardware change"
      className="assignmentReview"
      onCancel={(e) => {
        e.preventDefault();
        keep();
      }}
    >
      <div className="title">
        <h2>Review hardware change</h2>
      </div>
      <div className="dialogBody">
        <ul aria-label="Builds">
          {review.builds.map((b, i) => (
            <li key={i}>
              <b>{buildTitle(b)}</b>
              <span>
                {plural(b.performerIds.length, 'performer')}: {people(b.performerIds)}
              </span>
              <BuildNote build={b} review={review} />
            </li>
          ))}
        </ul>
        {!!review.unchanged && (
          <p>
            {review.unchanged === 1
              ? '1 other performer keeps the same hardware.'
              : `${review.unchanged} other performers keep the same hardware.`}
          </p>
        )}
        {!!size.length && (
          <section aria-label="Unresolved clips">
            <h4 className="warning">These clips no longer fit</h4>
            <p>Export stays blocked until each one is split for the new count or moved off these props.</p>
            <ul>{size.map(row)}</ul>
          </section>
        )}
        {!!parts.length && (
          <section aria-label="Clips with older parts">
            <h4>These clips keep their old part boundaries</h4>
            <p>They still play, but their parts do not line up with the named parts of the new build.</p>
            <ul>{parts.map(row)}</ul>
          </section>
        )}
        {!!direction.length && (
          <section aria-label="Clips that change direction">
            <h4>These clips start from the opposite end</h4>
            <p>Use Reverse on the effects that should still travel the same way.</p>
            <ul>{direction.map(row)}</ul>
          </section>
        )}
        {!!review.saved.length && (
          <section aria-label="Saved sequences">
            <h4>Saved sequences for the old count</h4>
            <p>They stay in the library but cannot be placed on these props.</p>
            <ul>
              {review.saved.map((s) => (
                <li key={s.id}>
                  <b>{s.name}</b>
                  <span>{s.leds} LEDs</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p>No clip or saved sequence is changed for you.</p>
      </div>
      <div className="between seqFooter">
        <button autoFocus onClick={keep}>
          Cancel
        </button>
        {request.instead && (
          <button
            className="soft"
            onClick={() => {
              close();
              request.instead!.run();
            }}
          >
            {request.instead.label}
          </button>
        )}
        <button
          className="primary"
          onClick={() => {
            close();
            edit(request.label, request.recipe);
            request.done?.();
          }}
        >
          Change hardware
        </button>
      </div>
    </dialog>
  );
}

function BuildNote({ build, review }: { build: BuildChange; review: Review }) {
  if (build.direction === 'reversed') return <span className="warning">LED 1 is at the opposite end.</span>;
  // Only worth raising next to something that plays along the strip.
  if (build.direction === 'unknown' && build.to && review.clips.length)
    return <span>Direction not compared. Run a light test before relying on it.</span>;
  return null;
}
