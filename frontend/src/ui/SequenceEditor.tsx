import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, X } from 'lucide-react';
import { RECEIVER_MAX_EVENTS } from '../core/compile';
import { EFFECTS, paramsFor } from '../core/effects';
import { newId } from '../core/ids';
import type { LightSequence, SequenceStep, Show } from '../core/model';
import { planSequence, saveSequence, totalBeats } from '../core/sequences';
import { setPlaying, snapBeat, targetTrackId } from '../state/commands';
import { edit, toast, useEditor } from '../state/store';
import { beat, seek, select } from './session';
import { Btn, Num, tint } from './kit';
import { Color } from './Color';
import { SequencePreview } from './SequencePreview';
import { StripLayout } from './StripLayout';
import { openDesigner } from './PropDesigner';
import { profileSteps } from '../core/props';
import { forPart, stripLength, withPart, staffSteps } from '../core/segments';
import { Keyframes } from './Keyframes';
import { MAX_KEYS } from '../core/animation';
import './sequence.css';

const effects = Object.values(EFFECTS).filter((d) => d.kind === 'native');
const count = (n: number) => +n.toFixed(3);
const stepColor = (step: SequenceStep) => String(step.params.color ?? '#af80ff');

function newSequence(leds?: number): LightSequence {
  if (leds && leds >= 3) {
    const steps = staffSteps(leds);
    return { id: newId('seq'), name: '', steps };
  }
  return {
    id: newId('seq'),
    name: '',
    steps: [
      { effect: 'wipe', length: 4, params: paramsFor('wipe', { color: '#38ceff' }) },
      { effect: 'meteor', length: 2, params: paramsFor('meteor', { color: '#af80ff', reverse: true }) },
      { effect: 'sparkle', length: 2, params: paramsFor('sparkle') },
    ],
  };
}

export function SequenceLibrary() {
  const show = useEditor((s) => s.show);
  const sequences = show.sequences;
  useEditor((s) => s.selection);
  const profile = targetProfile(show, targetTrackId() ?? '');
  const leds = profile?.ledCount ?? 164;
  const [draft, open] = useState<LightSequence>();
  const [removing, remove] = useState<string>();
  function launch(sequence: LightSequence) {
    setPlaying(false);
    remove(undefined);
    open(sequence);
  }
  return (
    <section>
      <h4>Project sequences</h4>
      <button className="soft wide" onClick={() => openDesigner(profile?.id)}>
        Prop designer
      </button>
      {profile?.design && (
        <button
          className="soft wide accent"
          onClick={() => launch({ id: newId('seq'), name: '', steps: profileSteps(profile.design!.parts) })}
        >
          <Plus />
          Use profile parts
        </button>
      )}
      <button className="soft wide accent" onClick={() => launch(newSequence())}>
        <Plus />
        New sequence
      </button>
      <button className="soft wide" disabled={leds < 3} onClick={() => launch(newSequence(leds))}>
        <Plus />
        Tip · Shaft · Base
      </button>
      <p>
        Build a whole-strip pattern or try three parts on {leds} LEDs. Segments need v4 firmware. Keyframes need
        v5.
      </p>
      {sequences?.map((s) => (
        <div key={s.id} className="seqCard">
          <div className="between">
            <button className="seqOpen" onClick={() => launch(s)}>
              <b>{s.name}</b>
              <span>
                {s.steps[0]?.segments && s.steps[0].segments.length + ' parts · '}
                {s.steps.length} {s.steps.length === 1 ? 'step' : 'steps'} · {count(totalBeats(s.steps))} beats
              </span>
            </button>
            <Btn title={'Delete ' + s.name} onClick={() => remove(s.id)}>
              <Trash2 />
            </Btn>
          </div>
          <div className="seqBar">
            {s.steps.map((step, i) => (
              <span key={i} style={{ flex: step.length, background: stepColor(forPart(step, 0)) }} />
            ))}
          </div>
          {removing === s.id && (
            <>
              <p>Remove from the library? Placed clips will stay.</p>
              <div className="inline">
                <button onClick={() => remove(undefined)}>Cancel</button>
                <button
                  className="danger"
                  onClick={() => {
                    edit('Remove sequence', (d) => {
                      d.sequences = d.sequences?.filter((item) => item.id !== s.id);
                    });
                    remove(undefined);
                  }}
                >
                  Remove
                </button>
              </div>
            </>
          )}
        </div>
      ))}
      {draft && <SequenceEditor source={draft} close={() => open(undefined)} />}
    </section>
  );
}

