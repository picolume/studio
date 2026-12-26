import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Play, Save, Settings2, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { effectInput, effectInstructions, parseEffect, type EffectPlacement } from '../core/aiEffect';
import { CUSTOM, customChanges, describeClock, levelPercent } from '../core/customEffect';
import { effectDesign } from '../core/effectDesign';
import { newId } from '../core/ids';
import type { CustomEffect, Show } from '../core/model';
import { fromDraft } from '../core/myEffects';
import type { Proposal } from '../core/proposals';
import { groupProfile, targetProfile } from '../core/sequenceStart';
import { tempoMapOf } from '../core/tempo';
import type { Assistant } from '../platform/backend';
import { targetTrackId } from '../state/commands';
import { saveEdited } from '../state/myEffects';
import { toast } from '../state/store';
import { usedAI } from './AIHelp';
import { activeConfig, AISettings, providers, usageLabel } from './AISettings';
import { Drafting } from './drafting';
import { EffectDesigner } from './EffectDesigner';
import { Btn, Num } from './kit';
import { NameInput } from './planFields';
import { ProposalPreview } from './ProposalPreview';
import { SequencePreview } from './SequencePreview';
import { beat, seek } from './session';
import { useReview } from './useReview';
import './assistant.css';
import './aiEffect.css';

interface Version {
  effect: CustomEffect;
  request: string;
  usage?: string;
  parent?: number;
}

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
const ideas = [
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

function initialPlacement(show: Show): EffectPlacement {
  const start = +beat().toFixed(3);
  const trackId = targetTrackId();
  const track = show.tracks.find((t) => t.id === trackId) ?? show.tracks[0];
  const group = track?.groupId ?? show.groups[0]?.id;
  return {
    target: group ? 'group:' + group : '',
    start,
    length: Math.max(0.125, Math.min(8, show.lengthBeats - start)),
  };
}

function Elapsed() {
  const [seconds, update] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => update((n) => n + 1), 1000);
    return () => clearInterval(interval);
  }, []);
  return <span role="status">Designing… {seconds}s</span>;
}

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

