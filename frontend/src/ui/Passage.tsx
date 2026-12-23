import { useEffect, useState, type ReactNode } from 'react';
import { Pause, Play, Repeat } from 'lucide-react';
import type { Show } from '../core/model';
import { formatTime } from '../core/tempo';
import { startClock, useAudio } from '../state/audio';
import { setPlaying } from '../state/commands';
import { useEditor } from '../state/store';
import { Btn } from './kit';
import './proposal.css';

/** Whole milliseconds that hold the passage, as typed seconds. */
export const passageRange = (start: number, end: number) => ({
  from: String(Math.floor(start) / 1000),
  to: String(Math.ceil(end) / 1000),
});

/** One stretch of the show on one clock. Whatever draws it can change without touching the music. */
export function usePassage(
  audio: Show['audio'],
  initial: () => { from: string; to: string },
  limit: number,
  stale = false,
  /** Start at once, for a preview that somebody already allowed. */
  autoPlay = false,
  /** What plays is not the open show, so its music stays off. */
  silent = false,
) {
  const [{ from, to }, selectRange] = useState(initial);
  const start = Math.round(+from * 1000);
  const end = Math.round(+to * 1000);
  const valid = from !== '' && +from >= 0 && start < end && end <= limit;
  const [ms, setMs] = useState(start);
  const [loop, repeat] = useState(true);
  const [playing, play] = useState(autoPlay);
  const editorPlaying = useEditor((s) => s.playing);
  const { status, muted, volume, peaks } = useAudio();
  const offset = audio?.offsetMs ?? 0;
  const hasMusic = !silent && status === 'ready' && peaks && end + offset > 0 && start + offset < peaks.durationMs;
  let sound = 'Silent preview';
  if (status === 'loading' && !silent) sound = 'Loading music…';
  if (hasMusic) sound = muted || volume === 0 ? 'Silent preview · muted' : 'With music';

  function pauseAt(position: number) {
    play(false);
    setMs(position);
  }
  // Switching what is drawn only repaints the current sample. In particular,
  // a tempo edit in a draft must never seek the shared recording.
  useEffect(() => {
    if (!playing) return;
    if (stale || editorPlaying || !valid) {
      play(false);
      return;
    }
    const clock = startClock(ms, { startMs: start, endMs: end, loop }, silent);
    let frame = 0;
    function tick() {
      const pos = clock.now();
      setMs(pos);
      if (pos >= end) play(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      clock.stop();
    };
  }, [playing, start, end, loop, status, stale, editorPlaying, valid, silent]);
  function toggle() {
    if (!playing) {
      if (editorPlaying) setPlaying(false);
      if (ms >= end || ms < start) setMs(start);
    }
    play(!playing);
  }
  function setRange(range: { from: string; to: string }) {
    selectRange(range);
    pauseAt(Math.max(0, Math.min(limit, Math.round(+range.from * 1000))));
  }
  return {
    ms,
    start,
    end,
    from,
    to,
    limit,
    valid,
    playing,
    loop,
    sound,
    toggle,
    pauseAt,
    setRange,
    repeat: () => repeat(!loop),
  };
}
export type Passage = ReturnType<typeof usePassage>;

export function PassageControls({
  passage: p,
  detail = '',
  children,
}: {
  passage: Passage;
  /** After the time, such as the beat. */
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="inline proposalTransport">
        <Btn title={p.playing ? 'Pause preview' : 'Play preview'} disabled={!p.valid} onClick={p.toggle}>
          {p.playing ? <Pause /> : <Play />}
        </Btn>
        <button
          title="Loop preview"
          aria-label="Loop preview"
          aria-pressed={p.loop}
          className={p.loop ? 'active' : ''}
          onClick={p.repeat}
        >
          <Repeat /> Loop
        </button>
        <input
          aria-label="Preview time"
          aria-valuetext={formatTime(p.ms)}
          type="range"
          disabled={!p.valid}
          min={p.valid ? p.start : 0}
          max={p.valid ? p.end : p.limit}
          value={p.ms}
          step="1"
          onChange={(e) => p.pauseAt(+e.target.value)}
        />
        <small>
          {formatTime(p.ms)}
          {detail && ' · ' + detail}
        </small>
      </div>
      <div className="inline proposalRange">
        {(['From', 'To'] as const).map((label) => (
          <label key={label}>
            {label} (s)
            <input
              type="number"
              min={0}
              max={p.limit / 1000}
              step="any"
              aria-invalid={!p.valid}
              value={label === 'From' ? p.from : p.to}
              onChange={(e) =>
                p.setRange(
                  label === 'From' ? { from: e.target.value, to: p.to } : { from: p.from, to: e.target.value },
                )
              }
            />
          </label>
        ))}
        {children}
      </div>
      {!p.valid && (
        <p className="error" role="alert">
          Choose a start before the end, within 0–{p.limit / 1000} seconds.
        </p>
      )}
    </>
  );
}
