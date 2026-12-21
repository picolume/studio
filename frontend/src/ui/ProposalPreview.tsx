import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { Proposal } from '../core/proposals';
import { formatTime, tempoMapOf } from '../core/tempo';
import { Btn } from './kit';
import { render, scenery, type Camera } from './stadium';
import './proposal.css';

export function ProposalPreview({
  proposal,
  endBeat,
  initialCamera = 'Overhead',
}: {
  proposal: Proposal;
  endBeat?: number;
  initialCamera?: Camera;
}) {
  const { show } = proposal;
  const tempo = tempoMapOf(show.tempo);
  const cv = useRef<HTMLCanvasElement>(null);
  const [ms, setMs] = useState(() => tempo.beatToMs(proposal.start));
  const [camera, view] = useState<Camera>(initialCamera);
  const [playing, play] = useState(false);
  const start = endBeat === undefined ? 0 : tempo.beatToMs(proposal.start);
  const end = tempo.beatToMs(endBeat ?? show.lengthBeats);
  useEffect(() => {
    const canvas = cv.current!;
    const ctx = canvas.getContext('2d')!;
    const lens = { camera, w: canvas.width, h: canvas.height, zoom: 1, dx: 0, dy: 0, grid: true };
    scenery(ctx, lens);
    render(ctx, lens, show, ms, false, [], false, true);
  }, [ms, show, camera]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = 0;
    let pos = ms >= end ? start : ms;
    function tick(now: number) {
      pos += now - last;
      last = now;
      setMs(Math.min(pos, end));
      if (pos >= end) play(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, start, end]);
  return (
    <>
      <div className="between">
        <h4>Preview</h4>
        <select aria-label="Preview camera" value={camera} onChange={(e) => view(e.target.value as Camera)}>
          {['Overhead', 'Stadium', 'Strips'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <canvas className="proposalCanvas" ref={cv} width="780" height="380" aria-label="Proposed show" />
      <div className="inline proposalTransport">
        <Btn title={playing ? 'Pause preview' : 'Play preview'} onClick={() => play(!playing)}>
          {playing ? <Pause /> : <Play />}
        </Btn>
        <input
          aria-label="Preview time"
          type="range"
          min={start}
          max={end}
          value={ms}
          step="1"
          onChange={(e) => {
            play(false);
            setMs(+e.target.value);
          }}
        />
        <small>
          {formatTime(ms)} · Beat {+tempo.msToBeat(ms).toFixed(2)}
        </small>
      </div>
    </>
  );
}
