import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Play, Save, Settings2, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import {
  effectInput,
  effectInstructions,
  type DesignedEffect,
  designerStep,
  designReply,
  parseEffect,
  type Clarification,
  type EffectPlacement,
} from '../core/aiEffect';
import { describeClock, levelPercent } from '../core/customEffect';
import { AccessError } from '../core/access';
import { effectDesign } from '../core/effectDesign';
import { newId } from '../core/ids';
import { layerModes } from '../core/layers';
import type { LayerView } from '../core/render';
import type { Show } from '../core/model';
import { fromDraft } from '../core/myEffects';
import type { Proposal } from '../core/proposals';
import { tempoMapOf } from '../core/tempo';
import type { Assistant } from '../platform/backend';
import { useAccess } from '../state/access';
import { designProfile, initialPlacement, type AppDesign } from '../state/appDesigns';
import { saveEdited } from '../state/myEffects';
import { toast } from '../state/store';
import { usedAI } from './AIHelp';
import { generationOptions, activeConfig, AISettings, providers, usageLabel } from './AISettings';
import { Drafting } from './drafting';
import { EffectConversation, type DesignTurn, type Version } from './EffectConversation';
import { EffectDesigner } from './EffectDesigner';
import { Btn, Num } from './kit';
import { LayerControls } from './Layers';
import { NameInput } from './planFields';
import { ProposalPreview } from './ProposalPreview';
import { SequencePreview } from './SequencePreview';
import { seek } from './session';
import { useReview } from './useReview';
import './assistant.css';
import './aiEffect.css';

const ember = effectDesign.parse({
  name: 'Ember Trail',
  color: {
    along: 'head',
    stops: [
      { at: 0, color: '#ffb536' },
      { at: 35, color: '#ff5c42' },
      { at: 100, color: '#9d52ff' },
    ],
  },
  motion: { head: 3, trail: 24, tail: 0, rest: 0, fade: 'slow' },
});
const currents: DesignedEffect = designReply(
  {
    name: 'Crosscurrents',
    design: {
      color: {
        clock: { value: 8, unit: 'counts' },
        loop: true,
        size: 41,
        stops: [
          { at: 0, color: '#10eedd' },
          { at: 25, color: '#90cfff' },
          { at: 50, color: '#000000' },
          { at: 100, color: '#000000' },
        ],
      },
    },
    layers: [
      {
        name: 'Blue and violet',
        mode: 'add',
        amount: 85,
        design: {
          color: {
            clock: { value: 8, unit: 'counts' },
            backward: true,
            loop: true,
            size: 41,
            stops: [
              { at: 0, color: '#003fff' },
              { at: 25, color: '#6000cc' },
              { at: 50, color: '#000000' },
              { at: 100, color: '#000000' },
            ],
          },
        },
      },
    ],
  },
  164,
).effect!;
const ideas = [
  {
    effect: currents,
    text: 'Send cyan and pale blue along the strip while blue and dark violet flow in the opposite direction on a separate layer. Repeat every eight counts.',
  },
  {
    effect: ember,
    text: 'An amber spark travels down the strip every four counts, leaving a violet trail that fades to black.',
  },
  {
    effect: effectDesign.parse({
      name: 'Ocean swell',
      color: {
        stops: [
          { at: 0, color: '#121b7f' },
          { at: 45, color: '#09cfde' },
          { at: 75, color: '#ecffff' },
        ],
        clock: { value: 8, unit: 'counts' },
        loop: true,
      },
      brightness: { low: 100, high: 255, clock: { value: 8, unit: 'counts' } },
    }),
    text: 'A smooth gradient of navy, turquoise and white rolls along the strip. Let it breathe every eight counts.',
  },
  {
    effect: effectDesign.parse({
      name: 'Gold pulse',
      color: { stops: [{ at: 0, color: '#ffb62d' }] },
      brightness: { low: 35, high: 255, clock: { value: 2, unit: 'counts' } },
    }),
    text: 'Pulse from dim amber to bright gold every two counts. Light the whole strip at once.',
  },
];

