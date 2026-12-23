import { useEffect, useMemo, useRef, useState } from 'react';
import { FoldHorizontal, UnfoldHorizontal } from 'lucide-react';
import { create } from 'zustand';
import type { Beat, Show } from '../core/model';
import { lockedTracks, placeName, type TimeEdit } from '../core/showTime';
import { formatPosition, formatTime, tempoMapOf } from '../core/tempo';
import { useAudio } from '../state/audio';
import { applyTime, planTime } from '../state/showTime';
import { edit, toast, useEditor } from '../state/store';
import { Num } from './kit';
import { beat, dialog, get } from './session';
import './showTime.css';

type Kind = TimeEdit['kind'];
interface Choice {
  kind: Kind;
  from: Beat;
  /** Where the part to remove ends. */
  to: Beat;
}
const useChoice = create<Choice>(() => ({ kind: 'insert', from: 0, to: 16 }));

const measureStart = (show: Show, b: Beat) => {
  const tm = tempoMapOf(show.tempo);
  const { measure } = tm.position(b);
  const [low, high] = [tm.beatOf(measure), tm.beatOf(measure + 1)];
  return Math.min(show.lengthBeats, b - low > high - b ? high : low);
};
/** The end of the section somebody means when they only point at its start. */
function sectionEnd(show: Show, from: Beat) {
  const tm = tempoMapOf(show.tempo);
  const next = Math.min(...show.marks.map((m) => m.beat).filter((b) => b > from + 1e-6));
  return Math.min(show.lengthBeats, Number.isFinite(next) ? next : tm.beatOf(tm.position(from).measure + 4));
}
/** Where somebody pointed on the timeline, to the nearest measure. Time is nearly always added or cut between two. */
export const openTimeNear = (kind: Kind, at: Beat) => openTime(kind, measureStart(get().show, at));
/** Opens the window at a beat, or at the loop or the playhead. */
export function openTime(kind: Kind = 'insert', at?: Beat) {
  const { show, loop } = get();
  let from = at ?? measureStart(show, beat());
  let to = sectionEnd(show, from);
  if (at === undefined && loop.on && loop.endBeat <= show.lengthBeats) [from, to] = [loop.startBeat, loop.endBeat];
  useChoice.setState({ kind, from, to });
  dialog('time');
}

function Place({ show, label, value, set }: { show: Show; label: string; value: Beat; set: (b: Beat) => void }) {
  const tm = tempoMapOf(show.tempo);
  const p = tm.position(value);
  const go = (measure: number, count: number) =>
    set(Math.max(0, Math.min(show.lengthBeats, tm.beatOf(measure, count))));
  return (
    <div className="timePlace" role="group" aria-label={label}>
      <span>{label}</span>
      <Num label={label + ' measure'} unit="measure" min={1} value={p.measure} onValue={(m) => go(m, 1)} />
      <Num
        label={label + ' count'}
        unit="count"
        min={1}
        max={p.beatsPerMeasure}
        value={p.count}
        onValue={(c) => go(p.measure, c)}
      />
    </div>
  );
}

