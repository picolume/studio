import { useLayoutEffect, useRef, useState } from 'react';
import type { Show } from '../core/model';
import type { Proposal } from '../core/proposals';
import { formatTime, tempoMapOf } from '../core/tempo';
import { useEditor } from '../state/store';
import { PassageControls, passageRange, usePassage } from './Passage';
import { useSpace } from './session';
import { render, scenery, type Camera } from './stadium';

interface Props {
  base: Show;
  proposal: Proposal;
  endBeat?: number;
  finishBeat?: number;
  /** A passage to play at once. */
  play?: { startMs: number; endMs: number; camera?: Camera };
  /** The draft is a show of its own, so there is nothing to compare it with and no music. */
  alone?: boolean;
}

function duration(show: Show) {
  return tempoMapOf(show.tempo).beatToMs(show.lengthBeats);
}

// Copy the editor's selected passage once. The review owns its playhead and range.
function initialRange({ base, proposal, endBeat, play, alone }: Props) {
  if (play) return passageRange(play.startMs, play.endMs);
  if (alone) return passageRange(0, duration(proposal.show));
  const { loop } = useEditor.getState();
  const original = tempoMapOf(base.tempo);
  const draft = tempoMapOf(proposal.show.tempo);
  const start = loop.on ? original.beatToMs(loop.startBeat) : Math.max(0, draft.beatToMs(proposal.start) - 2000);
  const end = loop.on
    ? original.beatToMs(loop.endBeat)
    : endBeat !== undefined
      ? draft.beatToMs(endBeat)
      : Math.max(duration(base), duration(proposal.show));
  return passageRange(start, end);
}

export function ProposalPreview(props: Props) {
  const { base, proposal, finishBeat, play, alone } = props;
  const [version, choose] = useState<'Original' | 'Draft'>('Draft');
  const show = version === 'Draft' ? proposal.show : base;
  const cv = useRef<HTMLCanvasElement>(null);
  const [camera, view] = useState<Camera>(() => play?.camera ?? useSpace.getState().camera);
  const stale = useEditor((s) => s.show !== base || s.committedShow !== base);
  const limit = Math.ceil(alone ? duration(proposal.show) : Math.max(duration(base), duration(proposal.show)));
  const passage = usePassage(alone ? null : base.audio, () => initialRange(props), limit, stale, !!play, alone);
  const { ms, start, end, valid } = passage;
  const finish = finishBeat === undefined ? undefined : tempoMapOf(proposal.show.tempo).beatToMs(finishBeat);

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

  if (stale) return <p role="alert">The project changed. Close this review and start a new draft.</p>;
  return (
    <div className="proposalPreview">
      <div className="between">
        {alone ? (
          <b>New show</b>
        ) : (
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
        )}
        <small role="status">{passage.sound}</small>
        <select aria-label="Preview camera" value={camera} onChange={(e) => view(e.target.value as Camera)}>
          {['Overhead', 'Stadium', 'Strips'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <canvas className="proposalCanvas" ref={cv} width="780" height="380" aria-label={version + ' show'} />
      <PassageControls passage={passage} detail={'Beat ' + +tempoMapOf(show.tempo).msToBeat(ms).toFixed(2)}>
        {finish !== undefined && (
          <button
            className="soft"
            disabled={!valid || finish < start || finish > end}
            onClick={() => passage.pauseAt(finish)}
          >
            Pause at {formatTime(finish)}
          </button>
        )}
      </PassageControls>
    </div>
  );
}
