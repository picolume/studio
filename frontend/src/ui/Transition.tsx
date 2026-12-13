import { Play, Square } from 'lucide-react';
import { countsForSeconds, moveDuration, sortedSets, transitionTiming } from '../core/drill';
import { tempoMapOf } from '../core/tempo';
import { seekBeat, setPlaying } from '../state/commands';
import { edit, toast, useEditor } from '../state/store';
import { seek } from './session';
import { Num } from './kit';

export function Transition({ beat }: { beat: number }) {
  const show = useEditor((s) => s.show);
  const previewEnd = useEditor((s) => s.previewEndBeat);
  const sets = sortedSets(show.drill);
  if (sets.length < 2)
    return (
      <section>
        <h4>Transition</h4>
        <p>Choose a shape at a later beat to set how long the move takes.</p>
      </section>
    );

  // Between formations, edit the upcoming move. At an arrival, keep that move selected.
  const upcoming = sets.findIndex((s, i) => i > 0 && s.beat >= (previewEnd ?? beat) - 0.001);
  const index = upcoming === -1 ? sets.length - 1 : upcoming;
  const from = sets[index - 1]!;
  const to = sets[index]!;
  const next = sets[index + 1];
  const tempo = tempoMapOf(show.tempo);
  const { counts, hold, start, seconds, maxSeconds } = transitionTiming(from, to, tempo);
  const gap = to.beat - from.beat;
  const previewing = previewEnd !== null;
  const lastBeat = Math.min(show.lengthBeats, next ? next.beat - 0.01 : Infinity);

  function duration(value: number) {
    setPlaying(false);
    edit('Change transition duration', (d) => {
      d.drill.find((s) => s.id === to.id)!.moveCounts = value;
    });
  }

  function retime(arrival: number) {
    if (arrival === to.beat) return;
    if (arrival < from.beat + 0.01 || arrival > lastBeat) {
      toast(`Choose an arrival between beats ${+(from.beat + 0.01).toFixed(3)} and ${+lastBeat.toFixed(3)}`);
      return;
    }
    setPlaying(false);
    const move = Math.min(counts, arrival - from.beat);
    const following = next ? moveDuration(to, next) : 0;
    edit('Change formation arrival', (d) => {
      const target = d.drill.find((s) => s.id === to.id)!;
      target.beat = arrival;
      target.moveCounts = move;
      if (next) d.drill.find((s) => s.id === next.id)!.moveCounts = Math.min(following, next.beat - arrival);
    });
    if (move < counts || (next && following > next.beat - arrival))
      toast('Shortened the move to fit between formations');
    seek(arrival);
  }

  function preview() {
    setPlaying(false);
    if (previewing) return;
    // Give an instant change one count of lead-in so the switch is visible.
    seekBeat(counts ? start : Math.max(from.beat, to.beat - 1));
    setPlaying(true, to.beat);
  }

  return (
    <section className="transition">
      <div className="between">
        <h4>Transition</h4>
        <button className="previewMove" onClick={preview} disabled={gap <= 0 || to.beat > show.lengthBeats}>
          {previewing ? (
            <>
              <Square size={13} /> Stop
            </>
          ) : (
            <>
              <Play size={13} /> Preview
            </>
          )}
        </button>
      </div>
      <select
        aria-label="Formation transition"
        value={to.id}
        onChange={(e) => {
          setPlaying(false);
          seek(sets.find((s) => s.id === e.target.value)!.beat);
        }}
      >
        {sets.slice(1).map((s, i) => (
          <option key={s.id} value={s.id}>
            {sets[i]!.label || 'Set ' + (i + 1)} → {s.label || 'Set ' + (i + 2)} · Beat {+s.beat.toFixed(2)}
          </option>
        ))}
      </select>
      <div className="formationFields" key={to.id}>
        <div>
          Move counts
          <Num label="Move counts" value={counts} max={gap} step={0.5} onValue={duration} />
        </div>
        <div>
          Seconds
          <Num
            label="Move seconds"
            value={seconds}
            max={maxSeconds}
            step={0.1}
            onValue={(v) => duration(countsForSeconds(from, to, tempo, v))}
          />
        </div>
        <div>
          Start beat
          <Num
            label="Start beat"
            value={start}
            min={from.beat}
            max={to.beat}
            step={0.5}
            onValue={(v) => duration(to.beat - v)}
          />
        </div>
        <div>
          Arrival beat
          <fieldset disabled={lastBeat < from.beat + 0.01}>
            <Num label="Arrival beat" value={to.beat} max={show.lengthBeats} step={0.5} onValue={retime} />
          </fieldset>
        </div>
      </div>
      <div className="movePresets" role="group" aria-label="Move duration in counts">
        {[0, 4, 8, 16].map((n) => (
          <button
            key={n}
            disabled={n > gap}
            title={n ? 'Move for ' + n + ' counts' : 'Switch on the arrival beat'}
            className={counts === n ? 'active' : ''}
            onClick={() => duration(n)}
          >
            {n || 'Instant'}
          </button>
        ))}
        <button
          className={counts === gap && ![0, 4, 8, 16].includes(gap) ? 'active' : ''}
          onClick={() => duration(gap)}
          title="Move for the full interval"
        >
          Full
        </button>
      </div>
      <div className="moveBar" aria-hidden="true">
        <div style={{ width: (gap ? (counts / gap) * 100 : 0) + '%' }} />
        {beat >= from.beat && beat <= to.beat && gap > 0 && (
          <i style={{ left: ((beat - from.beat) / gap) * 100 + '%' }} />
        )}
      </div>
      <div className="between moveSummary">
        <span>
          Hold {+hold.toFixed(2)} {hold === 1 ? 'count' : 'counts'}
        </span>
        <span>
          {counts ? 'Move ' + +counts.toFixed(2) + (counts === 1 ? ' count' : ' counts') : 'Instant change'}
        </span>
      </div>
    </section>
  );
}