const COLORS = ['#70b7ff', '#60dfb0', '#ffbf6d', '#c79bff'];
/** Markers and clips of a whole show on one line, with the part that is added or taken out. */
function Strip({ name, show, scaleMs, part }: { name: string; show: Show; scaleMs: number; part: Part }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tm = tempoMapOf(show.tempo);
  const width = (tm.beatToMs(show.lengthBeats) / scaleMs) * 100;
  const x = (b: Beat) => (tm.beatToMs(Math.min(b, show.lengthBeats)) / scaleMs) * 100;
  useEffect(() => {
    const cv = canvas.current!,
      c = cv.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, cv.width, cv.height);
    const row = new Map(show.tracks.map((t, i) => [t.id, i]));
    const high = cv.height / Math.max(1, show.tracks.length);
    for (const clip of show.clips) {
      const i = row.get(clip.trackId) ?? 0,
        left = (x(clip.start) / 100) * cv.width,
        right = (x(clip.start + clip.length) / 100) * cv.width;
      c.fillStyle = COLORS[i % COLORS.length]!;
      c.fillRect(left, i * high + 1, Math.max(1, right - left - 1.5), Math.max(1, high - 2));
    }
  });
  return (
    <div className="timeStrip">
      <b>{name}</b>
      <div>
        <div className="timeBar" style={{ width: width + '%' }} />
        <canvas ref={canvas} width={1600} height={72} />
        {part && (
          <div
            className={'timePart ' + part.kind}
            style={{ left: x(part.from) + '%', width: `max(2px, ${x(part.to) - x(part.from)}%)` }}
          />
        )}
        {show.marks
          .filter((m) => m.beat < show.lengthBeats)
          .sort((a, b) => a.beat - b.beat)
          .map((m, i, all) => (
            <span
              key={m.id}
              style={{ left: x(m.beat) + '%', width: x(all[i + 1]?.beat ?? show.lengthBeats) - x(m.beat) + '%' }}
            >
              {m.label}
            </span>
          ))}
      </div>
    </div>
  );
}
type Part = { kind: 'added' | 'gone' | 'join'; from: Beat; to: Beat } | null;

