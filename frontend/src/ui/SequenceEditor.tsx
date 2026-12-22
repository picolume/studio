import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, X } from 'lucide-react';
import { RECEIVER_MAX_EVENTS } from '../core/compile';
import { effectName, lightColor } from '../core/customEffect';
import { paramsFor } from '../core/effects';
import { newId } from '../core/ids';
import type { LightSequence, SequenceStep } from '../core/model';
import { planSequence, saveSequence, totalBeats } from '../core/sequences';
import { setPlaying, snapBeat, targetTrackId } from '../state/commands';
import { edit, toast, useEditor } from '../state/store';
import { beat, seek, select } from './session';
import { Btn, Num } from './kit';
import { BlendControls, LayerControls } from './Layers';
import { SequencePreview } from './SequencePreview';
import { StripLayout } from './StripLayout';
import { openDesigner } from './PropDesigner';
import { targetProfile } from '../core/sequenceStart';
import type { LayerView } from '../core/render';
import { SequenceStart, TargetTrack } from './SequenceStart';
import { forPart, stripLength, withPart } from '../core/segments';
import { StepControls } from './StepControls';
import { PartMap, SavedLibrary, applyMapping, buildOf, mapped, startMapping, type Mapping } from './SavedLooks';
import { fitsBuild } from '../core/library';
import { MAX_KEYS } from '../core/animation';
import './sequence.css';

const count = (n: number) => +n.toFixed(3);

export function SequenceLibrary() {
  const show = useEditor((s) => s.show);
  const sequences = show.sequences;
  useEditor((s) => s.selection);
  const profile = targetProfile(show, targetTrackId() ?? '');
  const [starting, setup] = useState(false);
  const [draft, open] = useState<{ source: LightSequence; initialTrack: string }>();
  const [removing, remove] = useState<string>();
  function launch(sequence: LightSequence, initialTrack = targetTrackId() ?? '') {
    setPlaying(false);
    remove(undefined);
    setup(false);
    open({ source: sequence, initialTrack });
  }
  return (
    <section>
      <h4>Custom</h4>
      <button className="soft wide" onClick={() => openDesigner(profile?.id)}>
        Prop designer
      </button>
      <button
        className="soft wide accent"
        onClick={() => {
          setPlaying(false);
          remove(undefined);
          setup(true);
        }}
      >
        <Plus />
        New sequence
      </button>
      {!!sequences?.length && <h4>Project sequences</h4>}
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
              <span key={i} style={{ flex: step.length, background: lightColor(forPart(step, 0)) }} />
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
      <SavedLibrary />
      {starting && (
        <SequenceStart
          close={() => setup(false)}
          create={(steps, id) => launch({ id: newId('seq'), name: '', steps }, id)}
        />
      )}
      {draft && <SequenceEditor {...draft} close={() => open(undefined)} />}
    </section>
  );
}

function SequenceEditor({
  source,
  initialTrack,
  close,
}: {
  source: LightSequence;
  initialTrack: string;
  close: () => void;
}) {
  const show = useEditor((s) => s.show);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  // Fitting a sequence to another prop makes a new one. The saved sequence stays.
  const [id, identify] = useState(source.id);
  const [fitting, fit] = useState<Mapping | null>(null);
  const [name, rename] = useState(source.name);
  const [steps, change] = useState(source.steps);
  const [index, choose] = useState(0);
  const [cue, cueAt] = useState<{ at: number }>();
  const [part, focus] = useState(0);
  const [view, look] = useState<LayerView | null>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedButton.current?.scrollIntoView({ block: 'nearest' });
  }, [index]);
  const [trackId, target] = useState(initialTrack);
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
  const duplicate = show.sequences?.some((s) => s.id !== id && s.name.toLowerCase() === name.trim().toLowerCase());
  const names = step.segments?.map((p) => p.name.trim().toLowerCase()) ?? [];
  const badParts = names.includes('') || new Set(names).size !== names.length;
  const invalid = !name.trim() || duplicate || badParts;
  const profile = targetProfile(show, trackId);
  const leds = step.segments ? stripLength(step.segments) : (profile?.ledCount ?? 164);

  function save(place: boolean) {
    if (invalid || (place && (!plan.clips || (plan.overlaps && !replace)))) return;
    const sequence = { id, name: name.trim(), steps };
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

  const build = profile && buildOf(profile);
  const misfit = !!build && !fitsBuild(step, build);
  function useFit() {
    if (!build || !fitting) return;
    change(applyMapping(steps, leds, build, fitting).steps);
    focus(0);
    confirm(false);
    fit(null);
    if (id === source.id && source.name) {
      identify(newId('seq'));
      const end = ' · ' + build.leds + ' lights';
      rename(name.trim().slice(0, 80 - end.length) + end);
    }
  }
  const patch = (over: Pick<SequenceStep, 'layers' | 'blend'>) =>
    change(steps.map((s, i) => (i === index ? { ...s, ...over } : s)));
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
          view={view}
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
                          effect: 'segments',
                          params: {},
                          length: 2,
                          segments: step.segments.map((p) => ({
                            ...p,
                            keys: undefined,
                            custom: undefined,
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
                  <em style={{ background: lightColor(forPart(s, part)) }} />
                  {effectName(forPart(s, part))}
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
            leds={step.segments?.[part]?.leds ?? leds}
            drawn={!!profile?.design && profile.ledCount === leds}
          />
          <div className="stepOverlays">
            <BlendControls step={step} change={(blend) => patch({ blend })} />
            <LayerControls
              key={index}
              step={step}
              leds={leds}
              parts={step.segments ?? (profile?.ledCount === leds ? (profile.design?.parts ?? []) : [])}
              drawn={!!profile?.design && profile.ledCount === leds}
              clipId={'step' + index}
              view={view}
              look={look}
              change={(layers) => patch({ layers })}
            />
          </div>
        </div>
        <div className="seqTarget">
          <TargetTrack
            value={trackId}
            change={(id) => {
              target(id);
              confirm(false);
              fit(null);
            }}
          />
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
        {misfit && (
          <div className="saveForm" role="group" aria-label="Fit to this prop">
            {fitting ? (
              <>
                <PartMap steps={steps} leds={leds} build={build} value={fitting} change={fit} />
                <div className="inline">
                  <button className="soft" onClick={() => fit(null)}>
                    Cancel
                  </button>
                  <button className="active" disabled={!mapped(fitting)} onClick={useFit}>
                    Fit all steps
                  </button>
                </div>
              </>
            ) : (
              <div className="between">
                <span>
                  The parts here do not match {profile.name}. {source.name && 'Fitting makes a copy.'}
                </span>
                <button className="soft" onClick={() => fit(startMapping(steps[0]!, build))}>
                  Fit to {profile.name}…
                </button>
              </div>
            )}
          </div>
        )}
        {plan.previewOnly && (
          <p className="warning">
            This sequence has a custom effect, layer or blend. You can place and rehearse it here, but the show
            will not export while it is on the timeline.
          </p>
        )}
        {plan.dark && <p className="warning">{plan.dark}</p>}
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
