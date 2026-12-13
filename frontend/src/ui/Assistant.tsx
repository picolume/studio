import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Pause, Play, Settings2, Sparkles, X } from 'lucide-react';
import { interpretReply, type Proposal } from '../core/assistant';
import type { NewSetTiming } from '../core/drillEdit';
import { describeShow, studioInstructions, type ContextScope } from '../core/aiContext';
import { tempoMapOf } from '../core/tempo';
import type { Assistant } from '../platform/backend';
import { useAudio } from '../state/audio';
import { edit, toast } from '../state/store';
import { setPlaying, targetTrackId } from '../state/commands';
import { beat, get, seek, useSpace } from './session';
import { Btn } from './kit';
import { render, scenery, type Camera } from './stadium';
import { activeConfig, AISettings, providers, type Config } from './AISettings';
import './assistant.css';

function Preview({ proposal }: { proposal: Proposal }) {
  const { show } = proposal;
  const tempo = tempoMapOf(show.tempo);
  const cv = useRef<HTMLCanvasElement>(null);
  const [ms, setMs] = useState(() => tempo.beatToMs(proposal.start));
  const [camera, view] = useState<Camera>('Overhead');
  const [playing, play] = useState(false);
  const end = tempo.beatToMs(show.lengthBeats);
  useEffect(() => {
    const canvas = cv.current!;
    const ctx = canvas.getContext('2d')!;
    const lens = { camera, w: canvas.width, h: canvas.height, zoom: 1, dx: 0, dy: 0, grid: true };
    scenery(ctx, lens);
    render(ctx, lens, show, ms, false, [], false, true);
  }, [ms, show, camera]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = 0;
    let pos = ms >= end ? 0 : ms;
    function tick(now: number) {
      pos += now - last;
      last = now;
      setMs(Math.min(pos, end));
      if (pos >= end) play(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, end]);
  return (
    <>
      <div className="between">
        <h4>Preview</h4>
        <select aria-label="Preview camera" value={camera} onChange={(e) => view(e.target.value as Camera)}>
          {['Overhead', 'Stadium', 'Strips'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <canvas ref={cv} width="780" height="380" aria-label="Proposed show" />
      <div className="inline aiTransport">
        <Btn title={playing ? 'Pause preview' : 'Play preview'} onClick={() => play(!playing)}>
          {playing ? <Pause /> : <Play />}
        </Btn>
        <input
          aria-label="Preview time"
          type="range"
          min="0"
          max={end}
          value={ms}
          step="1"
          onChange={(e) => {
            play(false);
            setMs(+e.target.value);
          }}
        />
        <small>Beat {+tempo.msToBeat(ms).toFixed(2)}</small>
      </div>
    </>
  );
}

const prompts = [
  [
    'Lighting',
    'Build a 16-count lighting sequence at the playhead with blue chases and a gold finale. Save it for reuse.',
  ],
  ['Formations', 'Review the longest moves between formations. Suggest more comfortable transition timings.'],
  ['Music', 'Use the soundtrack peaks and tempo map to design lighting for the next 16 beats.'],
  ['Props', 'Use my prop profile to design a two-color sequence with independent effects for each part.'],
  ['Rehearsal', 'Propose four rehearsal markers and assign cues A to D for the major sections.'],
  ['Show check', 'Review the show for timing, lighting conflicts, event limits and unassigned props.'],
];
type Turn = { question: string; answer: string; usage: string };
export default function AssistantButton({ api }: { api: Assistant }) {
  const [open, toggle] = useState(false);
  return (
    <>
      <button
        className="assistantButton"
        title="AI assistant"
        aria-label="AI assistant"
        onClick={() => {
          setPlaying(false);
          toggle(true);
        }}
      >
        <Sparkles />
        <span>AI</span>
      </button>
      {open && createPortal(<AssistantDialog api={api} close={() => toggle(false)} />, document.body)}
    </>
  );
}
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
  const [base] = useState(() => get().show);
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
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      generation.current++;
      dialog.close();
      void api.AICancel().catch(() => {});
    };
  }, [api]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, busy, settings, error]);
  function clear() {
    history([]);
    review(null);
    fail('');
    write(seed);
  }
  async function ask() {
    if (!config || busy || !prompt.trim()) return;
    const request = ++generation.current;
    const question = prompt.trim();
    markPrevious(!!proposal);
    wait(true);
    fail('');
    try {
      const { selection } = get();
      const context = describeShow(
        base,
        scope,
        beat(),
        targetTrackId(),
        selection.clipIds,
        useSpace.getState().selected,
        useAudio.getState().peaks,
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
      const result = await api.AIRequest(config.provider, config.model, instructions, input, false);
      if (request !== generation.current) return;
      const { message, proposal: next } = interpretReply(base, result.text, newSet);
      const estimate = (result.input * config.inputRate + result.output * config.outputRate) / 1000000;
      const usage =
        result.input + result.output
          ? result.input + ' in · ' + result.output + ' out' + (estimate > 0 ? ' · ~$' + estimate.toFixed(4) : '')
          : '';
      history([...turns, { question, answer: message, usage }]);
      write('');
      if (next) {
        review(next);
        markPrevious(false);
      }
    } catch (e) {
      if (request === generation.current) fail((e as Error).message);
    } finally {
      if (request === generation.current) wait(false);
    }
  }
  function apply() {
    if (!proposal) return;
    if (get().show !== base) return fail('The project changed. Reopen the assistant to refresh the preview.');
    edit('AI show edits', (d) => {
      for (const key of [
        'clips',
        'tracks',
        'groups',
        'profiles',
        'drill',
        'marks',
        'cues',
        'tempo',
        'sequences',
        'lengthBeats',
      ] as const) {
        if (JSON.stringify(base[key]) !== JSON.stringify(proposal.show[key]))
          Object.assign(d, { [key]: proposal.show[key] });
      }
    });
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
      {settings || !config ? (
        <AISettings
          api={api}
          config={config}
          done={(next) => {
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
                    ? 'Shares show structure, roster labels, lighting, movement summaries and music peaks.'
                    : 'Also shares full positions, profile paths and sequence details.'}{' '}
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
              <div className="between">
                <small>Shift + Enter for a new line</small>
                {busy ? (
                  <button
                    className="soft"
                    onClick={() => {
                      generation.current++;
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
              <Preview key={turns.length} proposal={proposal} />
              <h4>{previous ? 'Previous draft · unchanged' : 'Proposed changes'}</h4>
              <div className="aiDiff">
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
                <button disabled={busy} onClick={() => review(null)}>
                  Discard
                </button>
                <button className="primary" disabled={busy} onClick={apply}>
                  <Check /> {previous ? 'Apply previous draft' : 'Apply changes'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
