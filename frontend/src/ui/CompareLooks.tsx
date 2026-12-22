import { Check, Copy, Trash2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { CUSTOM, customStarts, effectName, lightColor, startCustom, type CustomStart } from '../core/customEffect';
import { EFFECTS, paramsFor } from '../core/effects';
import { MAX_AI_LOOKS, describeLooks } from '../core/lookReply';
import {
  MAX_LOOKS,
  borrowable,
  excerpt,
  lookChanges,
  lookSupport,
  targetLook,
  withLook,
  type Look,
  type LookOption,
  type LookSupport,
  type LookTarget,
} from '../core/looks';
import type { Show } from '../core/model';
import { profileLights } from '../core/props';
import { buildFrameContext, litPerformers, propScene, type PropScene } from '../core/render';
import { formatTime, tempoMapOf } from '../core/tempo';
import type { Assistant } from '../platform/backend';
import { useAudio } from '../state/audio';
import { setPlaying } from '../state/commands';
import { addLooks, applyLook, changeLook, discardLook, optionsFor, restoreLook, useLooks } from '../state/looks';
import { toast, useEditor } from '../state/store';
import { AskLooks } from './AskLooks';
import { Btn } from './kit';
import { LightInspector } from './LightInspector';
import { PassageControls, passageRange, usePassage } from './Passage';
import { NameInput } from './planFields';
import { savedChoices } from './SavedLooks';
import { space, useSpace } from './session';
import { render, scenery } from './stadium';
import { StepControls } from './StepControls';
import './looks.css';

export function CompareLooks({ api }: { api?: Assistant }) {
  const target = useSpace((s) => s.compare);
  const ready = useEditor((s) => {
    const now = target && targetLook(s.show, target);
    return !!now && litPerformers(s.show, now.track.groupId).length > 0;
  });
  if (!target || !ready) return null;
  return (
    <Comparison
      key={target.clipId + target.part}
      target={target}
      api={api}
      close={() => space({ compare: null })}
    />
  );
}

interface Shown {
  /** Null is the look in the show. */
  option: LookOption | null;
  look: Look;
  show: Show;
  support: LookSupport;
}
const supportNames: Record<LookSupport['state'], string> = {
  fits: 'Fits the receiver',
  preview: 'Preview only',
  blocked: 'Does not fit',
};

function Comparison({ target, api, close }: { target: LookTarget; api?: Assistant; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const show = useEditor((s) => s.show);
  const options = useLooks((s) => optionsFor(s, target));
  const { clip, track, leds: partLeds, look: original } = targetLook(show, target)!;
  const tm = tempoMapOf(show.tempo);
  const span = useMemo(() => excerpt(show, clip, tm), [show, clip, tm]);
  const passage = usePassage(
    show.audio,
    () => {
      const { loop } = useEditor.getState();
      return loop.on
        ? passageRange(tm.beatToMs(loop.startBeat), tm.beatToMs(loop.endBeat))
        : passageRange(span.from, span.to);
    },
    Math.ceil(tm.beatToMs(show.lengthBeats)),
  );
  const { ms } = passage;
  const [picked, pick] = useState<string | null>(null);
  const [view, look] = useState<'Prop' | 'Field' | 'Lights'>('Prop');
  const [person, choose] = useState('');
  const [light, inspect] = useState<number | null>(null);
  const [error, fail] = useState('');
  const [discarded, remember] = useState<{ option: LookOption; index: number } | null>(null);
  useEffect(() => {
    const dialog = ref.current!;
    setPlaying(false);
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const card = ref.current!.querySelector('.lookCards [aria-pressed="true"]');
    card?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [picked]);

  // One built show per look. Editing one leaves the others’ results in place.
  const built = useRef(new WeakMap<object, Shown>());
  const base = useRef(show);
  if (base.current !== show) {
    built.current = new WeakMap();
    base.current = show;
  }
  const shown = [null, ...options].map((option) => shownFor(built, show, target, option, original));
  const current = shown.find((s) => s.option?.id === picked) ?? shown[0]!;
  const option = current.option;

  const people = litPerformers(show, track.groupId);
  const performer = people.find((p) => p.id === person) ?? people[0]!;
  const index = show.performers.indexOf(performer);
  const profile = show.profiles.find((p) => p.id === performer.profileId)!;
  const leds = partLeds ?? profile.ledCount;
  const fits = !clip.segments || clip.segments.reduce((n, p) => n + p.leds, 0) === profile.ledCount;
  const drawn = !!profile.design && fits;
  const points = useMemo(
    () => (profile.design ? profileLights(profile.design, profile.ledCount) : null),
    [profile],
  );
  const scenes = new Map(shown.map((s) => [s, propScene(buildFrameContext(s.show, tm, ms), index)!]));
  const saved = savedChoices(show.library, leds);
  const place = target.part ?? 'Whole strip';
  const full = options.length >= MAX_LOOKS;

  function run(action: () => void) {
    fail('');
    try {
      action();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const add = (name: string, look: Look, from: string | null = null) =>
    run(() => pick(addLooks(target, [{ name, look, from }])[0]!.id));
  function start(value: string) {
    const [kind, id] = value.split(':') as [string, string];
    if (kind === 'copy') return add(effectName(original), original);
    if (kind === 'saved') {
      const choice = saved.find((s) => s.key === value.slice(6))!;
      return add(choice.name, choice.look);
    }
    const color = lightColor(original, '#38ceff');
    if (kind === 'custom') {
      const custom = startCustom(id as CustomStart, color === '#000000' ? '#38ceff' : color);
      return add(custom.name, { effect: CUSTOM, params: {}, custom });
    }
    const params = paramsFor(id);
    if (params.color && color !== '#000000') params.color = color;
    add(EFFECTS[id]!.name, { effect: id, params });
  }
  function use() {
    run(() => {
      applyLook(target, option!);
      toast('Using look ' + option!.tag + ' · Ctrl+Z to undo');
      close();
    });
  }

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Compare looks"
      className="compareLooks"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="title between">
        <div>
          <h2>Compare looks</h2>
          <small>
            {place} · {track.name} · {formatTime(tm.beatToMs(clip.start))}–
            {formatTime(tm.beatToMs(clip.start + clip.length))}
          </small>
        </div>
        <Btn title="Close comparison" onClick={close}>
          <X />
        </Btn>
      </div>
      <div className="lookPanes">
        <div className="lookStage">
          <div className="lookCards" role="group" aria-label="Looks">
            {shown.map((s) => {
              const name = s.option ? s.option.name : effectName(s.look);
              const tag = s.option?.tag ?? 'Now';
              return (
                <button
                  key={s.option?.id ?? 'now'}
                  aria-label={tag + ' · ' + name}
                  aria-pressed={s === current}
                  onClick={() => pick(s.option?.id ?? null)}
                >
                  <PropView scene={scenes.get(s)!} points={points} cap={profile.brightnessCap} small />
                  <span>
                    <b>{tag}</b> {name}
                  </span>
                  <small className={'support ' + s.support.state}>{supportNames[s.support.state]}</small>
                  <small>
                    {place} · {formatTime(ms)}
                  </small>
                </button>
              );
            })}
          </div>
          <div className="between lookTools">
            <select
              aria-label="Add a look"
              value=""
              disabled={full}
              onChange={(e) => start(e.target.value)}
              title={full ? 'Discard a look to make room' : undefined}
            >
              <option value="">Add a look…</option>
              <option value="copy:">Copy of the look in the show</option>
              {saved.length > 0 && (
                <optgroup label="Saved looks">
                  {saved.map((s) => (
                    <option key={s.key} value={'saved:' + s.key}>
                      {s.name}
                      {s.hint && ' (' + s.hint + ')'}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Receivers can play">
                {Object.values(EFFECTS)
                  .filter((d) => d.kind === 'native')
                  .map((d) => (
                    <option key={d.id} value={'effect:' + d.id}>
                      {d.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Preview only">
                {Object.keys(customStarts).map((name) => (
                  <option key={name} value={'custom:' + name}>
                    {name}
                  </option>
                ))}
              </optgroup>
            </select>
            <div className="inline">
              {people.length > 1 && (
                <select aria-label="Prop to preview" value={performer.id} onChange={(e) => choose(e.target.value)}>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              )}
              <div className="seg" role="group" aria-label="View">
                {(['Prop', 'Field', 'Lights'] as const).map((name) => (
                  <button
                    key={name}
                    aria-pressed={view === name}
                    className={view === name ? 'active' : ''}
                    onClick={() => look(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="lookView">
            {view === 'Prop' && (
              <PropView scene={scenes.get(current)!} points={points} cap={profile.brightnessCap} />
            )}
            {view === 'Field' && <FieldView show={current.show} ms={ms} />}
            {view === 'Lights' && (
              <LightInspector
                scene={scenes.get(current)!}
                cap={profile.brightnessCap}
                light={light ?? targetLook(show, target)!.first}
                inspect={inspect}
                clipName={(id) => {
                  const c = current.show.clips.find((c) => c.id === id)!;
                  return id === clip.id ? 'this clip' : 'the clip at ' + formatTime(tm.beatToMs(c.start));
                }}
              />
            )}
          </div>
          <div className="proposalPreview">
            <PassageControls passage={passage} detail={(option?.tag ?? 'Now') + ' · ' + passage.sound} />
          </div>
        </div>
        <div className="lookSide">
          {!option ? (
            <>
              <h3>Now · {effectName(original)}</h3>
              <p>This is the look in the show. It stays as it is until you use another one.</p>
              <Support support={current.support} />
              <button className="soft" disabled={full} onClick={() => start('copy:')}>
                <Copy /> Make a copy to change
              </button>
              {!options.length && (
                <p>
                  Add two or three looks, then play the passage and switch between them. The music and the moment
                  stay the same.
                </p>
              )}
            </>
          ) : (
            <Selected
              key={option.id}
              option={option}
              support={current.support}
              others={shown.filter((s) => s !== current)}
              source={options.find((o) => o.tag === option.from)}
              original={original}
              leds={leds}
              drawn={drawn}
              exit={span.exit}
              length={clip.length}
              full={full}
              change={(patch) => changeLook(target, option.id, patch)}
              revise={() => add(option.name, option.look, option.tag)}
              discard={() => {
                remember({ option, index: options.indexOf(option) });
                discardLook(target, option.id);
                pick(null);
              }}
            />
          )}
          {api && (
            <AskLooks
              api={api}
              tag={option?.tag ?? null}
              room={Math.min(MAX_AI_LOOKS, MAX_LOOKS - options.length)}
              describe={() => ({
                ...describeLooks(show, target, profile, options, option, span, tm, useAudio.getState().peaks),
                room: Math.min(MAX_AI_LOOKS, MAX_LOOKS - options.length),
              })}
              add={(looks) => {
                if (!looks.length) return;
                pick(
                  addLooks(
                    target,
                    looks.map((l) => ({ ...l, from: option?.tag ?? null })),
                  )[0]!.id,
                );
              }}
            />
          )}
        </div>
      </div>
      <div className="lookFooter between">
        <span>
          {error ? (
            <span role="alert" className="error">
              {error}
            </span>
          ) : discarded ? (
            <>
              Discarded {discarded.option.tag}.{' '}
              <button
                onClick={() => {
                  restoreLook(target, discarded.option, discarded.index);
                  pick(discarded.option.id);
                  remember(null);
                }}
              >
                Bring it back
              </button>
            </>
          ) : (
            'Looks stay here until you close this show. To keep one, choose Save look.'
          )}
        </span>
        <button className="primary" disabled={!option || track.lock} onClick={use}>
          <Check /> {track.lock ? 'Track is locked' : option ? 'Use ' + option.tag : 'Use this look'}
        </button>
      </div>
    </dialog>
  );
}

function shownFor(
  built: MutableRefObject<WeakMap<object, Shown>>,
  show: Show,
  target: LookTarget,
  option: LookOption | null,
  original: Look,
): Shown {
  const look = option?.look ?? original;
  // The look in the show is read fresh each time, so the show stands for it.
  const key = option?.look ?? show;
  let made = built.current.get(key);
  if (!made) {
    const next = option ? withLook(show, target, look) : show;
    made = { option, look, show: next, support: lookSupport(next, target.clipId) };
    built.current.set(key, made);
  }
  return made.option === option ? made : { ...made, option };
}

function Support({ support: s }: { support: LookSupport }) {
  return (
    <div className="lookSupport" role="group" aria-label="Playback support">
      <b className={'support ' + s.state}>{supportNames[s.state]}</b>
      {s.reasons.length > 0 && (
        <details>
          <summary>
            Why · {s.reasons.length === 1 ? '1 reason' : s.reasons.length + ' reasons'} in this clip
          </summary>
          {s.reasons.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </details>
      )}
      <dl>
        <dt>{s.state === 'preview' ? 'Rest of the show' : 'Whole show'}</dt>
        <dd>
          {s.events} of {s.maxEvents} events · {s.keys} of {s.maxKeys.toLocaleString('en-US')} keys
        </dd>
        <dt>This clip</dt>
        <dd>
          {s.state === 'preview'
            ? 'Not counted. No receiver can play it.'
            : s.clipEvents + (s.clipEvents === 1 ? ' event' : ' events')}
        </dd>
      </dl>
      {s.elsewhere > 0 && (
        <p>
          {s.elsewhere === 1 ? 'Another problem' : s.elsewhere + ' other problems'} in the show will also stop the
          export.
        </p>
      )}
      <small>Checked against the receiver format, not on a real prop.</small>
    </div>
  );
}

function Selected({
  option,
  support,
  others,
  source,
  original,
  leds,
  drawn,
  exit,
  length,
  full,
  change,
  revise,
  discard,
}: {
  option: LookOption;
  support: LookSupport;
  others: Shown[];
  source?: LookOption;
  original: Look;
  leds: number;
  drawn: boolean;
  exit: boolean;
  length: number;
  full: boolean;
  change: (patch: Partial<Pick<LookOption, 'name' | 'note' | 'look'>>) => void;
  revise: () => void;
  discard: () => void;
}) {
  const [from, lend] = useState('');
  const lender = others.find((s) => (s.option?.id ?? 'now') === from);
  const details = lender ? borrowable(option.look, lender.look) : [];
  const changes = lookChanges(source?.look ?? original, option.look);
  return (
    <>
      <div className="between">
        <h3>
          {option.tag} · {option.name}
        </h3>
        <div className="inline">
          <button className="soft" disabled={full} onClick={revise} title={'Keeps ' + option.tag + ' as it is'}>
            <Copy /> Revise
          </button>
          <Btn title={'Discard ' + option.tag} onClick={discard}>
            <Trash2 />
          </Btn>
        </div>
      </div>
      <Support support={support} />
      <div className="lookDiff" role="group" aria-label="What changes">
        <b>{source ? 'Changed from ' + source.tag : 'Changed from the show'}</b>
        {changes.length ? (
          <ul>
            {changes.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        ) : (
          <p>Nothing yet.</p>
        )}
        <p>
          Timing, other parts, layers, blends and the hardware limit stay the same.
          {exit && ' The next clip fades from this look, so watch the ending too.'}
        </p>
      </div>
      <div className="lookFields">
        <NameInput label="Look name" value={option.name} onValue={(name) => change({ name })} />
        <label>
          What to watch for
          <input
            aria-label="What to watch for"
            placeholder="Optional"
            maxLength={240}
            defaultValue={option.note}
            onBlur={(e) => {
              if (e.target.value.trim() !== option.note) change({ note: e.target.value.trim() });
            }}
          />
        </label>
      </div>
      {others.length > 0 && (
        <div className="lookBorrow">
          <label>
            Take one detail from
            <select aria-label="Take one detail from" value={from} onChange={(e) => lend(e.target.value)}>
              <option value="">Choose a look…</option>
              {others.map((s) => (
                <option key={s.option?.id ?? 'now'} value={s.option?.id ?? 'now'}>
                  {s.option ? s.option.tag + ' · ' + s.option.name : 'Now · ' + effectName(s.look)}
                </option>
              ))}
            </select>
          </label>
          {lender && !details.length && <p>There is no single detail to take. Choose another look.</p>}
          {details.map((d) => (
            <button
              key={d.id}
              title={'Changes only this in ' + option.tag}
              onClick={() => change({ look: d.look })}
            >
              <b>{d.name}</b>
              <small>{d.changes.join(' · ')}</small>
            </button>
          ))}
        </div>
      )}
      <StepControls
        step={{ ...option.look, length }}
        leds={leds}
        drawn={drawn}
        hideDuration
        update={({ effect, params, keys, custom, saved }) =>
          change({ look: { effect, params, keys, custom, saved } })
        }
      />
    </>
  );
}

const css = (rgb: readonly number[], cap: number) =>
  'rgb(' + rgb.map((v) => Math.round((v * cap) / 255)).join(',') + ')';
/** The drawn prop, or its strip when nobody has drawn it. */
export function PropView({
  scene,
  points,
  cap,
  small = false,
}: {
  scene: PropScene;
  points: ({ x: number; y: number } | null)[] | null;
  cap: number;
  small?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, h] = small ? [260, 130] : [960, 480];
  // Runs every render, because the time or the look has always changed.
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    // Fill the frame with the prop, whatever shape it is.
    const spots = points?.flatMap((p) => (p ? [p] : [])) ?? [];
    const xs = spots.map((p) => p.x),
      ys = spots.map((p) => p.y);
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    const [wide, tall] = [Math.max(...xs) - left, Math.max(...ys) - top];
    const edge = small ? 9 : 28;
    const k = Math.min((w - 2 * edge) / Math.max(wide, 1), (h - 2 * edge) / Math.max(tall, 1));
    const x0 = (w - wide * k) / 2 - left * k,
      y0 = (h - tall * k) / 2 - top * k;
    for (let i = 0; i < scene.count; i++) {
      ctx.fillStyle = css(scene.color(i), cap);
      if (!points) {
        const pitch = w / scene.count;
        ctx.fillRect(i * pitch, h * 0.4, Math.max(1, pitch - (small ? 0 : 1)), h * 0.2);
        continue;
      }
      const p = points[i];
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(x0 + p.x * k, y0 + p.y * k, small ? 2.4 : 6, 0, Math.PI * 2);
      ctx.fill();
      if (small) continue;
      ctx.strokeStyle = '#3d465c';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });
  return (
    <canvas
      ref={canvas}
      className={small ? 'lookThumb' : 'lookProp'}
      width={w}
      height={h}
      aria-hidden={small || undefined}
      aria-label={small ? undefined : 'Prop preview'}
    />
  );
}
function FieldView({ show, ms }: { show: Show; ms: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    const lens = { camera: 'Stadium', w: cv.width, h: cv.height, zoom: 1, dx: 0, dy: 0, grid: true } as const;
    scenery(ctx, lens);
    render(ctx, lens, show, ms, false, [], false, true);
  }, [show, ms]);
  return <canvas ref={canvas} className="lookProp" width="960" height="560" aria-label="Field preview" />;
}
