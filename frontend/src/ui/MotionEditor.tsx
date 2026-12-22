import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, Repeat, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { formatLength } from '../core/drawing';
import { newId } from '../core/ids';
import type { PlanDrawing, PlanSelection, PlanStroke, PropDesign } from '../core/model';
import {
  addStrokes,
  checkpoints,
  chooseLights,
  describeAddresses,
  motionNotes,
  previewCounts,
  reverseStroke,
  startLow,
  sweepTravel,
  type Frame,
  type Motion,
  type MotionLight,
} from '../core/motion';
import { useEditor } from '../state/store';
import { Btn, Num } from './kit';
import { CountInput, LengthInput, NameInput } from './planFields';

const directions = [
  ['Up', 90, ArrowUp],
  ['Down', 270, ArrowDown],
  ['Left', 180, ArrowLeft],
  ['Right', 0, ArrowRight],
] as const;
const orders: Record<Motion['order'], string> = {
  sequence: 'One after another',
  together: 'All together',
  inward: 'Both ends to the middle',
  outward: 'Middle to both ends',
};
const endings: Record<Motion['end'], string> = {
  clear: 'Go dark',
  hold: 'Hold the last lights',
  repeat: 'Repeat',
  bounce: 'Go back',
};
const plural = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');

/** Chooses lights on one prop and previews how light moves across them. */
export function MotionEditor({
  drawing,
  lights,
  rough,
  estimated,
  strokes,
  choose,
  dropDraft,
  parts,
  selections,
  setSelections,
  picked,
  pick,
  motion,
  setMotion,
  frame,
  count,
  seek,
  playing,
  play,
}: {
  drawing: PlanDrawing;
  lights: MotionLight[];
  /** The strip is unknown, so these are only evenly spaced dots. */
  rough: boolean;
  estimated: boolean;
  /** Null means every active light. */
  strokes: PlanStroke[] | null;
  /** Edits the one picked selection, or the unsaved choice when none is picked. */
  choose: (strokes: PlanStroke[]) => void;
  dropDraft: () => void;
  parts: PropDesign['parts'];
  selections: PlanSelection[];
  setSelections: (next: PlanSelection[]) => void;
  picked: PlanSelection[];
  pick: (ids: string[]) => void;
  motion: Motion;
  setMotion: (next: Motion) => void;
  frame: Frame;
  count: number;
  seek: (count: number) => void;
  playing: boolean;
  play: (on: boolean) => void;
}) {
  const [name, rename] = useState('');
  const [from, start] = useState<number | null>(null);
  const [to, finish] = useState<number | null>(null);
  const bpm = useEditor((s) => s.show.tempo[0]?.bpm ?? 120);
  const show = (mm: number) => formatLength(mm, drawing.unit);
  const patch = (next: Partial<Motion>) => setMotion({ ...motion, ...next });
  const one = picked.length === 1 ? picked[0]! : undefined;
  const chosen = chooseLights(lights, strokes);
  const notes = motionNotes(drawing, lights, strokes, motion, show);
  const travel = sweepTravel(drawing, chosen.lights, motion);
  const sweep = motion.kind === 'sweep';
  const taken = selections.some((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  const checks = one && !rough ? checkpoints(lights, one.path) : [];
  const editable = !rough && picked.length < 2;
  let end = 0;
  const named = parts
    .map(({ name, leds }) => ({ name, from: end + 1, to: (end += leds) }))
    .filter((p) => chooseLights(lights, [p]).lights.length);
  const update = (id: string, next: Partial<PlanSelection>) =>
    setSelections(selections.map((s) => (s.id === id ? { ...s, ...next } : s)));
  const span = ({ from, to }: PlanStroke) => (from === to ? String(from) : from + ' → ' + to);
  return (
    <div className="planRuns">
      <div className="inline motionPlay">
        <Btn title={playing ? 'Pause motion' : 'Play motion'} active={playing} onClick={() => play(!playing)}>
          {playing ? <Pause /> : <Play />}
        </Btn>
        <input
          type="range"
          aria-label="Motion time"
          min={0}
          max={previewCounts(motion)}
          step={0.05}
          value={count}
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
        <span>
          Count {count.toFixed(2)} of {motion.counts}
        </span>
      </div>
      <div className="motionNow">
        {frame.guide !== null && travel && show(Math.abs(frame.guide - travel.from)) + ' from the start · '}
        {rough
          ? 'Practice dots. Place lights to see real numbers.'
          : frame.lit.size
            ? (frame.lit.size === 1 ? 'Light ' : 'Lights ') + describeAddresses(frame.lit.keys())
            : 'No lights lit'}
      </div>
      <div className="planFields">
        <label>
          Motion
          <select value={motion.kind} onChange={(e) => patch({ kind: e.target.value as Motion['kind'] })}>
            <option value="sweep">Level sweep</option>
            <option value="path">Follow a path</option>
          </select>
        </label>
        {sweep ? (
          <>
            <LengthInput
              label="Band width"
              unit={drawing.unit}
              value={motion.width}
              onValue={(width) => patch({ width })}
            />
            <label>
              Travel
              <select
                value={motion.fit ? 'fit' : 'whole'}
                onChange={(e) => patch({ fit: e.target.value === 'fit' })}
              >
                <option value="whole">Whole prop</option>
                <option value="fit">Chosen lights</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <label>
              Order
              <select value={motion.order} onChange={(e) => patch({ order: e.target.value as Motion['order'] })}>
                {Object.entries(orders).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {motion.order === 'together' && (
              <label>
                Uneven paths
                <select value={motion.pace} onChange={(e) => patch({ pace: e.target.value as Motion['pace'] })}>
                  <option value="arrive">Arrive together</option>
                  <option value="speed">Same speed, shorter waits</option>
                </select>
              </label>
            )}
            <div>
              Lights in the tail
              <Num
                label="Lights in the tail"
                min={1}
                max={200}
                value={motion.trail}
                onValue={(trail) => patch({ trail })}
              />
            </div>
          </>
        )}
        <div>
          Length
          <Num
            label="Motion length"
            unit="counts"
            min={0.25}
            max={256}
            step={0.25}
            value={motion.counts}
            onValue={(counts) => patch({ counts })}
          />
        </div>
        <label>
          At the end
          <select value={motion.end} onChange={(e) => patch({ end: e.target.value as Motion['end'] })}>
            {Object.entries(endings).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={motion.fill} onChange={(e) => patch({ fill: e.target.checked })} /> Leave
          lit behind
        </label>
      </div>
      {sweep && (
        <div className="inline planActions" role="group" aria-label="Sweep direction">
          {directions.map(([label, angle, Arrow]) => (
            <button
              key={label}
              aria-pressed={motion.angle === angle}
              className={motion.angle === angle ? 'active' : 'soft'}
              onClick={() => patch({ angle })}
            >
              <Arrow />
              {label}
            </button>
          ))}
          <span>Angle</span>
          <Num
            label="Sweep angle"
            unit="°"
            min={0}
            max={359}
            value={motion.angle}
            onValue={(angle) => patch({ angle })}
          />
        </div>
      )}
      <small>
        {plural(motion.counts, 'count')} at this show’s {bpm} BPM is {+((motion.counts * 60) / bpm).toFixed(2)}{' '}
        seconds. Preview only: Studio does not add these motions to a sequence or to show.bin yet.
      </small>
      {notes.length > 0 && (
        <ul aria-label="Motion notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <h4>Lights that take part</h4>
      {rough ? (
        <p>Choose Lights and place the strip before you name lights to use again.</p>
      ) : (
        <>
          <div className="planSections" role="group" aria-label="Selections">
            <button
              aria-pressed={!strokes}
              className={strokes ? 'soft' : 'active'}
              onClick={() => {
                pick([]);
                dropDraft();
              }}
            >
              All active lights
            </button>
            {selections.map((s) => {
              const on = picked.includes(s);
              return (
                <button
                  key={s.id}
                  aria-pressed={on}
                  className={on ? 'active' : 'soft'}
                  onClick={() =>
                    pick(
                      picked
                        .filter((v) => v !== s)
                        .concat(on ? [] : s)
                        .map((v) => v.id),
                    )
                  }
                >
                  {s.name} · {chooseLights(lights, s.path).lights.length}
                </button>
              );
            })}
          </div>
          <div>
            {plural(chosen.lights.length, 'light')} selected
            {strokes && ' · ' + chosen.outside + ' left out'}
          </div>
          {strokes && editable && (
            <div className="planSections" role="group" aria-label="Path of these lights">
              <span>Path</span>
              {strokes.map((s, i) => (
                <span key={i} className="inline">
                  {span(s)}
                  <Btn
                    title={'Reverse ' + span(s)}
                    onClick={() => choose(strokes.map((v, j) => (j === i ? reverseStroke(v) : v)))}
                  >
                    <Repeat />
                  </Btn>
                  <Btn title={'Remove ' + span(s)} onClick={() => choose(strokes.filter((_, j) => j !== i))}>
                    <X />
                  </Btn>
                </span>
              ))}
              <button className="soft" onClick={() => choose(startLow(strokes, lights))}>
                Start each at the bottom
              </button>
            </div>
          )}
          {editable && (
            <div className="planFields">
              <div>
                From light
                <CountInput label="From light" hint="Number" min={1} value={from} change={start} />
              </div>
              <div>
                To light
                <CountInput label="To light" hint="Number" min={1} value={to} change={finish} />
              </div>
              <button
                className="soft"
                disabled={from === null || to === null || (strokes?.length ?? 0) >= 64}
                onClick={() => {
                  choose(addStrokes(strokes ?? [], [{ from: from!, to: to! }], lights));
                  start(null);
                  finish(null);
                }}
              >
                Add lights
              </button>
              {named.length > 1 && (
                <label>
                  Named part
                  <select
                    value=""
                    disabled={(strokes?.length ?? 0) >= 64}
                    onChange={(e) => {
                      const { from, to } = named[+e.target.value]!;
                      choose(addStrokes(strokes ?? [], [{ from, to }], lights));
                    }}
                  >
                    <option value="">Add…</option>
                    {named.map((p, i) => (
                      <option key={i} value={i}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <small>Or click sections on the drawing.</small>
            </div>
          )}
          {strokes && !picked.length && (
            <div className="planFields">
              <label>
                Save these as
                <input
                  aria-label="Selection name"
                  placeholder="Uprights"
                  maxLength={32}
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <button
                className="active"
                disabled={!name.trim() || taken || selections.length >= 64}
                title={taken ? 'Another selection has this name' : undefined}
                onClick={() => {
                  const id = newId('selection');
                  setSelections([...selections, { id, name: name.trim(), path: strokes, checked: false }]);
                  pick([id]);
                  dropDraft();
                  rename('');
                }}
              >
                Save selection
              </button>
            </div>
          )}
          {one && (
            <div className="planFields">
              <NameInput
                label="Rename selection"
                value={one.name}
                onValue={(next) => {
                  if (!selections.some((s) => s !== one && s.name.toLowerCase() === next.toLowerCase()))
                    update(one.id, { name: next });
                }}
              />
              {checks[0]!.length > 0 && (
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={estimated}
                    checked={one.checked}
                    onChange={(e) => update(one.id, { checked: e.target.checked })}
                  />{' '}
                  Checked on the real prop
                </label>
              )}
              <button
                className="danger"
                onClick={() => {
                  setSelections(selections.filter((s) => s !== one));
                  pick([]);
                }}
              >
                <Trash2 />
                Delete selection
              </button>
              {checks[0]!.length > 0 && (
                <small>
                  {estimated
                    ? 'These numbers are predicted. Count the strip before you check it.'
                    : `First ${checks[0]!.join(' / ')} · middle ${checks[1]!.join(' / ')} · last ${checks[2]!.join(' / ')}. ` +
                      (one.checked
                        ? 'Somebody checked these on the prop.'
                        : 'Light these on the prop to confirm the direction.')}
                </small>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
