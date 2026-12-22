import { useEffect, useMemo, useRef, useState } from 'react';
import { exactTime, offsetOf } from '../core/music';
import { formatPosition, tempoMapOf } from '../core/tempo';
import { applyTiming, planTiming, useTiming, type TimingRequest } from '../state/timing';
import { useEditor } from '../state/store';
import './music.css';

const plural = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');
export function TimingReview() {
  const request = useTiming((s) => s.request);
  const session = useEditor((s) => s.sessionId);
  const opened = useRef(session);
  // The request belongs to the show it was made for.
  useEffect(() => {
    if (opened.current !== session) useTiming.setState({ request: undefined });
    opened.current = session;
  }, [session]);
  return request ? <Review request={request} /> : null;
}

const same = (a: number, b: number) => Math.abs(a - b) < 1;
function Times({ from, to }: { from: number; to: number }) {
  return same(from, to) ? <span>{exactTime(to)}</span> : <span>{exactTime(from) + ' → ' + exactTime(to)}</span>;
}
function Review({ request }: { request: TimingRequest }) {
  const show = useEditor((s) => s.committedShow);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [hold, keep] = useState(true);
  // Recomputed if the show changes underneath, so the list always matches what would be applied.
  const { after, review } = useMemo(() => planTiming(show, request, hold), [show, request, hold]);
  const held = useMemo(() => planTiming(show, request).review.held, [show, request]);
  const tm = tempoMapOf(after.tempo);
  const close = () => useTiming.setState({ request: undefined });
  const shifted = review.shifted;
  const moves = [
    shifted.clips && plural(shifted.clips, 'clip'),
    shifted.sets && plural(shifted.sets, 'drill set'),
  ].filter(Boolean);
  const start = [offsetOf(show), offsetOf(after)] as const;
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Review timing change"
      className="timingReview"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="title">
        <h2>Review timing change</h2>
      </div>
      <div className="dialogBody">
        {review.conflicts.length > 0 && (
          <section aria-label="Conflicts">
            <h4 className="warning">These no longer line up</h4>
            <ul>
              {review.conflicts.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
            <p>Apply this and adjust them by ear, or cancel and change the tempo from a later measure.</p>
          </section>
        )}
        <section aria-label="Music map">
          <h4>Music map</h4>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Keeps</th>
                <th>Show time</th>
                <th>Count</th>
              </tr>
            </thead>
            <tbody>
              {review.moments.map(({ moment: m, from, to, beat }) => (
                <tr key={m.id}>
                  <th scope="row">{m.label}</th>
                  <td>{m.keeps === 'time' ? 'Recording time ' + exactTime(m.at) : 'Its count'}</td>
                  <td>
                    <Times from={from} to={to} />
                  </td>
                  <td>
                    {to < 0
                      ? 'Before the show'
                      : formatPosition(tm.position(beat[1])) +
                        (m.keeps === 'time' && Math.abs(beat[0] - beat[1]) > 1e-6
                          ? ', was ' + formatPosition(tempoMapOf(show.tempo).position(beat[0]))
                          : '')}
                  </td>
                </tr>
              ))}
              {review.phrases.map(({ phrase: p, from, to }) => (
                <tr key={p.id}>
                  <th scope="row">{p.label}</th>
                  <td>Its counts</td>
                  <td>
                    <Times from={from[0]} to={to[0]} />
                    {' to '}
                    <Times from={from[1]} to={to[1]} />
                  </td>
                  <td>{plural(+(p.end - p.start).toFixed(2), 'count')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section aria-label="Everything else">
          <h4>The rest of the show</h4>
          <ul>
            {!same(...start) && (
              <li>
                Beat one moves from {exactTime(start[0])} to {exactTime(start[1])} in the recording.
              </li>
            )}
            <li>
              {moves.length
                ? moves.join(' and ') +
                  ' follow their counts. ' +
                  (same(shifted.mostMs, 0)
                    ? ''
                    : 'The biggest change is ' +
                      +(Math.abs(shifted.mostMs) / 1000).toFixed(3) +
                      ' s ' +
                      (shifted.mostMs > 0 ? 'later' : 'earlier') +
                      ' in the music.')
                : 'No clip or drill set changes place in the music.'}
            </li>
            {review.cues.map((c) => (
              <li key={c.slot}>
                Cue {c.slot} · {c.label}: <Times from={c.from} to={c.to} />
              </li>
            ))}
            <li>
              The show ends at <Times from={review.end[0]} to={review.end[1]} />.
            </li>
          </ul>
          {held > 0 && (
            <label className="check">
              <input type="checkbox" checked={hold} onChange={(e) => keep(e.target.checked)} />
              Keep {plural(held, 'clip edge')} and any markers that are on a fixed hit with it
            </label>
          )}
        </section>
      </div>
      <div className="between seqFooter">
        <button autoFocus onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          onClick={() => {
            close();
            applyTiming(request, hold);
          }}
        >
          {request.label}
        </button>
      </div>
    </dialog>
  );
}
