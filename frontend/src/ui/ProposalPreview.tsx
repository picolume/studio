import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pause, Play, Repeat } from 'lucide-react';
import type { Show } from '../core/model';
import type { Proposal } from '../core/proposals';
import { formatTime, tempoMapOf } from '../core/tempo';
import { startClock, useAudio } from '../state/audio';
import { setPlaying } from '../state/commands';
import { useEditor } from '../state/store';
import { Btn } from './kit';
import { useSpace } from './session';
import { render, scenery, type Camera } from './stadium';
import './proposal.css';

interface Props {
  base: Show;
  proposal: Proposal;
  endBeat?: number;
  finishBeat?: number;
}

function duration(show: Show) {
  return tempoMapOf(show.tempo).beatToMs(show.lengthBeats);
}

// Copy the editor's selected passage once. The review owns its playhead and range.
function initialRange({ base, proposal, endBeat }: Props) {
  const { loop } = useEditor.getState();
  const original = tempoMapOf(base.tempo);
  const draft = tempoMapOf(proposal.show.tempo);
  const start = loop.on ? original.beatToMs(loop.startBeat) : Math.max(0, draft.beatToMs(proposal.start) - 2000);
  const end = loop.on
    ? original.beatToMs(loop.endBeat)
    : endBeat !== undefined
      ? draft.beatToMs(endBeat)
      : Math.max(duration(base), duration(proposal.show));
  return { from: String(Math.floor(start) / 1000), to: String(Math.ceil(end) / 1000) };
}

export function ProposalPreview(props: Props) {
  const { base, proposal, finishBeat } = props;
  const [version, choose] = useState<'Original' | 'Draft'>('Draft');
  const show = version === 'Draft' ? proposal.show : base;
  const tempo = tempoMapOf(show.tempo);
  const cv = useRef<HTMLCanvasElement>(null);
  const [camera, view] = useState<Camera>(() => useSpace.getState().camera);
  const [{ from, to }, selectRange] = useState(() => initialRange(props));
  const start = Math.round(+from * 1000);
  const end = Math.round(+to * 1000);
  const limit = Math.ceil(Math.max(duration(base), duration(proposal.show)));
  const valid = from !== '' && +from >= 0 && start < end && end <= limit;
  const finish = finishBeat === undefined ? undefined : tempoMapOf(proposal.show.tempo).beatToMs(finishBeat);
  const [ms, setMs] = useState(start);
  const [loop, repeat] = useState(true);
  const [playing, play] = useState(false);
  const stale = useEditor((s) => s.show !== base || s.committedShow !== base);
  const editorPlaying = useEditor((s) => s.playing);
  const { status, muted, volume, peaks } = useAudio();
  const offset = base.audio?.offsetMs ?? 0;
  const hasMusic = status === 'ready' && peaks && end + offset > 0 && start + offset < peaks.durationMs;
  let sound = 'Silent preview';
  if (status === 'loading') sound = 'Loading music…';
  if (hasMusic) sound = muted || volume === 0 ? 'Silent preview · muted' : 'With music';

  function pauseAt(position: number) {
    play(false);
    setMs(position);
  }

  useLayoutEffect(() => {
    const canvas = cv.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    // Keep strip labels readable in the narrow dialog.
    const scale = camera === 'Strips' && show.performers.length <= 48 ? 1.5 : 1;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const lens = { camera, w: canvas.width / scale, h: canvas.height / scale, zoom: 1, dx: 0, dy: 0, grid: true };
    scenery(ctx, lens);
    render(ctx, lens, show, ms, false, [], false, true);
  }, [ms, show, camera, stale]);

  // A version or camera switch only repaints the current sample. In particular,
  // a tempo edit in a draft must never seek the shared recording.
  useEffect(() => {
    if (!playing) return;
    if (stale || editorPlaying || !valid) {
      play(false);
      return;
    }
    const clock = startClock(ms, { startMs: start, endMs: end, loop });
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
  }, [playing, start, end, loop, status, stale, editorPlaying, valid]);

  if (stale) return <p role="alert">The project changed. Close this review and start a new draft.</p>;
  return (
    <div className="proposalPreview">
      <div className="between">
        <div className="seg" role="group" aria-label="Compare versions">
          {(['Original', 'Draft'] as const).map((name) => (
            <button
              key={name}
              aria-pressed={name === version}
              className={name === version ? 'active' : ''}
              onClick={() => choose(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <small role="status">{sound}</small>
        <select aria-label="Preview camera" value={camera} onChange={(e) => view(e.target.value as Camera)}>
          {['Overhead', 'Stadium', 'Strips'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <canvas className="proposalCanvas" ref={cv} width="780" height="380" aria-label={version + ' show'} />
      <div className="inline proposalTransport">
        <Btn
          title={playing ? 'Pause preview' : 'Play preview'}
          disabled={!valid}
          onClick={() => {
            if (!playing) {
              if (editorPlaying) setPlaying(false);
              if (ms >= end || ms < start) setMs(start);
            }
            play(!playing);
          }}
        >
          {playing ? <Pause /> : <Play />}
        </Btn>
        <button
          title="Loop preview"
          aria-label="Loop preview"
          aria-pressed={loop}
          className={loop ? 'active' : ''}
          onClick={() => repeat(!loop)}
        >
          <Repeat /> Loop
        </button>
        <input
          aria-label="Preview time"
          aria-valuetext={formatTime(ms)}
          type="range"
          disabled={!valid}
          min={valid ? start : 0}
          max={valid ? end : limit}
          value={ms}
          step="1"
          onChange={(e) => pauseAt(+e.target.value)}
        />
        <small>
          {formatTime(ms)} · Beat {+tempo.msToBeat(ms).toFixed(2)}
        </small>
      </div>
      <div className="inline proposalRange">
        {(['From', 'To'] as const).map((label) => (
          <label key={label}>
            {label} (s)
            <input
              type="number"
              min={0}
              max={limit / 1000}
              step="any"
              aria-invalid={!valid}
              value={label === 'From' ? from : to}
              onChange={(e) => {
                const range = label === 'From' ? { from: e.target.value, to } : { from, to: e.target.value };
                selectRange(range);
                pauseAt(Math.max(0, Math.min(limit, Math.round(+range.from * 1000))));
              }}
            />
          </label>
        ))}
        {finish !== undefined && (
          <button
            className="soft"
            disabled={!valid || finish < start || finish > end}
            onClick={() => pauseAt(finish)}
          >
            Pause at {formatTime(finish)}
          </button>
        )}
      </div>
      {!valid && (
        <p className="error" role="alert">
          Choose a start before the end, within 0–{limit / 1000} seconds.
        </p>
      )}
    </div>
  );
}
