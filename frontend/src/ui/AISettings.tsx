import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AIOptions, Assistant } from '../platform/backend';
import { Num } from './kit';

// No model is suggested. Providers replace them too often for a name to stay right.
export const providers = [
  { id: 'openai', name: 'OpenAI', key: 'OpenAI' },
  { id: 'anthropic', name: 'Anthropic · Claude', key: 'Anthropic' },
  { id: 'google', name: 'Google · Gemini', key: 'Google AI Studio' },
  { id: 'meta', name: 'Meta · Model API', key: 'Meta Model' },
  { id: 'ollama', name: 'Ollama · Local', key: '' },
];
export type Config = AIOptions & { provider: string; model: string; inputRate: number; outputRate: number };
const levels: Record<string, string[]> = {
  meta: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  openai: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  google: ['minimal', 'low', 'medium', 'high', 'xhigh'],
};
export function generationOptions(config: Config): AIOptions {
  if (config.provider === 'ollama') return {};
  const maxTokens = config.maxTokens ?? 16384;
  const reasoning =
    config.reasoning ??
    (config.provider === 'meta' && config.model.trim().startsWith('muse-ember-') ? 'medium' : '');
  return { maxTokens, reasoning: levels[config.provider]?.includes(reasoning) ? reasoning : '' };
}

