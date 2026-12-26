import { ArrowUp, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { interpretLooks, lookInstructions, type DraftLook } from '../core/lookReply';
import type { Assistant } from '../platform/backend';
import { generationOptions, activeConfig, providers } from './AISettings';

/** Asks for looks to add. It can only add options, so nothing somebody made can be lost. */
export function AskLooks({
  api,
  tag,
  room,
  describe,
  add,
}: {
  api: Assistant;
  /** The option a revision would start from, or null for the look in the show. */
  tag: string | null;
  room: number;
  describe: () => object;
  add: (looks: DraftLook[]) => void;
}) {
  const [config] = useState(activeConfig);
  const [prompt, write] = useState('');
  const [answer, say] = useState('');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  // Cancel, a newer request or closing the window makes a late reply inert.
  const pending = useRef<symbol | null>(null);
  useEffect(
    () => () => {
      if (pending.current) void api.AICancel().catch(() => {});
      pending.current = null;
    },
    [api],
  );
  const provider = providers.find((p) => p.id === config?.provider);
  if (!config)
    return (
      <div className="askLooks">
        <p>
          To ask for ideas here, choose a provider under <b>AI</b> in the main window first.
        </p>
      </div>
    );
  function stop() {
    pending.current = null;
    wait(false);
    void api.AICancel().catch(() => {});
  }
  async function ask() {
    const question = prompt.trim();
    if (!question || busy || !room) return;
    const ticket = (pending.current = Symbol());
    wait(true);
    fail('');
    say('');
    try {
      const input = JSON.stringify({ ...describe(), question });
      const { text } = await api.AIRequest(
        config!.provider,
        config!.model,
        lookInstructions,
        input,
        false,
        undefined,
        generationOptions(config!),
      );
      if (pending.current !== ticket) return;
      const { message, looks } = interpretLooks(text);
      if (looks.length > room) throw Error('Discard a look to make room, then ask again.');
      add(looks);
      say(message);
      write('');
    } catch (e) {
      if (pending.current !== ticket) return;
      fail(e instanceof Error ? e.message : String(e));
    }
    pending.current = null;
    wait(false);
  }
  return (
    <div className="askLooks">
      <h4>
        <Sparkles /> Ask for a look
      </h4>
      {answer && <p role="status">{answer}</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <textarea
        aria-label="Ask for a look"
        placeholder={
          tag
            ? 'Shorten the tail of ' + tag + '. Don’t speed it up.'
            : 'Show me two softer ways to bring this part back.'
        }
        rows={2}
        maxLength={2000}
        value={prompt}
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
        <small>
          Sends this part’s looks, light count, timing and music levels to {provider?.name}. Audio stays on this
          PC. Replies are added as new looks.
        </small>
        {busy ? (
          <button className="soft" onClick={stop}>
            Cancel
          </button>
        ) : (
          <button className="soft" disabled={!prompt.trim() || !room} onClick={ask}>
            Send <ArrowUp />
          </button>
        )}
      </div>
    </div>
  );
}
