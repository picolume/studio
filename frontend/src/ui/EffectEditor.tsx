import { Save, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { draftOf, fromDraft, newDraft, type EffectDraft } from '../core/myEffects';
import type { SequenceStep } from '../core/model';
import type { LayerView } from '../core/render';
import { forPart, stripLength, withPart } from '../core/segments';
import { targetProfile } from '../core/sequenceStart';
import { setPlaying, targetTrackId } from '../state/commands';
import { saveEdited, useMyEffects } from '../state/myEffects';
import { toast, useEditor } from '../state/store';
import { Drafting } from './drafting';
import { findEffect, pick, type EffectRef } from './effectShelf';
import { Btn, Num } from './kit';
import { BlendControls, LayerControls } from './Layers';
import { SequencePreview } from './SequencePreview';
import { get, space, useSpace } from './session';
import { StepControls } from './StepControls';
import { StripLayout } from './StripLayout';

/** Opens the editor on a new effect, on one from My effects, or on a copy of any other. */
export function editEffect(from: EffectRef | null) {
  setPlaying(false);
  const { items } = useMyEffects.getState();
  const { show } = get();
  const leds = targetProfile(show, targetTrackId() ?? '')?.ledCount ?? 164;
  const item = from && from.from !== 'builtin' ? findEffect(from) : undefined;
  if (from && from.from !== 'builtin' && !item) return toast('That effect is no longer there', 'error');
  space({
    effect: null,
    editing: item ? draftOf(item, items, from!.from === 'mine') : newDraft(items, leds, from?.id),
  });
}
export function EffectEditor() {
  const source = useSpace((s) => s.editing);
  return source ? <Editor key={source.id} source={source} /> : null;
}

/** Edits an effect by itself. Only My effects changes, and only on Save. */
function Editor({ source }: { source: EffectDraft }) {
  const show = useEditor((s) => s.show);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [name, rename] = useState(source.name);
  const [step, edit] = useState(source.step);
  const [count, resize] = useState(source.leds);
  const [part, focus] = useState(0);
  const [cue, cueAt] = useState<{ at: number }>();
  const [view, look] = useState<LayerView | null>(null);
  const [discard, ask] = useState(false);
  const [saving, wait] = useState(false);
  const [error, fail] = useState('');
  const leds = step.segments ? stripLength(step.segments) : count;
  const layered = !!(step.segments || step.layers);
  const dirty = name !== source.name || step !== source.step || count !== source.leds;
  const close = () => space({ editing: null });
  const cancel = () => (dirty ? ask(true) : close());
  const change = (next: SequenceStep) => {
    fail('');
    edit(next);
  };
  // Any prop in the show with this many lights can show the effect in its true shape.
  const profile = useMemo(() => {
    const target = targetProfile(show, targetTrackId() ?? '');
    return [target, ...show.profiles].find((p) => p?.ledCount === leds);
  }, [show, leds]);
  const steps = useMemo(() => [step], [step]);
  // The preview calls it by the name being typed.
  const shown = useMemo(
    () => [step.custom && name.trim() ? { ...step, custom: { ...step.custom, name: name.trim() } } : step],
    [step, name],
  );
  const drawn = !!profile?.design;
  const names = step.segments?.map((p) => p.name.trim().toLowerCase()) ?? [];
  const problem =
    error ||
    (!name.trim()
      ? 'Enter a name to save.'
      : names.includes('') || new Set(names).size !== names.length
        ? 'Give every part a unique name.'
        : '');
  async function save() {
    wait(true);
    const failed = await saveEdited(() => fromDraft({ ...source, name, step, leds }));
    wait(false);
    if (failed) return fail(failed);
    close();
    pick({ from: 'mine', id: source.id });
    toast('Saved ' + name.trim() + ' in My effects');
  }
  const title = source.isNew ? 'New effect' : 'Edit effect';
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label={title}
      className="seqEditor effectEditor"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      // A second Esc closes a dialog whatever it answers. Unsaved work must not go with it.
      onClose={() => {
        if (ref.current && !ref.current.open) ref.current.showModal();
      }}
    >
      <div className="between title">
        <h2>{title}</h2>
        <input
          aria-label="Effect name"
          placeholder="Name your effect"
          maxLength={32}
          value={name}
          onChange={(e) => {
            fail('');
            rename(e.target.value);
          }}
        />
        <Btn title="Close effect" onClick={cancel}>
          <X />
        </Btn>
      </div>
      <Drafting.Provider value={step.segments ? 'parts' : 'whole'}>
        <div className="seqBody">
          <SequencePreview
            steps={shown}
            selected={0}
            tempo={show.tempo}
            start={0}
            leds={leds}
            part={part}
            profile={profile}
            cue={cue}
            view={view}
            autoPlay
          />
          <StripLayout
            steps={steps}
            selected={0}
            part={part}
            focus={focus}
            leds={leds}
            change={(next) => change(next[0]!)}
          />
          <div className="between effectLights">
            <span>
              Set up for
              <small>
                {layered
                  ? 'Parts and layers are placed on these lights.'
                  : 'It still fits props with another number of lights.'}
              </small>
            </span>
            {layered ? (
              <b>{leds} lights</b>
            ) : (
              <Num label="Set up for" unit="lights" min={1} max={4096} value={leds} onValue={resize} />
            )}
          </div>
          <div className="seqColumns">
            <StepControls
              key={part}
              onSeek={(at) => cueAt({ at })}
              step={forPart(step, part)}
              update={(next) => change(withPart(step, part, next))}
              shared={!!step.segments}
              hideDuration={!layered}
              leds={step.segments?.[part]?.leds ?? leds}
              drawn={drawn}
            />
            <Drafting.Provider value="parts">
              <div className="stepOverlays">
                {layered && <BlendControls step={step} change={(blend) => change({ ...step, blend })} />}
                <LayerControls
                  step={step}
                  leds={leds}
                  parts={step.segments ?? profile?.design?.parts ?? []}
                  drawn={drawn}
                  clipId="step0"
                  view={view}
                  look={look}
                  change={(layers) => change({ ...step, layers })}
                />
              </div>
            </Drafting.Provider>
          </div>
        </div>
      </Drafting.Provider>
      <div className="between seqFooter">
        {discard ? (
          <>
            <span>{source.isNew ? 'Discard this effect?' : 'Discard your changes?'}</span>
            <button className="soft" onClick={() => ask(false)}>
              Keep editing
            </button>
            <button className="danger" onClick={close}>
              Discard
            </button>
          </>
        ) : (
          <>
            <span className={error ? 'warning' : ''} role={error ? 'alert' : undefined}>
              {problem ||
                (source.isNew
                  ? 'Saves in My effects. Nothing is added to the timeline.'
                  : 'Clips already on the timeline keep the effect they have.')}
            </span>
            <button className="soft" onClick={cancel}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={!!problem || saving || (!dirty && !source.isNew)}
              onClick={() => void save()}
            >
              <Save />
              Save effect
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
