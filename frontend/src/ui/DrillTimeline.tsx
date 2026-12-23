import type { PointerEvent } from 'react';
import { LocateFixed, MoveRight, Pause, Plus, Shapes, Trash2 } from 'lucide-react';
import { drillStateAt, sortedSets, transitionTiming } from '../core/drill';
import { retimeSet, separation } from '../core/drillEdit';
import { tempoMapOf } from '../core/tempo';
import type { DrillSet, Show } from '../core/model';
import { snapBeat, setPlaying } from '../state/commands';
import { beginGesture, edit, useEditor } from '../state/store';
import { drag } from './kit';
import { contextMenu } from './ContextMenu';
import { clamp, seek, openNewDrillSet } from './session';

const fmt = (beat: number) => +beat.toFixed(3);
function go(beat: number) {
  setPlaying(false);
  seek(beat);
}
export function DrillTimeline({
  show,
  width,
  scrub,
}: {
  show: Show;
  width: number;
  scrub: (e: PointerEvent<HTMLDivElement>) => void;
}) {
  const sets = sortedSets(show.drill);
  const tm = tempoMapOf(show.tempo);
  const ms = tm.beatToMs(show.lengthBeats);
  const x = (b: number) => (tm.beatToMs(b) * width) / ms;
  const state = useEditor((s) => {
    const pos = drillStateAt(show.drill, tm.msToBeat(s.playheadMs));
    return pos.setIndex + (pos.moving ? 0.5 : 0);
  });
  function adjust(e: PointerEvent<HTMLButtonElement>, set: DrillSet, index: number, start?: number) {
    e.stopPropagation();
    if (e.button !== 0) return;
    go(set.beat);
    const prior = sets[index - 1],
      next = sets[index + 1];
    const min = prior ? prior.beat + (start == null ? separation : 0) : 0;
    const max = start != null ? set.beat : Math.min(show.lengthBeats, next ? next.beat - separation : Infinity);
    if (max < min) return;
    const origin = start ?? set.beat;
    const gesture = beginGesture();
    let dest = origin;
    function apply(d: Show) {
      if (start == null) retimeSet(d.drill, set.id, dest);
      else d.drill.find((s) => s.id === set.id)!.moveCounts = set.beat - dest;
    }
    drag(
      e,
      (dx, _, ev) => {
        if (dest === origin && Math.abs(dx) < 3) return;
        const at = tm.msToBeat(tm.beatToMs(origin) + (dx * ms) / width);
        dest = clamp(snapBeat(at, ev.altKey), min, max);
        gesture.preview(apply);
        seek(start == null ? dest : set.beat);
      },
      (cancel) => {
        if (cancel || dest === origin) {
          gesture.cancel();
          seek(set.beat);
        } else gesture.commit(start == null ? 'Change formation arrival' : 'Change transition duration', apply);
      },
    );
  }
  return (
    <div className="track drillRow" role="group" aria-label="Formation timeline">
      <div className="head">
        <strong>
          <Shapes size={15} />
          Drill sets · {sets.length}
        </strong>
        <div>
          <span>
            <Pause size={11} /> Hold
          </span>
          <span>
            <MoveRight size={14} /> Move
          </span>
        </div>
      </div>
      <div className="lane drillLane" onPointerDown={scrub}>
        {!sets.length && (
          <button className="emptyDrill" onPointerDown={(e) => e.stopPropagation()} onClick={openNewDrillSet}>
            Create your first drill set
          </button>
        )}
        {sets.map((set, i) => {
          const prior = sets[i - 1],
            next = sets[i + 1];
          const timing = prior && transitionTiming(prior, set, tm);
          const here = x(set.beat),
            right = next ? x(next.beat) : width;
          const left = prior ? x(prior.beat) : 0;
          // Leave room for the last name even when its arrival is at the end of the show.
          const shift = !next
            ? Math.min(Math.max(0, here - left - (prior ? 28 : 0)), Math.max(0, 100 - (width - here)))
            : 0;
          const reserve =
            next && !sets[i + 2]
              ? Math.min(Math.max(0, right - here - 28), Math.max(0, 100 - (width - right)))
              : 0;
          const space = Math.max(4, right - here + shift - reserve - 3);
          const from = timing ? x(timing.start) : left;
          const name = set.label || 'Set ' + (i + 1);
          const label = name + ' · Beat ' + fmt(set.beat);
          const move =
            timing &&
            'Move into ' +
              name +
              ' · ' +
              fmt(timing.counts) +
              ' counts · ' +
              fmt(timing.seconds) +
              ' s · Beats ' +
              fmt(timing.start) +
              '–' +
              fmt(set.beat);
          return (
            <div key={set.id} className="drillInterval">
              <div className="arrivalLine" style={{ left: Math.min(here, width - 1) }} />
              <button
                className={
                  'arrivalTag' +
                  (Math.floor(state) === i ? ' current' : '') +
                  (shift ? ' insetArrival' : '') +
                  (space < 100 ? ' compactTag' : '')
                }
                style={{ left: here - shift, width: space }}
                aria-label={label}
                title={label + ' · Drag to change arrival'}
                onPointerDown={(e) => adjust(e, set, i)}
                onContextMenu={(e) =>
                  contextMenu(e, name, [
                    { name: 'Go to this set', icon: <LocateFixed />, run: () => go(set.beat) },
                    { name: 'Add drill set', icon: <Plus />, run: openNewDrillSet },
                    null,
                    {
                      name: 'Remove set',
                      icon: <Trash2 />,
                      danger: true,
                      run: () =>
                        edit('Delete set', (d) => {
                          d.drill = d.drill.filter((s) => s.id !== set.id);
                        }),
                    },
                  ])
                }
                onClick={(e) => {
                  if (!e.detail) go(set.beat);
                }}
              >
                <b>{i + 1}</b>
                <span>{name}</span>
                {space > 86 && <small>{fmt(set.beat)}</small>}
              </button>
              {timing && (
                <>
                  {from > left && (
                    <div
                      className="holdSpan"
                      style={{ left, width: from - left }}
                      title={'Hold ' + fmt(timing.hold) + ' counts'}
                    >
                      {from - left >= 58 ? 'Hold ' + fmt(timing.hold) : from - left >= 23 ? fmt(timing.hold) : ''}
                    </div>
                  )}
                  {timing.counts > 0 && (
                    <button
                      className={'moveSpan' + (state === i - 0.5 ? ' moving' : '')}
                      title={move}
                      aria-label={move}
                      style={{ left: from, width: here - from }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => go(set.beat)}
                    >
                      {here - from > 57 && (
                        <>
                          {fmt(timing.counts)} ct <MoveRight size={14} />
                        </>
                      )}
                    </button>
                  )}
                  <button
                    className="moveStart"
                    aria-label={'Move start for ' + name}
                    title={'Start beat ' + fmt(timing.start) + ' · Drag to change duration'}
                    style={{ left: clamp(from - 5, 0, width - 10) }}
                    onPointerDown={(e) => adjust(e, set, i, timing.start)}
                    onClick={(e) => {
                      if (!e.detail) go(set.beat);
                    }}
                  />
                </>
              )}
              {!next && right > here && (
                <div className="holdSpan" style={{ left: here, width: right - here }}>
                  {right - here > 54 ? 'Hold' : ''}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
