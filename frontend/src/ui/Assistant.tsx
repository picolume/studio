import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Settings2, Sparkles, X } from 'lucide-react';
import { useReview } from './useReview';
import type { Proposal } from '../core/proposals';
import type { NewSetTiming } from '../core/drillEdit';
import { describeShow, studioInstructions, type ContextScope } from '../core/aiContext';
import { savedEffects, type ListedEffect } from '../core/access';
import { loadMyEffects, useMyEffects } from '../state/myEffects';
import { ClosesShow, OpenShow } from './NewShowDraft';
import { chatFrames } from '../core/pictures';
import { drawFrames } from './picture';
import { ProposalPreview } from './ProposalPreview';
import type { Assistant } from '../platform/backend';
import { useAudio } from '../state/audio';
import { toast } from '../state/store';
import { targetTrackId } from '../state/commands';
import { beat, dialog, get, seek, useSpace } from './session';
import { Btn } from './kit';
import { AIWays, usedAI } from './AIHelp';
import { generationOptions, activeConfig, AISettings, providers, usageLabel, type Config } from './AISettings';
import './assistant.css';

const prompts = [
  [
    'Lighting',
    'Build a 16-count lighting sequence at the playhead with blue chases and a gold finale. Save it for reuse.',
  ],
  ['Formations', 'Review the longest moves between formations. Suggest more comfortable transition timings.'],
  ['Music', 'Use the soundtrack peaks and tempo map to design lighting for the next 16 beats.'],
  [
    'Props',
    'Help me describe my prop. Ask how many lights it has, how they are laid out and what strip it uses. Then draw it and give it parts.',
  ],
  ['Rehearsal', 'Propose four rehearsal markers and assign cues A to D for the major sections.'],
  [
    'Custom effect',
    'Design a custom effect called Comet: a white head with a long blue trail. Place it for 8 counts at the playhead.',
  ],
  ['New show', 'Start a new show called Fall show with 24 performers in 3 sections, 120 BPM and 2 minutes long.'],
  ['Show check', 'Review the show for timing, lighting conflicts, event limits and unassigned props.'],
];
type Turn = { question: string; answer: string; usage: string };
export function AssistantDialog({
  api,
  close,
  newSet,
  applied,
}: {
  api: Assistant;
  close: () => void;
  newSet?: NewSetTiming;
  applied?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [config, configure] = useState<Config | null>(activeConfig);
  const [settings, setup] = useState(!config);
  const [scope, changeScope] = useState<ContextScope>('Overview');
  const session = useReview(newSet ? { kind: 'newSet', timing: newSet } : { kind: 'assistant' }, ref);
  const { base } = session;
  const seed = newSet
    ? 'Design a new formation called “' +
      newSet.label +
      '” at beat ' +
      newSet.beat +
      '. Move over ' +
      +newSet.moveCounts.toFixed(3) +
      ' counts. '
    : '';
  const [prompt, write] = useState(seed);
  const [turns, history] = useState<Turn[]>([]);
  const [proposal, review] = useState<Proposal | null>(null);
  const [previous, markPrevious] = useState(false);
  const [withEffects, shareEffects] = useState(false);
  const [withPicture, sharePicture] = useState(false);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      void api.AICancel().catch(() => {});
    };
  }, [api]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, busy, settings, error]);
  function clear() {
    history([]);
    session.discard();
    review(null);
    fail('');
    write(seed);
  }
  async function ask() {
    if (!config || busy || !prompt.trim()) return;
    let request: symbol;
    try {
      request = session.beginRequest();
    } catch (e) {
      return fail((e as Error).message);
    }
    const question = prompt.trim();
    if (!newSet) usedAI('studio');
    markPrevious(!!proposal);
    wait(true);
    fail('');
    let effects: ListedEffect[] = [];
    let result: Awaited<ReturnType<Assistant['AIRequest']>>;
    try {
      const { selection } = get();
      if (withEffects) await loadMyEffects();
      if (!session.isPending(request)) return;
      const saved = withEffects ? savedEffects(base, useMyEffects.getState().items, (id) => id) : undefined;
      effects = saved ?? [];
      const context = describeShow(
        base,
        scope,
        beat(),
        targetTrackId(),
        selection.clipIds,
        useSpace.getState().selected,
        useAudio.getState().peaks,
        saved,
      );
      const input = JSON.stringify({
        show: context,
        recent: turns.slice(-3).map(({ question, answer }) => ({ question, answer })),
        previousProposal: newSet ? proposal?.actions.filter((a) => a.op !== 'extend') : proposal?.actions,
        question,
      });
      const instructions = newSet
        ? studioInstructions +
          '\nOnly propose one formation action at beat ' +
          newSet.beat +
          ', optionally followed by position actions at the same beat. The editor sets the name, duration and show length. Never include other actions.'
        : studioInstructions;
      const picture = withPicture ? drawFrames(chatFrames(base, proposal, beat())) : undefined;
      result = await api.AIRequest(
        config.provider,
        config.model,
        instructions,
        input,
        false,
        picture,
        generationOptions(config),
      );
    } catch (e) {
      if (!session.isPending(request)) return;
      session.cancelRequest();
      wait(false);
      return fail((e as Error).message);
    }
    if (!session.isPending(request)) return;
    wait(false);
    try {
      const reply = session.receive(request, result.text, effects);
      if (!reply) return;
      const { message, proposal: next } = reply;
      const usage = usageLabel(config, result);
      history([...turns, { question, answer: message, usage }]);
      write('');
      if (next) {
        review(next);
        markPrevious(false);
      }
    } catch (e) {
      fail((e as Error).message);
    }
  }
  function apply() {
    if (!proposal) return;
    try {
      if (!session.apply(proposal)) return;
    } catch (e) {
      return fail((e as Error).message);
    }
    seek(newSet?.beat ?? proposal.start);
    toast('Applied AI edits · Ctrl+Z to undo');
    (applied ?? close)();
  }
  const provider = providers.find((p) => p.id === config?.provider);
  return (
    <dialog
      role="dialog"
      aria-label="AI assistant"
      ref={ref}
      className={'aiDialog' + (proposal && !settings ? ' aiReview' : '')}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="title between">
        <div className="inline">
          <Sparkles className="aiStar" />
          <h2>{settings ? 'AI settings' : 'AI assistant'}</h2>
        </div>
        <div className="inline">
          {config && settings && <button onClick={() => setup(false)}>Back</button>}
          {!settings && (
            <>
              {turns.length > 0 && (
                <button disabled={busy} onClick={clear}>
                  Clear
                </button>
              )}
              <Btn title="AI settings" disabled={busy} onClick={() => setup(true)}>
                <Settings2 />
              </Btn>
            </>
          )}
          <Btn title="Close assistant" onClick={close}>
            <X />
          </Btn>
        </div>
      </div>
      {/* Leaving ends a conversation, so this waits until there is none. */}
      {!newSet && !turns.length && !proposal && !busy && <AIWays now="studio" />}
      {settings || !config ? (
        <AISettings
          api={api}
          config={config}
          done={(next) => {
            if (next && !newSet) usedAI('studio');
            configure(next);
            clear();
            setup(!next);
          }}
        />
      ) : (
        <div className="aiPanes">
          <div className="aiChat">
            <div className="aiModel between">
              <small>
                {provider?.name} · {config.model}
              </small>
              <select
                aria-label="Show context"
                disabled={busy}
                value={scope}
                onChange={(e) => {
                  changeScope(e.target.value as ContextScope);
                  clear();
                }}
              >
                <option>Overview</option>
                <option>Selection</option>
                <option>Full show</option>
              </select>
            </div>
            <div className="aiHistory">
              {!turns.length && newSet && (
                <>
                  <h3>New drill set · Beat {newSet.beat}</h3>
                  <p>
                    Describe your idea below. Studio will keep the set name and timing you chose. Close to return
                    to the setup.
                  </p>
                </>
              )}
              {!turns.length && !newSet && (
                <>
                  <h3>What would you like to work on?</h3>
                  <button className="soft wide accent" onClick={() => dialog('aiEffect')}>
                    <Sparkles /> AI effect designer
                  </button>
                  <div className="aiPrompts">
                    {prompts.map(([name, text]) => (
                      <button className="soft" key={name} disabled={busy} onClick={() => write(text!)}>
                        {name}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {turns.map((t, i) => (
                <div key={i}>
                  <div className="aiQuestion">{t.question}</div>
                  <div className="aiAnswer">{t.answer}</div>
                  <small>{t.usage}</small>
                </div>
              ))}
              {busy && <p role="status">Waiting for {provider?.name}…</p>}
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <div ref={end} />
            </div>
            <div className="aiComposer">
              <p>
                {scope === 'Selection'
                  ? 'Shares selected clips (or the active track’s clips), selected performers, track names, profiles and timing.'
                  : scope === 'Overview'
                    ? 'Shares show structure, roster labels, lighting, movement summaries, the music map and music peaks.'
                    : 'Also shares full positions, profile paths and sequence details.'}{' '}
                {withPicture &&
                  'Also shares a picture of the field at the playhead, or of the draft, and of up to 4 props. '}
                {withEffects && 'Also shares the names and settings of effects in My effects and this show. '}
                Recent messages and drafts go to {provider?.name}. Audio stays on this PC.
              </p>
              <textarea
                aria-label="Ask the assistant"
                placeholder={proposal ? 'Describe a revision…' : 'Describe an effect, move or show…'}
                rows={3}
                value={prompt}
                maxLength={4000}
                disabled={busy}
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask();
                  }
                }}
              />
              {!newSet && (
                <label className="aiShare">
                  <input
                    type="checkbox"
                    checked={withEffects}
                    disabled={busy}
                    onChange={(e) => shareEffects(e.target.checked)}
                  />
                  Saved effects
                </label>
              )}
              <label className="aiShare" title="Needs a model that can see pictures">
                <input
                  type="checkbox"
                  checked={withPicture}
                  disabled={busy}
                  onChange={(e) => sharePicture(e.target.checked)}
                />
                Picture
              </label>
              <div className="between">
                <small>Shift + Enter for a new line</small>
                {busy ? (
                  <button
                    className="soft"
                    onClick={() => {
                      session.cancelRequest();
                      wait(false);
                      void api.AICancel().catch(() => {});
                    }}
                  >
                    Cancel
                  </button>
                ) : (
                  <button className="primary" disabled={!prompt.trim()} onClick={ask}>
                    Send <ArrowUp />
                  </button>
                )}
              </div>
            </div>
          </div>
          {proposal && (
            <div className="aiDraft">
              <ProposalPreview key={turns.length} base={base} proposal={proposal} alone={proposal.newShow} />
              <h4>
                {previous
                  ? 'Previous draft · unchanged'
                  : proposal.newShow
                    ? 'What the new show has'
                    : 'Proposed changes'}
              </h4>
              <div className="aiDiff">
                {proposal.newShow && <ClosesShow name={base.name} />}
                <ul>
                  {proposal.changes.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
                {proposal.warnings.map((w, i) => (
                  <p className="warn" key={i}>
                    {w}
                  </p>
                ))}
              </div>
              <div className="between">
                <button
                  disabled={busy}
                  onClick={() => {
                    session.discard();
                    review(null);
                  }}
                >
                  Discard
                </button>
                {proposal.newShow ? (
                  <div className="inline">
                    <OpenShow
                      name={base.name}
                      proposal={proposal}
                      open={() => session.open(proposal)}
                      fail={fail}
                      done={close}
                      disabled={busy}
                    />
                  </div>
                ) : (
                  <button className="primary" disabled={busy} onClick={apply}>
                    <Check /> {previous ? 'Apply previous draft' : 'Apply changes'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
