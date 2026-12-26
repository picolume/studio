import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { designChanges, type DesignedEffect } from '../core/aiEffect';

export interface Version {
  effect: DesignedEffect;
  parent?: number;
  remote?: string;
}

export interface DesignTurn {
  request: string;
  message: string;
  suggestions: string[];
  version?: number;
  usage?: string;
  model?: string;
}

function Activity({ model, partial }: { model: string; partial: string | null }) {
  const [seconds, update] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => update((n) => n + 1), 1000);
    return () => clearInterval(interval);
  }, []);
  return (
    <div className="labActivity">
      <small className="labMilestone">
        <Check /> Request prepared {partial !== null && '· Reply started'}
      </small>
      {partial && <p className="aiAnswer">{partial}</p>}
      <div className="inline">
        <span className="labDots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span role="status">{partial === null ? 'Waiting for ' + model : 'Receiving reply'}</span>
        <small>{seconds}s</small>
      </div>
      {seconds >= 15 && partial === null && (
        <small>The request is still open. You can cancel and keep your draft.</small>
      )}
    </div>
  );
}

function Answer({
  turn,
  versions,
  selected,
  choose,
  locked,
}: {
  turn: DesignTurn;
  versions: Version[];
  selected: number;
  choose: (index: number) => void;
  locked: boolean;
}) {
  const id = turn.version;
  const version = id === undefined ? undefined : versions[id];
  const parent = version?.parent;
  const changes = version && parent !== undefined ? designChanges(versions[parent]!.effect, version.effect) : [];
  return (
    <article>
      {turn.request && <p className="aiQuestion">{turn.request}</p>}
      {turn.model && id !== undefined && (
        <small className="labMilestone">
          <Check /> Effect checked · Preview ready
        </small>
      )}
      <p className="aiAnswer">{turn.message}</p>
      {changes.length > 0 && (
        <div className="labDiff">
          <b>Changes from V{parent! + 1}</b>
          <ul>
            {changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </div>
      )}
      {id !== undefined && version && (
        <button
          className={'labVersion ' + (id === selected ? 'active' : 'soft')}
          disabled={locked}
          aria-pressed={id === selected}
          onClick={() => choose(id)}
        >
          {id === selected && <Check />} V{id + 1} · {version.effect.name}
        </button>
      )}
      {turn.usage && (
        <details className="labUsage">
          <summary>Usage</summary>
          <small>
            {turn.model} · {turn.usage}
          </small>
        </details>
      )}
    </article>
  );
}

interface Props {
  external?: { app: string; connected: boolean };
  versions: Version[];
  turns: DesignTurn[];
  index: number;
  choose: (index: number) => void;
  model?: string;
  provider?: string;
  busy: boolean;
  locked: boolean;
  partial: string | null;
  error: string;
  prompt: string;
  write: (text: string) => void;
  generate: () => void;
  cancel: () => void;
  setup: () => void;
  answering: boolean;
  children: ReactNode;
}

export function EffectConversation({
  external,
  turns,
  versions,
  index,
  choose,
  model,
  provider,
  busy,
  locked,
  partial,
  prompt,
  write,
  generate,
  cancel,
  setup,
  answering,
  children,
  error,
}: Props) {
  const history = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const selected = answering ? turns.at(-1) : index >= 0 ? turns.find((t) => t.version === index) : undefined;
  const revision = index >= 0;
  const label = answering ? 'Reply to designer' : revision ? 'Generate revision' : 'Generate effect';
  useEffect(() => {
    follow.current = true;
  }, [busy, index, error]);
  useEffect(() => {
    const el = history.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [busy, index, partial, turns, error]);
  return (
    <div className="labChat">
      <div className="between labChatTitle">
        <h3 className="inline">
          <Sparkles className="aiStar" /> {external ? 'Effect versions' : 'Conversation'}
        </h3>
        {!external && turns.length > 0 && (
          <button disabled={locked} onClick={() => choose(-1)}>
            Start fresh
          </button>
        )}
      </div>
      <div
        className="aiHistory"
        ref={history}
        aria-label="Design conversation"
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {turns.map((turn, i) => (
          <Answer key={i} turn={turn} selected={index} versions={versions} choose={choose} locked={locked} />
        ))}
        {busy && model ? (
          <>
            <p className="aiQuestion">{prompt.trim()}</p>
            <Activity model={model} partial={partial} />
          </>
        ) : (
          <>
            {!revision && !answering && (
              <>
                <p className="aiAnswer">
                  What should the lights do? Describe the colors and movement, or try an example on the strip.
                </p>
                {children}
              </>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {selected && selected.suggestions.length > 0 && (
              <>
                <small>{answering ? 'Suggested replies' : 'Try next on V' + (index + 1)}</small>
                <div className="labIdeas">
                  {selected.suggestions.map((suggestion, i) => (
                    <button
                      className="soft"
                      disabled={locked}
                      key={i}
                      onClick={() => {
                        write(suggestion);
                        input.current?.focus();
                      }}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
      {external ? (
        <div className="aiComposer">
          <strong>{external.app} · MCP</strong>
          <p role="status" className="labPrivacy">
            {external.connected
              ? 'Ask for revisions in ' + external.app + ' while this window is open. Fine-tuning stays in Studio.'
              : 'The connection has ended. You can still fine-tune, save or place these versions.'}
          </p>
        </div>
      ) : (
        <div className="aiComposer">
          {busy ? (
            <button className="soft wide" onClick={cancel}>
              Cancel request
            </button>
          ) : (
            <>
              <textarea
                ref={input}
                aria-label="Effect description"
                disabled={locked}
                maxLength={4000}
                placeholder={
                  answering
                    ? 'Type your answer…'
                    : revision
                      ? 'What would you change in V' + (index + 1) + '?'
                      : 'Describe your effect…'
                }
                value={prompt}
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    generate();
                  }
                }}
              />
              {model ? (
                <button className="primary wide" disabled={locked || !prompt.trim()} onClick={generate}>
                  <Sparkles /> {label}
                </button>
              ) : (
                <button className="primary wide" disabled={locked} onClick={setup}>
                  Choose an API provider
                </button>
              )}
            </>
          )}
          <p className="labPrivacy">
            {provider ?? 'Your provider'} receives your request, LED count, duration, any clarifications and the
            effect being revised. Each request may incur a charge.
          </p>
        </div>
      )}
    </div>
  );
}
