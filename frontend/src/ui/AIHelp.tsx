import { Cable, MessageSquare, Monitor, Sparkles } from 'lucide-react';
import { getBackend } from '../platform/backend';
import { useAccess } from '../state/access';
import { setPlaying } from '../state/commands';
import { activeConfig } from './AISettings';
import { dialog, type Dialog } from './session';
import './aiHelp.css';

type Way = 'studio' | 'app';
const ways = {
  studio: {
    dialog: 'assistant',
    title: 'Chat in Studio',
    about: 'Type your requests in Studio. Needs an API key, or Ollama on this PC.',
  },
  app: {
    dialog: 'access',
    title: 'Use your own AI app',
    about: 'Ask from an app such as Claude Code or Codex, on the plan you already have.',
  },
} as const;

const last = 'PicoLume.ai.way';
/** Remembers what somebody really used, so that looking at the other choice changes nothing. */
export const usedAI = (way: Way) => localStorage.setItem(last, way);
export const usedApp = () => localStorage.getItem(last) === 'app';

/** The window the AI button opens: the way in use, or the choice while there is none. */
export function aiWindow(): Dialog {
  const { access, assistant } = getBackend();
  if (!access && !assistant) return 'ai';
  if (!access) return 'assistant';
  if (!assistant || useAccess.getState().phase !== 'off') return 'access';
  if (usedApp()) return 'access';
  return activeConfig() ? 'assistant' : 'ai';
}

export function AIButton() {
  const { access, assistant, kind } = getBackend();
  // The browser version shows what the Windows app offers.
  if (!access && !assistant && kind !== 'web') return null;
  return (
    <button
      className="aiButton"
      title="AI help"
      aria-label="AI help"
      onClick={() => {
        setPlaying(false);
        dialog(aiWindow());
      }}
    >
      <Sparkles />
      <span>AI</span>
    </button>
  );
}

export function DesignEffectButton() {
  if (!getBackend().assistant) return null;
  return (
    <button
      className="soft wide accent"
      onClick={() => {
        setPlaying(false);
        dialog('aiEffect');
      }}
    >
      <Sparkles /> AI effect designer
    </button>
  );
}

/** Sits at the top of both windows, so neither way hides the other. */
export function AIWays({ now }: { now: Way }) {
  const { access, assistant } = getBackend();
  if (!access || !assistant) return null;
  return (
    <div className="aiWays">
      <div className="seg" role="group" aria-label="How to use AI">
        {(['studio', 'app'] as const).map((way) => (
          <button
            key={way}
            aria-pressed={way === now}
            className={way === now ? 'active' : ''}
            onClick={() => dialog(ways[way].dialog)}
          >
            {ways[way].title}
          </button>
        ))}
      </div>
      <p>{ways[now].about}</p>
    </div>
  );
}

export function AIChoice() {
  const { access, assistant } = getBackend();
  const away = !access && !assistant;
  return (
    <div className="aiChoice">
      {away && (
        <div className="aiAway" id="ai-away">
          <Monitor />
          <p>
            <b>AI works only in Studio for Windows.</b> This is Studio in your browser, so you can read about both
            ways here but not start them.{' '}
            <a href="https://picolume.com/studio/" target="_blank" rel="noreferrer">
              Get Studio for Windows
            </a>
          </p>
        </div>
      )}
      <p>AI can answer questions about your show and draft changes to it. Pick the way that suits you.</p>
      <section>
        <h3>
          <MessageSquare />
          {ways.studio.title}
        </h3>
        <p>Type your requests here and see each draft beside the conversation.</p>
        <ul>
          <li>
            <b>You need</b> an API key from OpenAI, Anthropic, Google or Meta. Or use Ollama, which is free and
            runs on this PC without a key.
          </li>
          <li>
            <b>Cost</b> is set by the provider for each request. A ChatGPT or Claude subscription does not cover
            it.
          </li>
        </ul>
        <button
          className="primary"
          disabled={!assistant}
          aria-describedby={away ? 'ai-away' : undefined}
          onClick={() => dialog('assistant')}
        >
          Set up chat
        </button>
        <DesignEffectButton />
      </section>
      <section>
        <h3>
          <Cable />
          {ways.app.title}
        </h3>
        <p>Ask from an AI app on this PC, and review its drafts in Studio.</p>
        <ul>
          <li>
            <b>You need</b> Claude Code, Codex or another app that supports local MCP servers. No API key goes into
            Studio.
          </li>
          <li>
            <b>Cost</b> is whatever you already pay for that app. Its usage limits apply.
          </li>
        </ul>
        <button
          className="primary"
          disabled={!access}
          aria-describedby={away ? 'ai-away' : undefined}
          onClick={() => dialog('access')}
        >
          Connect an app
        </button>
      </section>
      <p>Either way, nothing in your show changes until you choose Apply changes. You can switch at any time.</p>
    </div>
  );
}