function Placement({
  show,
  value,
  change,
}: {
  show: Show;
  value: EffectPlacement;
  change: (next: EffectPlacement) => void;
}) {
  return (
    <div className="effectPlacement">
      <label>
        Target
        <select value={value.target} onChange={(e) => change({ ...value, target: e.target.value })}>
          <optgroup label="New top track for group">
            {show.groups.map((group) => (
              <option value={'group:' + group.id} key={group.id}>
                {group.name} · new track
              </option>
            ))}
          </optgroup>
          <optgroup label="Existing track">
            {show.tracks.map((track) => (
              <option value={'track:' + track.id} key={track.id} disabled={track.lock}>
                {track.name}
                {track.lock ? ' · locked' : ''}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div>
        Start beat
        <Num
          label="Start beat"
          value={value.start}
          step={0.125}
          max={show.lengthBeats}
          onValue={(start) => change({ ...value, start })}
        />
      </div>
      <div>
        Duration
        <Num
          label="Duration"
          unit="counts"
          value={value.length}
          step={0.125}
          min={0.125}
          max={show.lengthBeats}
          onValue={(length) => change({ ...value, length })}
        />
      </div>
    </div>
  );
}

export default function AIEffectDesigner({
  api,
  external,
  close,
}: ({ api: Assistant; external?: never } | { api?: never; external: AppDesign }) & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const session = useReview({ kind: 'effect' }, ref);
  const { base } = session;
  const connected = useAccess(
    (s) => s.sharing.drafts && s.clients.some((c) => c.connection === external?.connection),
  );
  const playback = useAccess((s) => s.sharing.playback);
  const [config, configure] = useState(() => {
    if (external) return null;
    const selected = activeConfig();
    return selected?.provider === 'ollama' ? null : selected;
  });
  const [settings, setup] = useState(false);
  const [versions, setVersions] = useState<Version[]>(() =>
    external ? [{ effect: external.first.effect, remote: external.first.id }] : [],
  );
  const [turns, history] = useState<DesignTurn[]>(() =>
    external ? [{ request: '', message: external.first.message, suggestions: [], version: 0 }] : [],
  );
  const [clarifications, clarify] = useState<Clarification[]>([]);
  const [partial, stream] = useState<string | null>(null);
  const [requestError, report] = useState('');
  const [comparing, compare] = useState(false);
  const [example, showExample] = useState<DesignedEffect>(ember);
  const [index, select] = useState(external ? 0 : -1);
  const [prompt, write] = useState('');
  const [editing, edit] = useState<DesignedEffect | null>(null);
  const [view, look] = useState<LayerView | null>(null);
  const [placement, place] = useState(() => external?.placement ?? initialPlacement(base));
  const [proposal, review] = useState<Proposal>();
  const [saved, setSaved] = useState<Set<DesignedEffect>>(new Set());
  const [saving, setSaving] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [discard, confirmDiscard] = useState(false);
  const version = versions[index];
  const effect: DesignedEffect = editing ?? version?.effect ?? example;
  const { target, start, length } = placement;
  const profile = designProfile(base, target);
  const leds = profile?.ledCount ?? 164;
  const steps = useMemo(() => [designerStep(effect, length)], [effect, length]);
  const previous = version?.parent === undefined ? undefined : versions[version.parent];
  const comparison = useMemo(
    () =>
      comparing && !editing && previous
        ? {
            caption: 'Previous · V' + (version!.parent! + 1),
            steps: [designerStep(previous.effect, length)],
          }
        : undefined,
    [comparing, editing, previous, length, version],
  );
  const provider = providers.find((p) => p.id === config?.provider);
  const options = config ? generationOptions(config) : {};
  const locked = busy || saving;
  const tm = tempoMapOf(base.tempo);

  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => {
      el.close();
      void api?.AICancel().catch(() => {});
    };
  }, [api]);

  function cancel() {
    session.cancelRequest();
    wait(false);
    void api?.AICancel().catch(() => {});
  }

  function leave() {
    if (saving) return;
    if (settings) return setup(false);
    if (proposal) return back();
    if (busy || editing || versions.some((v) => !saved.has(v.effect))) return confirmDiscard(true);
    close();
  }

  function choose(next: number) {
    select(next);
    clarify([]);
    compare(false);
    edit(null);
    fail('');
    report('');
    if (next === -1 || clarifications.length > 0) write('');
  }

  function add(next: DesignedEffect, turn: DesignTurn, parent = version ? index : undefined, remote?: string) {
    setVersions([...versions, { effect: next, parent, remote }]);
    history([...turns, { ...turn, version: versions.length }]);
    choose(versions.length);
    write('');
  }

  useLayoutEffect(() => {
    if (!external) return;
    external.placement = placement;
    if (!connected || locked || editing || proposal || discard) return;
    external.receive = (next, parent) => {
      const from = versions.findIndex((v) => v.remote === parent);
      if (from < 0 || ref.current?.querySelector('input:focus, select:focus'))
        throw new AccessError('window_busy', 'Wait for the user to finish editing the effect.');
      add(next.effect, { request: '', message: next.message, suggestions: [] }, from, next.id);
      return versions.length + 1;
    };
    return () => {
      external.receive = undefined;
    };
  });

  async function generate() {
    const request = prompt.trim();
    if (!api || !config || !request || locked) return;
    let ticket: symbol;
    try {
      ticket = session.beginRequest();
    } catch (e) {
      return report((e as Error).message);
    }
    fail('');
    report('');
    stream(null);
    wait(true);
    usedAI('studio');
    try {
      const input = effectInput(request, leds, length, version?.effect, clarifications);
      const answer = api.design
        ? await api.design(
            config.provider,
            config.model,
            effectInstructions,
            input,
            (message) => {
              if (session.isPending(ticket)) stream(message);
            },
            options,
          )
        : await api.AIRequest(config.provider, config.model, effectInstructions, input, false, undefined, options);
      if (!session.isPending(ticket)) return;
      const { effect: next, message, suggestions } = parseEffect(answer.text, leds, version?.effect);
      const turn = { request, message, suggestions, usage: usageLabel(config, answer), model: config.model };
      if (next) add(next, turn);
      else {
        history([...turns, turn]);
        clarify([...clarifications, { request, question: message }]);
        write('');
      }
    } catch (e) {
      if (session.isPending(ticket)) report((e as Error).message);
    } finally {
      if (session.isPending(ticket)) {
        session.cancelRequest();
        wait(false);
      }
    }
  }

  async function save() {
    setSaving(true);
    const problem = await saveEdited(() =>
      fromDraft({
        id: newId('saved'),
        isNew: true,
        name: effect.name,
        leds,
        note: '',
        step: steps[0]!,
      }),
    );
    setSaving(false);
    if (problem) return fail(problem);
    fail('');
    setSaved(new Set(saved).add(effect));
    toast('Saved ' + effect.name + ' in My effects');
  }

  function preview() {
    fail('');
    try {
      review(session.effect(effect, placement));
    } catch (e) {
      fail((e as Error).message);
    }
  }

  function back() {
    session.discard();
    review(undefined);
    fail('');
  }

  function apply() {
    if (!proposal) return;
    try {
      if (!session.apply(proposal)) return;
      seek(start);
      toast('Placed ' + effect.name + ' · Ctrl+Z to undo');
      close();
    } catch (e) {
      fail((e as Error).message);
    }
  }

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="AI effect designer"
      className="aiDialog effectLab"
      onCancel={(e) => {
        e.preventDefault();
        if (discard) confirmDiscard(false);
        else leave();
      }}
    >
      <div className="title between">
        <div className="inline">
          <Sparkles className="aiStar" />
          <h2>AI effect designer</h2>
        </div>
        <div className="inline">
          {!proposal && !editing && !settings && provider && config && (
            <button
              className="soft"
              title={
                'AI settings · ' +
                (options.reasoning || 'Provider default') +
                ' reasoning · ' +
                options.maxTokens +
                ' tokens'
              }
              disabled={locked || discard}
              onClick={() => setup(true)}
            >
              <Settings2 /> <span>{provider.name + ' · ' + config.model}</span>
            </button>
          )}
          <Btn
            title={settings || proposal ? 'Back to designer' : 'Close designer'}
            disabled={saving}
            onClick={leave}
          >
            {settings || proposal ? <ArrowLeft /> : <X />}
          </Btn>
        </div>
      </div>
      {proposal ? (
        <div className="labReview">
          <ProposalPreview
            base={base}
            proposal={proposal}
            play={{
              startMs: tm.beatToMs(start),
              endMs: tm.beatToMs(start + length),
              camera: 'Strips',
            }}
          />
          <div className="labSummary">
            <h3>{effect.name}</h3>
            {proposal.changes.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            {proposal.warnings.map((line, i) => (
              <p className="warning" key={i}>
                {line}
              </p>
            ))}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="between">
              <button className="soft" onClick={back}>
                Back to design
              </button>
              <button className="primary" onClick={apply}>
                <Check /> Apply changes
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="labBody" {...(discard && { inert: '' })}>
          <div className={settings || editing ? 'labWork' : 'labConversation'}>
            {settings && api ? (
              <>
                <h3>API settings</h3>
                <p>Studio chat and the effect designer share these settings.</p>
                <AISettings
                  api={api}
                  config={config}
                  cloudOnly
                  done={(next) => {
                    configure(next);
                    setup(false);
                    fail('');
                  }}
                />
              </>
            ) : editing ? (
              <>
                <div className="between labTools">
                  <button onClick={() => edit(null)}>Cancel</button>
                  <button
                    className="primary"
                    onClick={() =>
                      add(editing, {
                        request: '',
                        message: 'Manual adjustments saved as a new version.',
                        suggestions: [],
                      })
                    }
                  >
                    Keep version
                  </button>
                </div>
                <Drafting.Provider value="parts">
                  <div className="stepOverlays">
                    <LayerControls
                      customOnly
                      step={steps[0]!}
                      leds={leds}
                      parts={profile?.design?.parts ?? []}
                      drawn={!!profile?.design}
                      clipId="step0"
                      view={view}
                      look={look}
                      change={(layers) => edit({ ...editing, layers })}
                    />
                  </div>
                </Drafting.Provider>
                <h3>Base effect</h3>
                <Drafting.Provider value="whole">
                  <EffectDesigner
                    effect={steps[0]!.custom!}
                    leds={leds}
                    drawn={!!profile?.design}
                    change={(next) => edit({ ...next, name: editing.name, layers: editing.layers })}
                  />
                </Drafting.Provider>
              </>
            ) : (
              <EffectConversation
                external={external && { app: external.app, connected }}
                turns={turns}
                versions={versions}
                index={index}
                choose={choose}
                model={config?.model}
                provider={provider?.name}
                busy={busy}
                locked={locked}
                partial={partial}
                error={requestError}
                prompt={prompt}
                write={write}
                generate={generate}
                cancel={cancel}
                setup={() => setup(true)}
                answering={clarifications.length > 0}
              >
                <div className="labIdeas">
                  {ideas.map((idea) => (
                    <button
                      className="soft"
                      key={idea.effect.name}
                      disabled={locked}
                      onClick={() => {
                        showExample(idea.effect);
                        write(idea.text);
                        fail('');
                        report('');
                      }}
                    >
                      {idea.effect.name}
                    </button>
                  ))}
                </div>
              </EffectConversation>
            )}
          </div>
          <div key={index} className="labStage">
            <div className="labPreview">
              <div className="between">
                <h3>
                  {editing ? 'Fine-tune effect' : version ? 'Version ' + (index + 1) : 'Example · ' + example.name}
                </h3>
                {!editing && (
                  <button
                    className="soft"
                    disabled={locked || settings}
                    onClick={() => {
                      look(null);
                      edit(effect);
                      fail('');
                    }}
                  >
                    <SlidersHorizontal /> Fine-tune
                  </button>
                )}
              </div>
              {previous && !editing && !settings && (
                <div className="inline labCompare">
                  <button
                    className={comparing ? 'active' : 'soft'}
                    aria-pressed={comparing}
                    disabled={locked}
                    onClick={() => compare(!comparing)}
                  >
                    {comparing ? 'End comparison' : 'Compare with V' + (version!.parent! + 1)}
                  </button>
                  <button disabled={locked} onClick={() => choose(version!.parent!)}>
                    Restore V{version!.parent! + 1}
                  </button>
                </div>
              )}
              <SequencePreview
                view={editing ? view : null}
                comparison={comparison}
                steps={steps}
                tempo={base.tempo}
                start={start}
                leds={leds}
                profile={profile}
                selected={0}
                part={0}
                autoPlay={!external || (connected && playback)}
              />
              <div className="labPalette">
                {effect.color.stops.map((s) => (
                  <span key={s.at} title={s.color + ' at ' + s.at + '%'} style={{ background: s.color }} />
                ))}
              </div>
              <p>
                {effect.layers?.length ? 'Base · ' : ''}
                {effect.motion
                  ? describeClock(effect.motion.clock) + ' per lap · ' + effect.motion.trail + ' trailing LEDs'
                  : effect.color.clock && effect.color.along === 'path'
                    ? (effect.color.backward ? 'Toward start' : 'Toward end') +
                      ' every ' +
                      describeClock(effect.color.clock)
                    : 'Whole strip'}
                {' · '}
                {effect.brightness.clock && levelPercent(effect.brightness.low) + '–'}
                {levelPercent(effect.brightness.high)}% brightness
                {effect.brightness.clock && ' · Pulse every ' + describeClock(effect.brightness.clock)}
              </p>
              {effect.layers?.map((l) => (
                <div className="labLayer" key={l.id}>
                  <div className="labPalette">
                    {l.custom!.color.stops.map((s) => (
                      <span key={s.at} style={{ background: s.color }} title={s.color} />
                    ))}
                  </div>
                  <small>
                    {l.name} ·{' '}
                    {l.off
                      ? 'Disabled'
                      : layerModes[l.mode].name + (l.mode === 'replace' ? '' : ' ' + l.amount + '%')}
                    {l.custom!.motion
                      ? l.custom!.motion.reverse
                        ? ' · Reverse travel'
                        : ' · Forward travel'
                      : l.custom!.color.clock && l.custom!.color.along === 'path'
                        ? l.custom!.color.backward
                          ? ' · Toward start'
                          : ' · Toward end'
                        : ''}
                  </small>
                </div>
              ))}
            </div>
            {!editing && !settings && (
              <fieldset disabled={locked} className="labActions">
                {version && (
                  <NameInput
                    label="Effect name"
                    value={effect.name}
                    onValue={(name) => {
                      setVersions(
                        versions.map((v, i) => (i === index ? { ...v, effect: { ...effect, name } } : v)),
                      );
                      fail('');
                    }}
                  />
                )}
                <Placement
                  show={base}
                  value={placement}
                  change={(next) => {
                    place(next);
                    fail('');
                  }}
                />
                <p>
                  {target.startsWith('group:')
                    ? 'A new top track covers this group during the selected counts.'
                    : 'Placement replaces overlapping lighting on this track.'}
                </p>
                {error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )}
                <div className="between">
                  <button className="soft" disabled={saved.has(effect)} onClick={save}>
                    <Save /> {saved.has(effect) ? 'Saved in My effects' : 'Save to My effects'}
                  </button>
                  <button className="primary" onClick={preview}>
                    <Play /> Preview in show
                  </button>
                </div>
              </fieldset>
            )}
          </div>
        </div>
      )}
      {discard && (
        <div className="between labDiscard">
          <span>Close the designer and discard unsaved versions?</span>
          <div className="inline">
            <button className="soft" autoFocus onClick={() => confirmDiscard(false)}>
              Keep designing
            </button>
            <button className="danger" onClick={close}>
              Discard
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