export default function AIEffectDesigner({ api, close }: { api: Assistant; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const session = useReview({ kind: 'effect' }, ref);
  const { base } = session;
  const [config, configure] = useState(() => {
    const selected = activeConfig();
    return selected?.provider === 'ollama' ? null : selected;
  });
  const [settings, setup] = useState(false);
  const [versions, setVersions] = useState<Version[]>([]);
  const [example, showExample] = useState(ember);
  const [index, select] = useState(-1);
  const [prompt, write] = useState('');
  const [editing, edit] = useState<CustomEffect | null>(null);
  const [placement, place] = useState(() => initialPlacement(base));
  const [proposal, review] = useState<Proposal>();
  const [saved, setSaved] = useState<Set<CustomEffect>>(new Set());
  const [saving, setSaving] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [discard, confirmDiscard] = useState(false);
  const version = versions[index];
  const effect = editing ?? version?.effect ?? example;
  const { target, start, length } = placement;
  const profile = target.startsWith('group:')
    ? groupProfile(base, target.slice(6))
    : targetProfile(base, target.slice(6));
  const leds = profile?.ledCount ?? 164;
  const steps = useMemo(() => [{ effect: CUSTOM, custom: effect, length, params: {} }], [effect, length]);
  const provider = providers.find((p) => p.id === config?.provider);
  const locked = busy || saving;
  const tm = tempoMapOf(base.tempo);

  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => {
      el.close();
      void api.AICancel().catch(() => {});
    };
  }, [api]);

  function cancel() {
    session.cancelRequest();
    wait(false);
    void api.AICancel().catch(() => {});
  }

  function leave() {
    if (saving) return;
    if (settings) return setup(false);
    if (proposal) return back();
    if (busy || editing || versions.some((v) => !saved.has(v.effect))) return confirmDiscard(true);
    close();
  }

  function add(next: CustomEffect, request: string, usage?: string) {
    setVersions([...versions, { effect: next, request, usage, parent: version ? index : undefined }]);
    select(versions.length);
    edit(null);
    fail('');
  }

  async function generate() {
    const request = prompt.trim();
    if (!config || !request || locked) return;
    let ticket: symbol;
    try {
      ticket = session.beginRequest();
    } catch (e) {
      return fail((e as Error).message);
    }
    fail('');
    wait(true);
    usedAI('studio');
    try {
      const input = effectInput(request, leds, length, version?.effect);
      const answer = await api.AIRequest(config.provider, config.model, effectInstructions, input, false);
      if (!session.isPending(ticket)) return;
      add(parseEffect(answer.text), request, usageLabel(config, answer));
      write('');
    } catch (e) {
      if (session.isPending(ticket)) fail((e as Error).message);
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

  const previous = version?.parent === undefined ? undefined : versions[version.parent];
  const changes = previous ? customChanges(previous.effect, effect) : [];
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
            <button className="soft" disabled={locked || discard} onClick={() => setup(true)}>
              <Settings2 /> {provider.name + ' · ' + config.model}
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
          <div className="labWork">
            {settings ? (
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
                  <button className="primary" onClick={() => add(editing, 'Manual adjustments')}>
                    Keep version
                  </button>
                </div>
                <Drafting.Provider value="whole">
                  <EffectDesigner
                    effect={editing}
                    leds={leds}
                    drawn={!!profile?.design}
                    change={(next) => edit({ ...next, name: editing.name })}
                  />
                </Drafting.Provider>
              </>
            ) : (
              <>
                <h3>{version ? 'Revise this version' : 'Describe your effect'}</h3>
                <textarea
                  aria-label="Effect description"
                  maxLength={4000}
                  disabled={locked}
                  placeholder={
                    version
                      ? 'Shorten the trail and keep the colors…'
                      : 'Describe the colors, movement and timing…'
                  }
                  value={prompt}
                  onChange={(e) => write(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void generate();
                    }
                  }}
                />
                {!version && (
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
                        }}
                      >
                        {idea.effect.name}
                      </button>
                    ))}
                  </div>
                )}
                <p className="labPrivacy">
                  {provider ? provider.name + ' receives' : 'Your API provider receives'} your description, LED
                  count, duration and the selected effect when revising. Each request may incur a charge.
                </p>
                {busy ? (
                  <div className="between">
                    <Elapsed />
                    <button className="soft" onClick={cancel}>
                      Cancel request
                    </button>
                  </div>
                ) : config ? (
                  <button className="primary wide" disabled={saving || !prompt.trim()} onClick={generate}>
                    <Sparkles /> {version ? 'Generate revision' : 'Generate effect'}
                  </button>
                ) : (
                  <button className="primary wide" onClick={() => setup(true)}>
                    Choose an API provider
                  </button>
                )}
                {versions.length > 0 && (
                  <div className="labVersions">
                    <div className="between">
                      <h4>Versions</h4>
                      <button
                        disabled={locked}
                        onClick={() => {
                          select(-1);
                          fail('');
                          write('');
                        }}
                      >
                        Start fresh
                      </button>
                    </div>
                    {versions
                      .map((v, i) => (
                        <button
                          key={i}
                          disabled={locked}
                          aria-pressed={i === index}
                          className={i === index ? 'active' : ''}
                          onClick={() => {
                            select(i);
                            fail('');
                          }}
                        >
                          <b>
                            V{i + 1} · {v.effect.name}
                          </b>
                          <span>{v.request}</span>
                          {v.usage && <small>{v.usage}</small>}
                        </button>
                      ))
                      .reverse()}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="labStage">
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
                      edit(effect);
                      fail('');
                    }}
                  >
                    <SlidersHorizontal /> Fine-tune
                  </button>
                )}
              </div>
              <SequencePreview
                key={index}
                steps={steps}
                tempo={base.tempo}
                start={start}
                leds={leds}
                profile={profile}
                selected={0}
                part={0}
                autoPlay
              />
              <div className="labPalette">
                {effect.color.stops.map((s) => (
                  <span key={s.at} title={s.color + ' at ' + s.at + '%'} style={{ background: s.color }} />
                ))}
              </div>
              <p>
                {effect.motion
                  ? describeClock(effect.motion.clock) + ' per lap · ' + effect.motion.trail + ' trailing LEDs'
                  : 'Whole strip'}
                {' · '}
                {effect.brightness.clock && levelPercent(effect.brightness.low) + '–'}
                {levelPercent(effect.brightness.high)}% brightness
                {effect.brightness.clock && ' · Pulse every ' + describeClock(effect.brightness.clock)}
              </p>
              {changes.length > 0 && (
                <p className="labChanges">
                  From V{version!.parent! + 1} · {changes.join(' · ')}
                </p>
              )}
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
