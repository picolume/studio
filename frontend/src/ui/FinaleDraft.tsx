import { useRef, useState } from 'react';
import { initialFinale } from '../core/finale';
import { formatIdRange } from '../core/ids';
import type { CueSlot } from '../core/model';
import type { Proposal } from '../core/proposals';
import { formatTime, tempoMapOf } from '../core/tempo';
import { toast } from '../state/store';
import { setPlaying } from '../state/commands';
import { dialog, seek } from './session';
import { useReview } from './useReview';
import { ProposalPreview } from './ProposalPreview';

interface Props {
  cue: CueSlot;
  before: { events: number; bytes: number };
  close: () => void;
}

export default function FinaleDraft({ cue, before, close }: Props) {
  const ref = useRef<HTMLElement>(null);
  const session = useReview({ kind: 'finale', cue }, ref);
  const show = session.base;
  const [options, setOptions] = useState(() => initialFinale(show));
  const [proposal, review] = useState<Proposal>();
  const [error, fail] = useState('');
  const group = show.groups.find((g) => g.id === options.groupId);
  const props = formatIdRange(
    show.performers.flatMap((p) => (p.propId != null && group?.performerIds.includes(p.id) ? [p.propId] : [])),
  );
  const tm = tempoMapOf(show.tempo);
  const time = (beat: number) => formatTime(tm.beatToMs(beat));
  const start = show.marks.find((m) => m.id === show.cues[cue])!.beat;
  const available = show.lengthBeats - start;
  const requested = options.chaseCounts + options.finishCounts;
  const tooLong = requested > available + 1e-9;

  function preview() {
    try {
      review(session.finale(options));
      fail('');
    } catch (e) {
      fail((e as Error).message);
    }
  }

  function apply() {
    if (!proposal) return;
    try {
      if (!session.apply(proposal)) return;
    } catch (e) {
      return fail((e as Error).message);
    }
    setPlaying(false);
    seek(proposal.start);
    dialog(null);
    toast('Applied finale · Ctrl+Z to undo');
  }

  if (proposal) {
    const finish = proposal.start + options.chaseCounts;
    const end = finish + options.finishCounts;
    const after = proposal.readiness;
    return (
      <section className="briefing finale" ref={ref}>
        <h3>
          {group?.name} · Props {props}
        </h3>
        <p>
          Cue {cue} · Chase at {time(proposal.start)} · Solid at {time(finish)} · End at {time(end)}
        </p>
        <ProposalPreview base={show} proposal={proposal} endBeat={end} finishBeat={finish} />
        <div className="briefingFocus">
          <b>
            {before.events} → {after.events} events · {before.bytes.toLocaleString()} →{' '}
            {after.bytes.toLocaleString()} bytes
          </b>
          <p>
            New top track “{options.trackName.trim()}” · Project sequence “{options.sequenceName.trim()}”
          </p>
        </div>
        {show.tracks.some((t) => t.solo) && (
          <p className="warning">Solo hides this track in the preview. All tracks will export.</p>
        )}
        {proposal.warnings.map((warning, i) => (
          <p key={i} className="warning">
            {warning}
          </p>
        ))}
        <p>Apply adds the track and sequence together. Undo removes both.</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="between">
          <button
            onClick={() => {
              session.discard();
              close();
            }}
          >
            Discard draft
          </button>
          <button
            onClick={() => {
              session.discard();
              review(undefined);
              fail('');
            }}
          >
            Adjust finale
          </button>
          <button className="primary" onClick={apply}>
            Apply changes
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="briefing finale" ref={ref}>
      <h3>
        Draft a finale · Cue {cue} at {time(start)}
      </h3>
      <p>Try a chase and a solid finish on a new top track. The original clips stay in place.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          preview();
        }}
        onChange={() => fail('')}
      >
        <label>
          Group {props && '· Props ' + props}
          <select
            value={options.groupId}
            required
            onChange={(e) => {
              const next = show.groups.find((g) => g.id === e.target.value)!;
              const defaultName = options.trackName === group?.name + ' finale';
              setOptions({
                ...options,
                groupId: next.id,
                trackName: defaultName ? next.name + ' finale' : options.trackName,
              });
            }}
          >
            {show.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} · {g.performerIds.length} members
              </option>
            ))}
          </select>
        </label>
        <div className="two">
          <label>
            Track name
            <input
              required
              maxLength={80}
              value={options.trackName}
              onChange={(e) => setOptions({ ...options, trackName: e.target.value })}
            />
          </label>
          <label>
            Sequence name
            <input
              required
              maxLength={80}
              value={options.sequenceName}
              onChange={(e) => setOptions({ ...options, sequenceName: e.target.value })}
            />
          </label>
        </div>
        <div className="two">
          {(['chase', 'finish'] as const).map((step) => {
            const color = `${step}Color` as const;
            const counts = `${step}Counts` as const;
            const title = step === 'chase' ? 'Chase' : 'Solid finish';
            return (
              <div key={step}>
                <label>
                  {title} color
                  <span className="inline">
                    <input
                      type="color"
                      value={options[color]}
                      onChange={(e) => setOptions({ ...options, [color]: e.target.value })}
                    />
                    {options[color].toUpperCase()}
                  </span>
                </label>
                <label>
                  {title} counts
                  <input
                    type="number"
                    required
                    min={0.125}
                    step="any"
                    value={options[counts] || ''}
                    onChange={(e) => setOptions({ ...options, [counts]: +e.target.value })}
                  />
                </label>
              </div>
            );
          })}
        </div>
        <p role="status" className={tooLong ? 'error' : ''}>
          {+requested.toFixed(3)} counts planned · {+available.toFixed(3)} available after cue {cue}.
          {tooLong && ' Shorten the sequence or choose an earlier cue.'}
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="between">
          <button type="button" onClick={close}>
            Back to briefing
          </button>
          <button type="submit" className="primary" disabled={tooLong}>
            Preview finale
          </button>
        </div>
      </form>
    </section>
  );
}
