import { ArrowRight, BookmarkPlus, RotateCcw, Star, Trash2, X } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { effectName, lightColor } from '../core/customEffect';
import { EFFECTS } from '../core/effects';
import { formatLights } from '../core/layers';
import {
  STAYS_BEHIND,
  canSave,
  describeFit,
  fitChoices,
  fitLook,
  fitsBuild,
  layerKey,
  layeredNeeds,
  layeredStep,
  linkedTo,
  lookAt,
  lookNeeds,
  paletteOf,
  putLook,
  removeSaved,
  retarget,
  rolesFor,
  sameFit,
  saveToLibrary,
  savedLook,
  savedNamed,
  suggestRoles,
  updateUses,
  usePaletteColors,
  usesOf,
  type Build,
  type NewSaved,
  type Place,
  type Role,
  type SavedKind,
  type Use,
} from '../core/library';
import { lookChanges, lookOf, type Look } from '../core/looks';
import type {
  Clip,
  CustomEffect,
  HardwareProfile,
  LightRange,
  LookFit,
  SavedItem,
  SequenceStep,
  Show,
} from '../core/model';
import { adoptEffect, isEffect, keptAs, renameEffect, type Reusable } from '../core/myEffects';
import { looksIn } from '../core/parts';
import { planSequence } from '../core/sequences';
import { targetProfile } from '../core/sequenceStart';
import { formatTime, tempoMapOf } from '../core/tempo';
import { snapBeat, targetTrackId } from '../state/commands';
import { keep, useMyEffects } from '../state/myEffects';
import { edit, toast, useEditor } from '../state/store';
import { Drafting } from './drafting';
import { linkFor, type EffectRef } from './effectShelf';
import { Btn, Num } from './kit';
import { LightsInput } from './LightsInput';
import { NameInput } from './planFields';
import { SequencePreview } from './SequencePreview';
import { TargetTrack } from './SequenceStart';
import { beat, seek, select } from './session';
import './library.css';

type Effect = Extract<SavedItem, { kind: 'effect' }>;
const plural = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');
const kindNames: Record<SavedKind, string> = { palette: 'palette', effect: 'effect', layered: 'layered effect' };
/** Runs an edit and shows why it was refused. */
function attempt(action: () => void) {
  try {
    action();
    return true;
  } catch (e) {
    toast((e as Error).message, 'error');
    return false;
  }
}

// ------------------------------------------------------------ saving

/** Asks for a name and shows what the saved item will depend on. */
function SaveForm({
  kind,
  name: suggested,
  needs,
  save,
  close,
}: {
  kind: SavedKind;
  name: string;
  needs: string[];
  save: (name: string, note: string) => void;
  close: () => void;
}) {
  const show = useEditor((s) => s.show);
  const [name, rename] = useState(suggested.slice(0, 32));
  const [note, write] = useState('');
  const existing = savedNamed(show, kind, name);
  return (
    <div className="saveForm" role="group" aria-label={'Save ' + kindNames[kind]}>
      <label>
        Save as
        <input
          aria-label="Saved name"
          maxLength={32}
          value={name}
          autoFocus
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      <label>
        What to watch for
        <input
          aria-label="Saved note"
          placeholder="Optional"
          maxLength={240}
          value={note}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      {existing && (
        <p role="status">
          Adds version {existing.versions.length + 1} of {existing.name}. Earlier versions and placed copies stay
          as they are.
        </p>
      )}
      <ul>
        {needs.map((text) => (
          <li key={text}>{text}</li>
        ))}
        {kind !== 'palette' && <li>{STAYS_BEHIND}</li>}
      </ul>
      <div className="inline">
        <button className="soft" onClick={close}>
          Cancel
        </button>
        <button className="active" disabled={!name.trim()} onClick={() => save(name, note.trim())}>
          {existing ? 'Save version ' + (existing.versions.length + 1) : 'Save to this show'}
        </button>
      </div>
    </div>
  );
}

function store(show: Show, item: NewSaved, then?: (link: { id: string; version: number }) => void) {
  const link = saveToLibrary(show, item);
  then?.(link);
  return link;
}