function targetProfile(show: Show, trackId: string) {
  const groupId = show.tracks.find((t) => t.id === trackId)?.groupId;
  const group = show.groups.find((g) => g.id === groupId);
  const performer = show.performers.find((p) => p.propId && group?.performerIds.includes(p.id));
  return show.profiles.find((p) => p.id === performer?.profileId);
}

function SequenceEditor({ source, close }: { source: LightSequence; close: () => void }) {
  const show = useEditor((s) => s.show);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [name, rename] = useState(source.name);
  const [steps, change] = useState(source.steps);
  const [index, choose] = useState(0);
  const [cue, cueAt] = useState<{ at: number }>();
  const [part, focus] = useState(0);
  const selectedButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedButton.current?.scrollIntoView({ block: 'nearest' });
  }, [index]);
  const [trackId, target] = useState(() => targetTrackId() ?? '');
  const [start] = useState(() => snapBeat(beat()));
  const [repeats, repeat] = useState(1);
  const [replace, confirm] = useState(false);
  const [discard, ask] = useState(false);
  const dirty = name !== source.name || steps !== source.steps;
  const cancel = () => (dirty ? ask(true) : close());
  const step = steps[index]!;
  const full = steps.length >= RECEIVER_MAX_EVENTS;
  const duration = totalBeats(steps);
  const plan = useMemo(
    () => planSequence(show, steps, trackId, start, repeats),
    [show, steps, trackId, start, repeats],
  );
  const duplicate = show.sequences?.some(
    (s) => s.id !== source.id && s.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const names = step.segments?.map((p) => p.name.trim().toLowerCase()) ?? [];
  const badParts = names.includes('') || new Set(names).size !== names.length;
  const invalid = !name.trim() || duplicate || badParts;
  const profile = targetProfile(show, trackId);
  const leds = step.segments ? stripLength(step.segments) : (profile?.ledCount ?? 164);

  function save(place: boolean) {
    if (invalid || (place && (!plan.clips || (plan.overlaps && !replace)))) return;
    const sequence = { id: source.id, name: name.trim(), steps };
    edit((place ? 'Place ' : 'Save ') + sequence.name, (d) => {
      if (dirty || !source.name) saveSequence(d, sequence);
      if (place && plan.clips) d.clips = plan.clips;
    });
    close();
    if (place && plan.ids) {
      select(plan.ids);
      seek(start);
      toast('Placed ' + plan.ids.length + ' clips. Ctrl+Z to undo.');
    } else toast('Saved to project sequences');
  }

  function update(next: SequenceStep) {
    if (next.length !== step.length) confirm(false);
    change(steps.map((s, i) => (i === index ? withPart(step, part, next) : s)));
  }
  function move(to: number) {
    const list = [...steps];
    list.splice(index, 1);
    list.splice(to, 0, step);
    change(list);
    choose(to);
  }
  function insert(next: SequenceStep) {
    confirm(false);
    const list = [...steps];
    list.splice(index + 1, 0, next);
    change(list);
    choose(index + 1);
  }

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Custom sequence"
      className="seqEditor"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <div className="between title">
        <h2>Custom sequence</h2>
        <input
          aria-label="Sequence name"
          placeholder="Name your sequence"
          maxLength={80}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <Btn title="Close sequence" onClick={cancel}>
          <X />
        </Btn>
      </div>
      <div className="seqBody">
        <SequencePreview
          steps={steps}
          selected={index}
          tempo={show.tempo}
          start={start}
          leds={leds}
          part={part}
          profile={profile}
          cue={cue}
        />
        <StripLayout steps={steps} selected={index} part={part} focus={focus} leds={leds} change={change} />
        <div className="seqColumns">
          <div>
            <div className="between">
              <h4>
                {step.segments?.[part]?.name || 'Steps'} · {count(duration)} beats
              </h4>
              <button
                className="active"
                disabled={full}
                onClick={() =>
                  insert(
                    step.segments
                      ? {
                          ...step,
                          length: 2,
                          segments: step.segments.map((p) => ({
                            ...p,
                            keys: undefined,
                            effect: 'solid',
                            params: paramsFor('solid'),
                          })),
                        }
                      : { effect: 'solid', length: 2, params: paramsFor('solid') },
                  )
                }
              >
                <Plus />
                Add step
              </button>
            </div>
            <div className="seqList">
              {steps.map((s, i) => (
                <button
                  key={i}
                  ref={index === i ? selectedButton : null}
                  aria-pressed={index === i}
                  className={index === i ? 'active' : ''}
                  onClick={() => choose(i)}
                >
                  <span>{i + 1}</span>
                  <em style={{ background: stepColor(forPart(s, part)) }} />
                  {EFFECTS[forPart(s, part).effect]!.name}
                  <small>{count(s.length)} beats</small>
                </button>
              ))}
            </div>
            <div className="inline">
              <Btn title="Move step up" disabled={!index} onClick={() => move(index - 1)}>
                <ArrowUp />
              </Btn>
              <Btn title="Move step down" disabled={index === steps.length - 1} onClick={() => move(index + 1)}>
                <ArrowDown />
              </Btn>
              <Btn
                title="Duplicate step"
                disabled={full}
                onClick={() => insert({ ...step, params: { ...step.params } })}
              >
                <Copy />
              </Btn>
              <Btn
                title="Remove step"
                disabled={steps.length === 1}
                onClick={() => {
                  change(steps.filter((_, i) => i !== index));
                  choose(Math.min(index, steps.length - 2));
                  confirm(false);
                }}
              >
                <Trash2 />
              </Btn>
            </div>
          </div>
          <StepControls
            key={index + ':' + part}
            onSeek={(at) => cueAt({ at })}
            step={forPart(step, part)}
            update={update}
            shared={!!step.segments}
          />
        </div>
        <div className="seqTarget">
          <div>
            Target track
            <select
              aria-label="Sequence target track"
              value={trackId}
              onChange={(e) => {
                target(e.target.value);
                confirm(false);
              }}
            >
              {show.tracks.map((t) => (
                <option key={t.id} value={t.id} disabled={t.lock}>
                  {t.name}
                  {t.lock ? ' (locked)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            Plays
            <Num
              label="Number of plays"
              value={repeats}
              min={1}
              max={RECEIVER_MAX_EVENTS}
              onValue={(n) => {
                repeat(n);
                confirm(false);
              }}
            />
          </div>
          <div>
            Beats {count(start)} – {count(start + duration * repeats)}
            {plan.clips && (
              <p>
                {plan.eventCount} / {RECEIVER_MAX_EVENTS} show events{' '}
                {!!plan.keys && (
                  <>
                    {' '}
                    · {plan.keys} / {MAX_KEYS} keys
                  </>
                )}
              </p>
            )}
          </div>
        </div>
        {plan.error ? (
          <p className="warning">{plan.error}</p>
        ) : (
          !!plan.overlaps && (
            <label className="warning">
              <input type="checkbox" checked={replace} onChange={(e) => confirm(e.target.checked)} /> Replace the
              overlapping portion of {plan.overlaps} {plan.overlaps === 1 ? 'clip' : 'clips'} on this track
            </label>
          )
        )}
      </div>
      <div className="between seqFooter">
        {discard ? (
          <>
            <span>Discard your sequence edits?</span>
            <button className="soft" onClick={() => ask(false)}>
              Keep editing
            </button>
            <button className="danger" onClick={close}>
              Discard
            </button>
          </>
        ) : (
          <>
            <span>
              {badParts
                ? 'Give every part a unique name.'
                : duplicate
                  ? 'Choose a unique name.'
                  : !name.trim()
                    ? 'Enter a name to save.'
                    : steps.some((s) => s.keys || s.segments?.some((p) => p.keys))
                      ? 'Requires v5 receiver firmware.'
                      : step.segments
                        ? 'Requires v4 receiver firmware.'
                        : 'Placed clips stay independent.'}
            </span>
            <button className="soft" disabled={invalid} onClick={() => save(false)}>
              Save sequence
            </button>
            <button
              className="primary"
              disabled={invalid || !plan.clips || (!!plan.overlaps && !replace)}
              onClick={() => save(true)}
            >
              {dirty || !source.name ? 'Save & place' : 'Place sequence'}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

export function StepControls({
  step,
  update,
  shared = false,
  onSeek,
  hideDuration = false,
}: {
  step: SequenceStep;
  update: (s: SequenceStep) => void;
  shared?: boolean;
  onSeek?: (at: number) => void;
  hideDuration?: boolean;
}) {
  const params = EFFECTS[step.effect]!.params;
  const set = (key: string, value: string | number | boolean) =>
    update({ ...step, params: { ...step.params, [key]: value } });
  return (
    <div className="seqControls">
      <div className="seqFields">
        <div>
          Effect
          <select
            aria-label="Step effect"
            value={step.effect}
            onChange={(e) => {
              const effect = e.target.value;
              const next = paramsFor(effect);
              if (next.color && step.params.color) next.color = step.params.color;
              update({ ...step, effect, params: next, keys: undefined });
            }}
          >
            {effects.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        {!hideDuration && (
          <div>
            {shared ? 'All parts · duration' : 'Duration'}
            <Num
              label="Step duration"
              value={step.length}
              min={0.125}
              max={100000}
              step={0.125}
              unit="beats"
              onValue={(length) => update({ ...step, length })}
            />
          </div>
        )}
      </div>
      {(['color', 'color2'] as const).map(
        (p) =>
          params.includes(p) &&
          (!step.keys || p === 'color2') && (
            <Color
              key={p}
              label={p === 'color' ? 'Color' : 'Secondary'}
              value={String(step.params[p])}
              change={(v) => set(p, v)}
            />
          ),
      )}
      {(['speed', 'width'] as const).map((p) => {
        if (step.keys || !params.includes(p)) return null;
        const v = Number(step.params[p]),
          max = p === 'speed' ? 5 : 1,
          label = p === 'speed' ? 'Speed' : 'Width';
        return (
          <div key={p} className="between">
            {label}
            <input
              type="range"
              aria-label={label}
              min=".05"
              step=".05"
              max={max}
              value={v}
              style={tint((100 * (v - 0.05)) / (max - 0.05) + '%')}
              onChange={(e) => set(p, +e.target.value)}
            />
            <span className="readout">{p === 'speed' ? v.toFixed(2) + '×' : Math.round(v * 100) + '%'}</span>
          </div>
        );
      })}
      {params.includes('reverse') && (
        <div className="between">
          Reverse
          <button
            role="switch"
            aria-label="Reverse"
            aria-checked={!!step.params.reverse}
            className="switch"
            onClick={() => set('reverse', !step.params.reverse)}
          >
            <span />
          </button>
        </div>
      )}
      <Keyframes step={step} onSeek={onSeek} change={(keys) => update({ ...step, keys })} />
      {!params.length && <p>{EFFECTS[step.effect]!.description}</p>}
    </div>
  );
}