function Radio<T extends string>({
  name,
  value,
  set,
  options,
}: {
  name: string;
  value: T;
  set: (v: T) => void;
  options: [T, string, string][];
}) {
  return (
    <fieldset className="timeChoice">
      <legend>{name}</legend>
      {options.map(([id, title, about]) => (
        <label key={id}>
          <input type="radio" name={name} checked={value === id} onChange={() => set(id)} />
          <span>
            {title}
            <small>{about}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function ShowTime() {
  const show = useEditor((s) => s.committedShow);
  const { kind, from, to } = useChoice();
  const { peaks, status } = useAudio();
  const [amount, setAmount] = useState(4),
    [unit, setUnit] = useState<'measures' | 'counts'>('measures'),
    [across, setAcross] = useState<'hold' | 'dark'>('hold'),
    [music, setMusic] = useState<'match' | 'leave'>('match'),
    [failed, fail] = useState(''),
    [busy, work] = useState(false);
  const tm = tempoMapOf(show.tempo);
  const insert = kind === 'insert';
  // New time is counted like the music that leads up to it.
  const meter = tm.position(Math.max(0, from - 1e-6)).beatsPerMeasure;
  const length = amount * (unit === 'measures' ? meter : 1);
  const hasMusic = !!show.audio || !!show.music?.moments.some((m) => m.keeps === 'time');
  const loading = !!show.audio && status === 'loading';
  // Music that will not load cannot be cut.
  const cuts = show.audio && !peaks ? 'leave' : music;
  const request: TimeEdit = useMemo(
    () =>
      insert
        ? { kind: 'insert', at: from, length, across, music: cuts }
        : { kind: 'remove', from, to, music: cuts },
    [insert, from, to, length, across, cuts],
  );
  const plan = useMemo(() => planTime(show, request, peaks?.durationMs ?? null), [show, request, peaks]);
  const locked = lockedTracks(show, request);
  const problem = typeof plan === 'string' ? plan : null;
  const after = typeof plan === 'string' ? show : plan.show;
  const scaleMs = Math.max(tm.beatToMs(show.lengthBeats), tempoMapOf(after.tempo).beatToMs(after.lengthBeats));
  const crossing = show.clips.some((c) => c.start < from - 1e-6 && c.start + c.length > from + 1e-6);
  const set = (next: Partial<Choice>) => {
    fail('');
    useChoice.setState(next);
  };
  const total = +(insert ? length : to - from).toFixed(2);
  const counts = total + (total === 1 ? ' count' : ' counts');
  const size = insert ? counts : counts + ' · ' + formatTime(tm.beatToMs(to) - tm.beatToMs(from));
  async function apply() {
    work(true);
    try {
      await applyTime(request);
      dialog(null);
      toast(
        insert
          ? 'Time added at ' + placeName(tm, from) + '. Play across it to check'
          : 'Time removed. Press Play to hear the join',
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
      work(false);
    }
  }
  return (
    <div className="showTime">
      <div className="tabs" role="radiogroup" aria-label="What to do">
        {(
          [
            ['insert', 'Insert time', UnfoldHorizontal],
            ['remove', 'Remove time', FoldHorizontal],
          ] as const
        ).map(([id, name, Icon]) => (
          <button
            key={id}
            role="radio"
            aria-checked={kind === id}
            className={kind === id ? 'active' : ''}
            onClick={() => set({ kind: id })}
          >
            <Icon />
            {name}
          </button>
        ))}
      </div>
      <div className="timeWhere">
        <Place
          show={show}
          label={insert ? 'At the start of' : 'From the start of'}
          value={from}
          set={(b) => set({ from: b, ...(b >= to && { to: sectionEnd(show, b) }) })}
        />
        {insert ? (
          <div className="timePlace" role="group" aria-label="How much to add">
            <span>Add</span>
            <Num label="Time to add" min={1} max={9999} value={amount} onValue={setAmount} />
            <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
              <option value="measures">measures</option>
              <option value="counts">counts</option>
            </select>
          </div>
        ) : (
          <Place show={show} label="To the start of" value={to} set={(b) => set({ to: b })} />
        )}
        <output className="num">{to > from || insert ? size : ''}</output>
      </div>
      <div className="timeStrips" role="img" aria-label="The show before and after">
        <Strip
          name="Now"
          show={show}
          scaleMs={scaleMs}
          part={insert ? { kind: 'join', from, to: from } : to > from ? { kind: 'gone', from, to } : null}
        />
        <Strip
          name="After"
          show={after}
          scaleMs={scaleMs}
          part={
            problem ? null : insert ? { kind: 'added', from, to: from + length } : { kind: 'join', from, to: from }
          }
        />
      </div>
      {(hasMusic || (insert && crossing)) && (
        <div className="timeChoices">
          {hasMusic && (
            <Radio
              name="Recording"
              value={cuts}
              set={setMusic}
              options={[
                [
                  'match',
                  insert ? 'Pause it for the new time' : 'Cut it in the same place',
                  loading
                    ? 'The music is still loading.'
                    : 'Everything after stays with its music. Your file is not changed.',
                ],
                ['leave', 'Leave it as it is', 'What comes after moves against the music.'],
              ]}
            />
          )}
          {insert && crossing && (
            <Radio
              name={'Lights playing across ' + formatPosition(tm.position(from))}
              value={across}
              set={setAcross}
              options={[
                ['hold', 'Keep them on', 'Those clips get longer.'],
                ['dark', 'Leave the new time empty', 'Those clips stop, and go on after it.'],
              ]}
            />
          )}
        </div>
      )}
      {problem ? (
        <p className="warning" role="alert">
          {problem}
        </p>
      ) : (
        typeof plan !== 'string' && (
          <section className="timeList" aria-label="What happens">
            {plan.care.length > 0 && (
              <>
                <h4 className="warning">Check these</h4>
                <ul>
                  {plan.care.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </>
            )}
            <h4>What happens</h4>
            <ul>
              {plan.does.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        )
      )}
      {locked.length > 0 && (
        <div className="timeLocked" role="alert">
          <p>
            {locked.map((t) => t.name).join(', ')} {locked.length === 1 ? 'is' : 'are'} locked. Everything has to
            move together, so unlock {locked.length === 1 ? 'it' : 'them'} first.
          </p>
          <button
            onClick={() =>
              edit('Unlock track', (d) => {
                for (const t of d.tracks) if (locked.some((l) => l.id === t.id)) t.lock = false;
              })
            }
          >
            Unlock
          </button>
        </div>
      )}
      {failed && (
        <p className="warning" role="alert">
          {failed}
        </p>
      )}
      <div className="between seqFooter">
        <button onClick={() => dialog(null)}>Cancel</button>
        <button className="primary" disabled={busy || loading || !!problem || locked.length > 0} onClick={apply}>
          {insert ? <UnfoldHorizontal /> : <FoldHorizontal />}
          {loading ? 'Loading music…' : (insert ? 'Insert ' : 'Remove ') + (problem ? 'time' : counts)}
        </button>
      </div>
    </div>
  );
}