export function usageLabel(config: Config, result: { input: number; output: number }) {
  if (!result.input && !result.output) return '';
  const cost = (result.input * config.inputRate + result.output * config.outputRate) / 1000000;
  return result.input + ' in · ' + result.output + ' out' + (cost > 0 ? ' · ~$' + cost.toFixed(4) : '');
}
const active = 'PicoLume.ai.active';
function saved(provider: string): Config {
  const data = localStorage.getItem('PicoLume.ai.' + provider);
  if (data)
    try {
      const c = JSON.parse(data);
      if (c.provider === provider && typeof c.model === 'string') return { inputRate: 0, outputRate: 0, ...c };
    } catch {
      /* Start over from damaged preferences. */
    }
  return { provider, model: '', inputRate: 0, outputRate: 0 };
}
export function activeConfig() {
  const id = localStorage.getItem(active);
  const config = providers.some((p) => p.id === id) ? saved(id!) : null;
  return config?.model ? config : null;
}
// Storage events only reach other windows. Notify the open Effects panel here too.
function subscribeAI(notify: () => void) {
  window.addEventListener(active, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(active, notify);
    window.removeEventListener('storage', notify);
  };
}
export function useAIEnabled() {
  return useSyncExternalStore(subscribeAI, () => !!activeConfig());
}
export function AISettings({
  api,
  config,
  done,
  cloudOnly = false,
}: {
  api: Assistant;
  config: Config | null;
  done: (next: Config | null) => void;
  cloudOnly?: boolean;
}) {
  const [draft, update] = useState(() => config ?? saved('openai'));
  const provider = providers.find((p) => p.id === draft.provider)!;
  const [key, enter] = useState('');
  const [stored, hasKey] = useState<boolean | null>(null);
  const [error, fail] = useState('');
  const [status, report] = useState('');
  const [busy, work] = useState(false);
  useEffect(() => {
    let live = true;
    if (provider.key)
      api
        .AIHasKey(provider.id)
        .then((value) => {
          if (live) hasKey(value);
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    return () => {
      live = false;
    };
  }, [api, provider]);
  function select(id: string) {
    update(saved(id));
    enter('');
    hasKey(null);
    report('');
    fail('');
  }
  function activate(next: Config | null) {
    if (next) {
      localStorage.setItem('PicoLume.ai.' + next.provider, JSON.stringify(next));
      localStorage.setItem(active, next.provider);
    } else localStorage.removeItem(active);
    window.dispatchEvent(new Event(active));
    done(next);
  }
  async function connect(action: 'save' | 'test' | 'remove' | 'enable') {
    work(true);
    fail('');
    report('');
    try {
      if (action === 'save' || action === 'remove') {
        await api.AISetKey(provider.id, action === 'save' ? key.trim() : '');
        enter('');
        hasKey(action === 'save');
        report(action === 'save' ? 'Key saved on this PC.' : 'Key removed.');
        if (action === 'remove' && config?.provider === provider.id) activate(null);
      } else if (action === 'test') {
        const result = await api.AIRequest(provider.id, draft.model.trim(), '', '', true, undefined, options);
        report('Connected · ' + (result.input + result.output) + ' tokens reported');
      } else {
        activate({ ...draft, model: draft.model.trim() });
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  const options = generationOptions(draft);
  const ready =
    (!provider.key || stored === true) && !key && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(draft.model.trim());
  return (
    <div className="dialogBody aiSettings">
      <fieldset disabled={busy}>
        <label>
          Provider
          <select value={provider.id} onChange={(e) => select(e.target.value)}>
            {providers
              .filter((p) => !cloudOnly || p.key)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Model ID
          <input
            value={draft.model}
            placeholder={provider.key ? 'Copy it from your provider’s model list' : 'A name from “ollama list”'}
            spellCheck={false}
            onChange={(e) => {
              update({ ...draft, model: e.target.value, reasoning: undefined, inputRate: 0, outputRate: 0 });
              report('');
            }}
          />
        </label>
        {provider.key ? (
          <>
            <label>
              {provider.key} API key
              <input
                type="password"
                autoComplete="off"
                value={key}
                placeholder={stored ? 'Saved · enter a replacement' : 'Enter your API key'}
                onChange={(e) => {
                  enter(e.target.value);
                  report('');
                }}
              />
            </label>
            <div className="inline">
              <button className="soft" disabled={!key.trim()} onClick={() => connect('save')}>
                Save key
              </button>
              {stored && (
                <button className="danger" onClick={() => connect('remove')}>
                  Remove key
                </button>
              )}
            </div>
            <p>
              Keys are kept in Windows Credential Manager. Your provider bills your account for requests, including
              tests.
            </p>
          </>
        ) : (
          <p>
            Use an installed Ollama model on 127.0.0.1:11434. Choose a local model to keep requests on this PC.
          </p>
        )}
        {provider.key && (
          <>
            <div className="aiRates">
              {levels[provider.id] && (
                <label>
                  Reasoning effort
                  <select
                    aria-label="Reasoning effort"
                    value={options.reasoning}
                    onChange={(e) => {
                      update({ ...draft, reasoning: e.target.value });
                      report('');
                    }}
                  >
                    <option value="">Provider default</option>
                    {levels[provider.id]!.map((level) => (
                      <option value={level} key={level}>
                        {level === 'xhigh' ? 'Extra high' : level[0]!.toUpperCase() + level.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Output token limit
                <select
                  aria-label="Output token limit"
                  value={options.maxTokens}
                  onChange={(e) => {
                    update({ ...draft, maxTokens: +e.target.value });
                    report('');
                  }}
                >
                  {[2048, 4096, 6000, 8192, 16384, 32768, 65536].map((n) => (
                    <option key={n} value={n}>
                      {n.toLocaleString('en-US')}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>
              {levels[provider.id]
                ? 'Levels vary by model. Reasoning can use part of the output budget. '
                : 'This connection uses the model’s default reasoning. '}
              Larger replies can cost more. Tests allow 256 tokens.
            </p>
          </>
        )}
        <details>
          <summary>Estimate cost per request</summary>
          <p>Enter your model’s USD rates per million tokens. Estimates exclude discounts and extra fees.</p>
          <div className="aiRates">
            {(['inputRate', 'outputRate'] as const).map((rate, i) => (
              <div key={rate}>
                {i ? 'Output' : 'Input'}
                <Num
                  step={0.01}
                  label={i ? 'Output rate' : 'Input rate'}
                  value={draft[rate]}
                  onValue={(v) => update({ ...draft, [rate]: v })}
                />
              </div>
            ))}
          </div>
        </details>
        <div role="status" className={error ? 'error' : 'ok'}>
          {error || status || (busy ? 'Connecting…' : '')}
        </div>
        <div className="between">
          <button className="soft" disabled={!ready} onClick={() => connect('test')}>
            Test connection
          </button>
          <button className="primary" disabled={!ready} onClick={() => connect('enable')}>
            {config ? 'Use settings' : 'Enable AI'}
          </button>
        </div>
        {config && (
          <button className="wide" onClick={() => activate(null)}>
            Disable assistant
          </button>
        )}
      </fieldset>
    </div>
  );
}