/** Saves one look, uses a saved one, and says how this copy differs from where it came from. */
/** Saving and linking belong to a show, so an effect edited apart from one has neither. */
export function SavedControls(props: Parameters<typeof ShowSavedControls>[0]) {
  return useContext(Drafting) ? null : <ShowSavedControls {...props} />;
}
function ShowSavedControls({
  look,
  leds,
  place,
  change,
}: {
  look: Look;
  leds: number;
  /** Where the look sits in the show. Without it, the caller keeps a draft. */
  place?: Place;
  change: (look: Look) => void;
}) {
  const show = useEditor((s) => s.show);
  const [form, open] = useState<'save' | { use: string } | null>(null);
  const linked = linkedTo(show, look);
  const effects = show.library?.filter((s): s is Effect => s.kind === 'effect') ?? [];
  const mine = useMyEffects((s) => s.items);
  // A kept effect that is already in the show the same way is offered once.
  const kept = mine.filter(
    (s): s is Effect => s.kind === 'effect' && !effects.some((e) => e.id === s.id && keptAs(mine, e) === 'same'),
  );
  const [from, id] = typeof form === 'object' && form ? form.use.split(/:(.*)/) : [];
  const using = (from === 'mine' ? kept : effects).find((s) => s.id === id);
  function use(next: Look) {
    open(null);
    if (from !== 'mine') return change(next);
    // The show gets its own copy, so it never depends on this computer.
    let own: Look;
    attempt(() => {
      edit('Use ' + using!.name, (d) => {
        own = { ...next, saved: { ...next.saved!, ...adoptEffect(d, using!) } };
        const target = place && lookAt(d, place);
        if (target) putLook(target, own);
      });
      if (!place) change(own);
    });
  }
  function save(name: string, note: string) {
    const { version, fit } = savedLook(look, leds, name);
    const own = (link: { id: string; version: number }): Look => {
      const next = lookOf(look);
      return {
        ...next,
        ...(next.custom && { custom: { ...next.custom, name: name.trim() } }),
        saved: { ...link, fit },
      };
    };
    let link: { id: string; version: number };
    const done = attempt(() =>
      // One undo step saves the look and marks this copy as coming from it.
      edit('Save ' + name.trim(), (d) => {
        link = store(d, { kind: 'effect', name, note, version }, (link) => {
          const target = place && lookAt(d, place);
          if (target) putLook(target, own(link));
        });
      }),
    );
    if (!done) return;
    if (!place) change(own(link!));
    open(null);
    toast('Saved ' + name.trim() + ' in this show');
  }
  const swap = (version: number) => {
    const item = linked!.item,
      from = item.versions[version - 1]!,
      { fit } = linked!.link;
    change({ ...structuredClone(fitLook(from.look, from.leds, fit)), saved: { id: item.id, version, fit } });
  };
  if (!canSave(look) && !effects.length && !kept.length) return null;
  return (
    <div className="savedControls" role="group" aria-label="Saved effect">
      {linked && (
        <>
          <span role="status">
            <b>{linked.item.name}</b> · version {linked.link.version} ·{' '}
            {linked.changes.length ? 'changed here' : 'as saved'}
          </span>
          {linked.changes.length > 0 && (
            <ul>
              {linked.changes.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
          <div className="inline">
            {linked.changes.length > 0 && (
              <button className="soft" onClick={() => change(structuredClone(linked.original))}>
                <RotateCcw />
                Back to saved
              </button>
            )}
            {linked.newest > linked.link.version && (
              <button className="soft" onClick={() => swap(linked.newest)}>
                Use version {linked.newest}
              </button>
            )}
            {!linked.changes.length &&
              linked.newest === linked.link.version &&
              keptAs(mine, linked.item) !== 'same' && <KeepButton item={linked.item} />}
          </div>
        </>
      )}
      {form !== 'save' && (
        <div className="inline">
          {effects.length + kept.length > 0 && (
            <select
              aria-label="Use a saved effect"
              value={typeof form === 'object' && form ? form.use : ''}
              onChange={(e) => open(e.target.value ? { use: e.target.value } : null)}
            >
              <option value="">Use a saved effect…</option>
              {[
                { label: 'This show', from: 'show', items: effects },
                { label: 'My effects', from: 'mine', items: kept },
              ].map(
                (g) =>
                  g.items.length > 0 && (
                    <optgroup key={g.from} label={g.label}>
                      {g.items.map((s) => (
                        <option key={s.id} value={g.from + ':' + s.id}>
                          {s.name}
                        </option>
                      ))}
                    </optgroup>
                  ),
              )}
            </select>
          )}
          {canSave(look) && (
            <button className="soft" onClick={() => open('save')}>
              <BookmarkPlus />
              Save effect
            </button>
          )}
        </div>
      )}
      {form === 'save' && (
        <SaveForm
          kind="effect"
          name={linked?.item.name ?? effectName(look)}
          needs={lookNeeds(look, leds)}
          save={save}
          close={() => open(null)}
        />
      )}
      {using && (
        <UseSaved key={from + ':' + using.id} item={using} leds={leds} close={() => open(null)} use={use} />
      )}
    </div>
  );
}

function UseSaved({
  item,
  leds,
  use,
  close,
}: {
  item: Effect;
  leds: number;
  use: (look: Look) => void;
  close: () => void;
}) {
  const [fit, refit] = useState(() => sameFit(leds));
  const version = item.versions.length,
    from = item.versions[version - 1]!;
  return (
    <div className="saveForm" role="group" aria-label={'Use ' + item.name}>
      {item.note && <p>{item.note}</p>}
      <FitControls look={from.look} from={from.leds} fit={fit} change={refit} />
      <div className="inline">
        <button className="soft" onClick={close}>
          Cancel
        </button>
        <button
          className="active"
          onClick={() =>
            use({ ...structuredClone(fitLook(from.look, from.leds, fit)), saved: { id: item.id, version, fit } })
          }
        >
          Use {item.name}
        </button>
      </div>
    </div>
  );
}

/** Shows both answers in real numbers, so nobody has to work out what a choice does. */
export function FitControls({
  look,
  from,
  fit,
  change,
}: {
  look: Look;
  from: number;
  fit: LookFit;
  change: (fit: LookFit) => void;
}) {
  const asks = fitChoices(look);
  const differs = fit.leds !== from;
  const said = (patch: Partial<LookFit>) => describeFit(fitLook(look, from, { ...fit, ...patch }), fit.leds);
  const flips = !!look.custom || !!EFFECTS[look.effect]?.params.includes('reverse');
  const ends = look.custom?.motion;
  return (
    <div className="fitControls">
      {differs && (asks.lap || asks.sizes) && (
        <p>
          Saved on {plural(from, 'light')}. This has {fit.leds}.
        </p>
      )}
      {differs && asks.lap && (
        <label>
          Speed
          <select
            aria-label="Fit speed"
            value={fit.lap}
            onChange={(e) => change({ ...fit, lap: e.target.value as LookFit['lap'] })}
          >
            <option value="time">Keep the lap time: {said({ lap: 'time' }).lap}</option>
            <option value="step">Keep the pace: {said({ lap: 'step' }).lap}</option>
          </select>
        </label>
      )}
      {differs && asks.sizes && (
        <label>
          {ends ? 'Head and trail' : 'Pattern'}
          <select
            aria-label="Fit length"
            value={fit.sizes}
            onChange={(e) => change({ ...fit, sizes: e.target.value as LookFit['sizes'] })}
          >
            <option value="keep">Keep it: {said({ sizes: 'keep' }).sizes}</option>
            <option value="scale">Scale it: {said({ sizes: 'scale' }).sizes}</option>
          </select>
        </label>
      )}
      {ends && (
        <label>
          At the end of these lights
          <select
            aria-label="Fit ending"
            value={(fit.closed ?? ends.closed) ? 'wrap' : 'open'}
            onChange={(e) => {
              const closed = e.target.value === 'wrap';
              const { closed: _, ...rest } = fit;
              change(closed === ends.closed ? rest : { ...rest, closed });
            }}
          >
            <option value="wrap">The trail wraps to the start</option>
            <option value="open">The first pass starts without a trail</option>
          </select>
        </label>
      )}
      {flips && (
        <label className="check">
          <input
            type="checkbox"
            checked={!!fit.flip}
            onChange={(e) => {
              const { flip: _, ...rest } = fit;
              change(e.target.checked ? { ...rest, flip: true } : rest);
            }}
          />
          Start from the other end
        </label>
      )}
    </div>
  );
}

/** Saves a clip's parts, layers and blend together. */
export function SaveLayered({ clip, leds }: { clip: Clip; leds: number }) {
  const [open, toggle] = useState(false);
  const step = layeredStep(clip);
  const base = looksIn(clip);
  if (!(clip.segments || clip.layers || clip.blend) || !base.every(canSave)) return null;
  if (!open)
    return (
      <button className="soft wide" onClick={() => toggle(true)}>
        <BookmarkPlus />
        Save all {clip.segments ? 'parts' : 'layers'} as one effect
      </button>
    );
  return (
    <SaveForm
      kind="layered"
      name=""
      needs={layeredNeeds(step, leds)}
      close={() => toggle(false)}
      save={(name, note) => {
        const item: NewSaved = { kind: 'layered', name, note, version: { leds, step } };
        if (!attempt(() => edit('Save ' + name.trim(), (d) => void store(d, item)))) return;
        toggle(false);
        toast('Saved ' + name.trim() + ' in this show');
      }}
    />
  );
}

/** Takes colors from the library, or saves the ones here. Placements stay with the effect. */
export function PaletteControls({
  color,
  change,
}: {
  color: CustomEffect['color'];
  change: (color: CustomEffect['color']) => void;
}) {
  const library = useEditor((s) => s.show.library);
  const drafting = useContext(Drafting);
  const [saving, save] = useState(false);
  const palettes = library?.filter((s) => s.kind === 'palette') ?? [];
  if (saving)
    return (
      <SaveForm
        kind="palette"
        name=""
        needs={[plural(color.stops.length, 'color') + ' in this order. Where they sit is saved with an effect.']}
        close={() => save(false)}
        save={(name, note) => {
          const item: NewSaved = { kind: 'palette', name, note, version: { colors: paletteOf(color) } };
          if (!attempt(() => edit('Save ' + name.trim(), (d) => void store(d, item)))) return;
          save(false);
          toast('Saved the ' + name.trim() + ' palette');
        }}
      />
    );
  if (drafting && !palettes.length) return null;
  return (
    <div className="inline paletteControls">
      {palettes.length > 0 && (
        <select
          aria-label="Use a palette"
          value=""
          onChange={(e) => {
            const item = palettes.find((s) => s.id === e.target.value);
            if (item?.kind === 'palette') change(usePaletteColors(color, item.versions.at(-1)!.colors));
          }}
        >
          <option value="">Use a palette…</option>
          {palettes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      {!drafting && (
        <button className="soft" onClick={() => save(true)}>
          <BookmarkPlus />
          Save colors
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------ choosing parts on another prop

export const buildOf = (profile: HardwareProfile): Build => ({
  leds: profile.ledCount,
  parts: profile.design?.parts ?? [],
});
export interface Mapping {
  roles: (Role | null)[];
  choice: Pick<LookFit, 'lap' | 'sizes'>;
  lights: Record<string, LightRange[]>;
}
export const startMapping = (step: SequenceStep, build: Build): Mapping => ({
  roles: suggestRoles(step, build),
  choice: { lap: 'time', sizes: 'keep' },
  lights: {},
});
export const mapped = ({ roles }: Mapping) => roles.every((r) => r !== null);
export const applyMapping = (steps: SequenceStep[], leds: number, build: Build, m: Mapping) =>
  retarget(steps, leds, build, m.roles, m.choice, m.lights);

export function PartMap({
  steps,
  leds,
  build,
  value,
  change,
}: {
  steps: SequenceStep[];
  leds: number;
  build: Build;
  value: Mapping;
  change: (next: Mapping) => void;
}) {
  const parts = steps[0]!.segments ?? [];
  const targets = rolesFor(steps[0]!, build).length
    ? build.parts.length > 1
      ? build.parts
      : [{ name: 'Whole strip', leds: build.leds }]
    : [];
  const { layers, unused } = applyMapping(steps, leds, build, value);
  const looks = steps.flatMap((s) => [...looksIn(s), ...(s.layers ?? [])]);
  const resized = targets.length
    ? value.roles.some((r, t) => r && r.from !== null && parts[r.from]!.leds !== targets[t]!.leds)
    : leds !== build.leds;
  const role = (t: number, next: Role | null) =>
    change({ ...value, roles: value.roles.map((r, i) => (i === t ? next : r)) });
  return (
    <div className="roleMap">
      {targets.length === 1 && parts.some((p) => p.later) && (
        <p className="warning">
          This prop has one part, so only the look each part starts with carries over. Later looks are left out.
        </p>
      )}
      {targets.map((p, t) => {
        const r = value.roles[t] ?? null;
        return (
          <div key={t} className="roleRow">
            <label>
              {p.name} · {plural(p.leds, 'light')}
              <select
                aria-label={'Plays on ' + p.name}
                aria-invalid={!r}
                value={r ? (r.from ?? 'dark') : ''}
                onChange={(e) =>
                  role(
                    t,
                    e.target.value === '' ? null : { from: e.target.value === 'dark' ? null : +e.target.value },
                  )
                }
              >
                <option value="">Choose…</option>
                {parts.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name} · {plural(s.leds, 'light')}
                  </option>
                ))}
                <option value="dark">Stays dark</option>
              </select>
            </label>
            {r && r.from !== null && (
              <label className="check">
                <input
                  type="checkbox"
                  aria-label={'Turn ' + p.name + ' around'}
                  checked={!!r.flip}
                  onChange={(e) => role(t, { from: r.from, ...(e.target.checked && { flip: true }) })}
                />
                Other end
              </label>
            )}
          </div>
        );
      })}
      {resized && looks.some((l) => fitChoices(l).lap) && (
        <label>
          Speed on a different count
          <select
            aria-label="Fit speed"
            value={value.choice.lap}
            onChange={(e) =>
              change({ ...value, choice: { ...value.choice, lap: e.target.value as LookFit['lap'] } })
            }
          >
            <option value="time">Keep each lap time</option>
            <option value="step">Keep the pace from light to light</option>
          </select>
        </label>
      )}
      {resized && looks.some((l) => fitChoices(l).sizes) && (
        <label>
          Trails and patterns
          <select
            aria-label="Fit length"
            value={value.choice.sizes}
            onChange={(e) =>
              change({ ...value, choice: { ...value.choice, sizes: e.target.value as LookFit['sizes'] } })
            }
          >
            <option value="keep">Keep the same number of lights</option>
            <option value="scale">Scale with the part</option>
          </select>
        </label>
      )}
      {layers.map((l) => {
        const key = layerKey(l.step, l.id);
        return (
          <div key={key}>
            <LightsInput
              label={
                l.name + (steps.length > 1 ? ' · step ' + (l.step + 1) : '') + ' · was ' + formatLights(l.before)
              }
              lights={l.after ?? []}
              leds={build.leds}
              empty="Left out"
              change={(lights) => {
                const { [key]: _, ...rest } = value.lights;
                // Blank goes back to the moved lights. It must not spread the layer over everything.
                change({ ...value, lights: lights.length ? { ...rest, [key]: lights } : rest });
              }}
            />
          </div>
        );
      })}
      {unused.length > 0 && mapped(value) && <p>Not used here: {unused.join(', ')}.</p>}
      {targets.length > 0 && (
        <small>Studio fills in parts with the same name. Check which end is light 1 on this prop.</small>
      )}
    </div>
  );
}

// ------------------------------------------------------------ details

export function swatches(item: SavedItem): string[] {
  const v = item.versions.at(-1)!;
  if ('colors' in v) return v.colors.map((c) => c.color);
  if ('step' in v) return (v.step.segments ?? [v.step]).map((p) => lightColor(p));
  return v.look.custom?.color.stops.map((s) => s.color) ?? [lightColor(v.look)];
}
/** The window around one saved item. */
export function SavedFrame({ name, close, children }: { name: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label={name}
      className="savedDialog"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="between title">
        <h2>{name}</h2>
        <Btn title="Close details" onClick={close}>
          <X />
        </Btn>
      </div>
      {children}
    </dialog>
  );
}
/** Where a drop asked for an effect. Without it, the playhead and the selected track decide. */
export interface Spot {
  trackId?: string;
  start?: number;
}
export function SavedDialog({ item, spot, close }: { item: SavedItem; spot?: Spot; close: () => void }) {
  const show = useEditor((s) => s.show);
  const [version, choose] = useState(item.versions.length);
  const [removing, remove] = useState(false);
  const at = Math.min(version, item.versions.length);
  const uses = item.kind === 'effect' ? usesOf(show, item.id) : [];
  const patch = (label: string, over: Partial<Pick<SavedItem, 'name' | 'note'>>) =>
    edit(
      label,
      (d) =>
        void Object.assign(
          d.library!.find((s) => s.id === item.id)!,
          over,
        ),
    );
  const current = item.versions[at - 1]!;
  const before = item.versions[at - 2];
  const needs =
    'step' in current
      ? layeredNeeds(current.step, current.leds)
      : 'look' in current
        ? lookNeeds(current.look, current.leds)
        : [];
  return (
    <SavedFrame name={item.name} close={close}>
      <div className="dialogBody">
        <div className="savedFields">
          <NameInput
            label="Name"
            value={item.name}
            onValue={(name) => {
              const other = savedNamed(show, item.kind, name);
              if (other && other.id !== item.id)
                toast('Another ' + kindNames[item.kind] + ' has that name', 'error');
              else
                edit('Rename ' + item.name, (d) =>
                  renameEffect(
                    d.library!.find((s) => s.id === item.id)!,
                    name,
                  ),
                );
            }}
          />
          <label>
            What to watch for
            <input
              aria-label="Saved note"
              placeholder="Optional"
              maxLength={240}
              defaultValue={item.note}
              onBlur={(e) => {
                if (e.target.value.trim() !== item.note) patch('Edit note', { note: e.target.value.trim() });
              }}
            />
          </label>
          {item.versions.length > 1 && (
            <label>
              Version
              <select aria-label="Version" value={at} onChange={(e) => choose(+e.target.value)}>
                {item.versions.map((_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                    {i + 1 === item.versions.length ? ' · newest' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {'look' in current && before && 'look' in before && (
          <p>
            Changed from version {at - 1}:{' '}
            {lookChanges(before.look, current.look).join(' · ') || 'nothing you can see'}
          </p>
        )}
        {'colors' in current ? (
          <ul className="paletteList">
            {current.colors.map((c, i) => (
              <li key={i}>
                <em style={{ background: c.color }} />
                {c.name || c.color.toUpperCase()}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <ul>
              {needs.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
            {uses.length > 0 && <Uses item={item} uses={uses} version={at} show={show} />}
            <PlaceSaved key={at} from="show" item={item} version={at} spot={spot} close={close} />
          </>
        )}
        {'colors' in current && <p>To use these, choose Use a palette in a custom effect’s color controls.</p>}
      </div>
      <div className="between seqFooter">
        {removing ? (
          <>
            <span>
              Remove {item.name} and {plural(item.versions.length, 'version')}?{' '}
              {uses.length > 0 &&
                (uses.length === 1 ? 'The placed copy' : 'All ' + uses.length + ' placed copies') + ' will stay.'}
            </span>
            <button className="soft" onClick={() => remove(false)}>
              Keep it
            </button>
            <button
              className="danger"
              onClick={() => {
                close();
                edit('Remove ' + item.name, (d) => removeSaved(d, item.id));
                toast('Removed ' + item.name + ' · Ctrl+Z to undo');
              }}
            >
              Remove
            </button>
          </>
        ) : (
          <>
            <span>Saved in this show. Placed copies stay independent.</span>
            {isEffect(item) && <KeepButton item={item} />}
            <Btn title={'Remove ' + item.name} onClick={() => remove(true)}>
              <Trash2 />
            </Btn>
          </>
        )}
      </div>
    </SavedFrame>
  );
}
/** Keeps an effect on this computer, or brings the kept copy up to date. */
function KeepButton({ item }: { item: Reusable }) {
  const kept = useMyEffects((s) => keptAs(s.items, item));
  return (
    <button className="soft" disabled={kept === 'same'} onClick={() => void keep(item)}>
      <Star />
      {kept === 'no' ? 'Keep in My effects' : kept === 'same' ? 'In My effects' : 'Update My effects'}
    </button>
  );
}

export function PlaceSaved({
  from,
  item,
  version,
  spot,
  close,
}: {
  from: EffectRef['from'];
  item: SavedItem;
  version: number;
  spot?: Spot;
  close: () => void;
}) {
  const show = useEditor((s) => s.show);
  const saved = item.versions[version - 1]!;
  const [trackId, target] = useState(() => spot?.trackId ?? targetTrackId() ?? '');
  const [start] = useState(() => spot?.start ?? snapBeat(beat()));
  const [length, resize] = useState('step' in saved ? saved.step.length : 8);
  const [replace, confirm] = useState(false);
  const profile = targetProfile(show, trackId);
  const [fit, refit] = useState<LookFit | null>(null);
  const [map, remap] = useState<{ profileId: string; value: Mapping } | null>(null);
  const build = profile && buildOf(profile);
  let steps: SequenceStep[] = [];
  let mapping: Mapping | null = null;
  let ready = !!build;
  // A choice belongs to the prop it was made for.
  const fitted = build && (fit?.leds === build.leds ? fit : sameFit(build.leds));
  if (build && fitted && 'look' in saved) {
    const link = { id: item.id, version, fit: fitted };
    steps = [{ ...fitLook(saved.look, saved.leds, fitted), length, saved: link }];
  } else if (build && 'step' in saved) {
    mapping = map?.profileId === profile.id ? map.value : startMapping(saved.step, build);
    ready = mapped(mapping);
    // The same prop keeps the look exactly, including what no choice could describe.
    const same = saved.leds === build.leds && fitsBuild(saved.step, build);
    if (same) mapping = null;
    ready ||= same;
    steps = same ? [saved.step] : applyMapping([saved.step], saved.leds, build, mapping!).steps;
    steps = steps.map((s) => ({ ...s, length }));
  }
  const key = JSON.stringify(steps);
  const plan = useMemo(
    () => (ready ? planSequence(show, steps, trackId, start, 1) : null),
    [show, key, trackId, start, ready],
  );
  const drawing = useMemo(() => steps, [key]);
  function place() {
    if (!plan?.clips || !isEffect(item)) return;
    const { clips, ids } = plan;
    const done = attempt(() =>
      edit('Place ' + item.name, (d) => {
        const link = linkFor(d, from, item, version);
        d.clips = clips;
        if ('look' in saved && from !== 'show')
          d.clips = clips.map((c) => {
            if (!ids.includes(c.id)) return c;
            const { saved: old, ...plain } = c;
            return link ? { ...plain, saved: { ...old!, ...link } } : plain;
          });
      }),
    );
    if (!done) return;
    close();
    select(plan.ids);
    seek(start);
    toast('Placed ' + item.name + ' · Ctrl+Z to undo');
  }
  return (
    <div className="placeSaved" role="group" aria-label="Place it">
      <h4>Place it</h4>
      {'look' in saved && (
        <p>This covers the whole prop. For one part, select its clip and choose Use a saved effect.</p>
      )}
      <div className="savedFields">
        <TargetTrack
          value={trackId}
          change={(id) => {
            target(id);
            confirm(false);
          }}
        />
        <div>
          Length
          <Num
            label="Placed length"
            min={0.125}
            max={100000}
            step={0.125}
            unit="beats"
            value={length}
            onValue={(v) => {
              resize(v);
              confirm(false);
            }}
          />
        </div>
      </div>
      {!build && <p className="warning">Choose a track whose props have hardware.</p>}
      {build && fitted && 'look' in saved && (
        <FitControls look={saved.look} from={saved.leds} fit={fitted} change={refit} />
      )}
      {build && mapping && 'step' in saved && (
        <PartMap
          steps={[saved.step]}
          leds={saved.leds}
          build={build}
          value={mapping}
          change={(value) => remap({ profileId: profile.id, value })}
        />
      )}
      {build && drawing.length > 0 && (
        <SequencePreview
          steps={drawing}
          tempo={show.tempo}
          start={start}
          leds={build.leds}
          selected={0}
          part={0}
          profile={profile}
        />
      )}
      {!ready && build && <p className="warning">Choose what plays on every part first.</p>}
      {plan?.error && <p className="warning">{plan.error}</p>}
      {!!plan?.overlaps && (
        <label className="check warning">
          <input type="checkbox" checked={replace} onChange={(e) => confirm(e.target.checked)} />
          Replace the overlapping portion of {plural(plan.overlaps, 'clip')} on this track
        </label>
      )}
      <button className="primary" disabled={!plan?.clips || (!!plan.overlaps && !replace)} onClick={place}>
        Place at {formatTime(tempoMapOf(show.tempo).beatToMs(start))}
        <ArrowRight />
      </button>
    </div>
  );
}

/** Where a copy is, in words. */
function whereIs(show: Show, { place }: Use) {
  const tm = tempoMapOf(show.tempo);
  const name = (step: SequenceStep | undefined) =>
    place.layer !== null
      ? ' · ' + (step?.layers?.find((l) => l.id === place.layer)?.name ?? 'layer')
      : place.part !== null
        ? ' · ' + step?.segments?.[place.part]?.name + (place.later === undefined ? '' : ', later look')
        : '';
  if (place.in === 'clip') {
    const clip = show.clips.find((c) => c.id === place.id)!;
    return (
      formatTime(tm.beatToMs(clip.start)) +
      ' · ' +
      show.tracks.find((t) => t.id === clip.trackId)?.name +
      name(clip)
    );
  }
  if (place.in === 'sequence') {
    const s = show.sequences!.find((s) => s.id === place.id)!;
    return s.name + ' sequence, step ' + (place.step + 1) + name(s.steps[place.step]);
  }
  const s = show.library!.find((s) => s.id === place.id)!;
  const step = s.kind === 'layered' ? s.versions[place.step]!.step : undefined;
  return s.name + ', version ' + (place.step + 1) + name(step);
}
function Uses({ item, uses, version, show }: { item: SavedItem; uses: Use[]; version: number; show: Show }) {
  const id = (u: Use) => JSON.stringify(u.place);
  const [chosen, choose] = useState<Record<string, boolean>>({});
  const [done, say] = useState('');
  const offered = uses.filter((u) => u.link.version !== version || u.changes.length);
  // Copies somebody edited, and other saved items, change only when picked.
  const on = (u: Use) => !u.locked && (chosen[id(u)] ?? (!u.changes.length && u.place.in === 'clip'));
  const picked = offered.filter(on);
  return (
    <div className="savedUses" role="group" aria-label="Where it is used">
      <h4>Used in {plural(uses.length, 'place')}</h4>
      <ul>
        {uses.map((u) => {
          const same = !offered.includes(u);
          return (
            <li key={id(u)}>
              <label className="check">
                {!same && (
                  <input
                    type="checkbox"
                    aria-label={'Update ' + whereIs(show, u)}
                    disabled={u.locked}
                    checked={on(u)}
                    onChange={(e) => choose({ ...chosen, [id(u)]: e.target.checked })}
                  />
                )}
                <span>
                  <b>{whereIs(show, u)}</b>
                  <small>
                    Version {u.link.version}
                    {u.locked && ' · track locked'}
                    {u.changes.length > 0 && ' · changed here: ' + u.changes.join(' · ')}
                  </small>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {picked.some((u) => u.changes.length > 0) && (
        <p className="warning">Updating a copy that was changed here replaces those changes.</p>
      )}
      {done && <p role="status">{done}</p>}
      {offered.length > 0 && (
        <button
          className="soft"
          disabled={!picked.length}
          onClick={() => {
            const count = plural(picked.length, 'use');
            if (
              attempt(() =>
                edit('Update ' + count + ' of ' + item.name, (d) =>
                  updateUses(
                    d,
                    item.id,
                    picked.map((u) => u.place),
                    version,
                  ),
                ),
              )
            ) {
              choose({});
              say('Updated ' + count + ' to version ' + version + '. Ctrl+Z takes it back.');
            }
          }}
        >
          Update {plural(picked.length, 'use')} to version {version}
        </button>
      )}
    </div>
  );
}

/** Compare looks offers each answer to a different light count as its own look. */
export function savedChoices(library: SavedItem[] | undefined, leds: number) {
  return (library ?? []).flatMap((item) => {
    if (item.kind !== 'effect') return [];
    const version = item.versions.length,
      { look, leds: from } = item.versions[version - 1]!;
    const make = (lap: LookFit['lap'], name: string) => {
      const fit: LookFit = { ...sameFit(leds), lap };
      const fitted = fitLook(look, from, fit);
      const clock = fitted.custom?.motion?.clock ?? fitted.custom?.color.clock;
      return {
        key: item.id + ':' + lap,
        name:
          name && clock
            ? item.name + ' · ' + +clock.value.toFixed(3) + '-' + clock.unit.slice(0, -1) + ' lap'
            : item.name,
        hint: name,
        look: { ...structuredClone(fitted), saved: { id: item.id, version, fit } } as Look,
      };
    };
    return from !== leds && fitChoices(look).lap
      ? [make('time', 'same lap time'), make('step', 'same pace')]
      : [make('time', '')];
  });
}
