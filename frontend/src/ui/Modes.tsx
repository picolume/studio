import { useState } from 'react';
import { Plus, Trash2, FileInput, Users, Repeat, Group, LocateFixed } from 'lucide-react';
import { positionAt, sortedSets } from '../core/drill';
import { formation, shapes, type Shape } from '../core/studio';
import { useEditor, edit, toast } from '../state/store';
import { tempoMapOf, formatTime } from '../core/tempo';
import { addGroup } from '../core/roster';
import { newId } from '../core/ids';
import { loopMark, setPlaying } from '../state/commands';
import { openDrillImport } from './DrillImport';
import { openRoster } from './RosterEditor';
import { Btn, Num } from './kit';
import { makeSet, useSpace, space, seek, set } from './session';

function Diagram({ shape }: { shape: Shape }) {
  return (
    <svg width="70" height="34" viewBox="0 0 100 54">
      {Array.from({ length: 42 }, (_, i) => {
        const p = formation(shape, i % 3, 3, Math.floor(i / 3), 14);
        return <circle key={i} cx={p.x} cy={54 - p.y} r="1.8" fill={['#a98aff', '#61caff', '#ff82c8'][i % 3]} />;
      })}
    </svg>
  );
}
export function FormationPanel() {
  const show = useEditor((s) => s.show);
  const b = useEditor((s) => tempoMapOf(s.show.tempo).msToBeat(s.playheadMs));
  const ids = useSpace((s) => s.selected);
  const sets = sortedSets(show.drill),
    at = sets.find((x) => Math.abs(x.beat - b) < 0.001);
  const focus = show.performers.find((p) => p.id === ids[0]);
  return (
    <aside className="panel">
      <div className="scroll">
        <section>
          <div className="between">
            <h4>Formation · Beat {+b.toFixed(2)}</h4>
            <Btn title="Roster" onClick={() => openRoster()}>
              <Users />
            </Btn>
          </div>
          <p>Drag a prop to set its position here. Shift-click to move several together.</p>
          {ids.length > 0 && focus && (
            <>
              <div className="between">
                {ids.length === 1
                  ? focus.label + ' · ' + positionAt(show, focus.id, b).x.toFixed(1) + ' yd'
                  : ids.length + ' selected'}
                <button onClick={() => space({ selected: [] })}>Clear</button>
              </div>
              <button
                className="soft wide"
                onClick={() => {
                  edit('Create group', (d) => {
                    addGroup(d, newId('g'), 'Field selection', ids);
                  });
                  toast('Group added to roster');
                  openRoster('groups');
                }}
              >
                <Group />
                Group selection
              </button>
            </>
          )}
          <div className="tiles formations">
            {shapes.map((s) => (
              <button key={s} title={'Apply ' + s + ' at this beat'} onClick={() => makeSet(s)}>
                <Diagram shape={s} />
                {s}
              </button>
            ))}
          </div>
          <button className="soft wide" onClick={() => makeSet('Snapshot')}>
            <Plus />
            Capture current positions
          </button>
        </section>
        <section>
          <div className="between">
            <h4>Drill sets</h4>
            <button onClick={openDrillImport}>
              <FileInput />
              Import
            </button>
          </div>
          {sets.map((s, i) => (
            <div key={s.id} className="setrow">
              <button
                className={s === at ? 'active' : ''}
                onClick={() => {
                  setPlaying(false);
                  seek(s.beat);
                }}
              >
                {i + 1}. {s.label}
                <span>{+s.beat.toFixed(2)}</span>
              </button>
              <Btn
                title="Remove set"
                onClick={() =>
                  edit('Delete set', (d) => {
                    d.drill = d.drill.filter((x) => x.id !== s.id);
                  })
                }
              >
                <Trash2 size={14} />
              </Btn>
            </div>
          ))}
          {at && (
            <>
              <label>
                Set name
                <input
                  value={at.label}
                  onChange={(e) =>
                    edit('Rename set', (d) => {
                      d.drill.find((x) => x.id === at.id)!.label = e.target.value;
                    })
                  }
                />
              </label>
              {at.beat > 0 && (
                <label>
                  Counts moving into this set
                  <Num
                    label="Move counts"
                    value={at.moveCounts}
                    max={at.beat}
                    step={0.5}
                    onValue={(v) =>
                      edit('Set movement duration', (d) => {
                        d.drill.find((x) => x.id === at.id)!.moveCounts = v;
                      })
                    }
                  />
                </label>
              )}
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
export function Rehearsal() {
  const { show, playheadMs, loop } = useEditor();
  const [repeat, change] = useState(false);
  const tm = tempoMapOf(show.tempo),
    b = tm.msToBeat(playheadMs),
    pos = tm.position(b);
  const marks = [...show.marks].sort((a, b) => a.beat - b.beat);
  const cur = marks.filter((m) => m.beat <= b).at(-1);
  return (
    <div className="rehearsal">
      <input
        type="range"
        min="0"
        max={show.lengthBeats}
        value={b}
        aria-label="Rehearsal position"
        step=".01"
        onChange={(e) => seek(+e.target.value)}
      />
      <div className="between">
        <div className="inline">
          <LocateFixed />
          Measure {pos.measure} · Count {Math.floor(pos.count)}
        </div>
        <button
          className={repeat ? 'active' : ''}
          onClick={() => {
            change(!repeat);
            if (repeat) set({ loop: { ...loop, on: false } });
            else if (cur) loopMark(cur.id);
          }}
        >
          <Repeat />
          Loop on cue
        </button>
      </div>
      <div className="cues">
        {marks.map((m) => (
          <button
            key={m.id}
            className={cur === m ? 'active' : ''}
            onClick={() => {
              set({ loop: { ...loop, on: false } });
              seek(m.beat);
              if (repeat) loopMark(m.id);
              setPlaying(true);
            }}
          >
            <strong>
              {Object.entries(show.cues)
                .filter(([, v]) => v === m.id)
                .map(([k]) => k)
                .join(' ') || '•'}
            </strong>
            {m.label}
            <span>{formatTime(tm.beatToMs(m.beat))}</span>
          </button>
        ))}
        {!marks.length && <p>Use M to add a rehearsal marker.</p>}
      </div>
    </div>
  );
}
