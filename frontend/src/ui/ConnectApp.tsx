import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Sharing } from '../core/access';
import { getBackend } from '../platform/backend';
import { closeAccess, decideAccess, openAccess, share, useAccess } from '../state/access';
import { useDrafts } from '../state/appDrafts';
import { toast, useEditor } from '../state/store';
import { AIWays, usedAI, usedApp } from './AIHelp';
import { dialog } from './session';
import './connectApp.css';

function Choice({
  kind,
  title,
  about,
  disabled,
}: {
  kind: keyof Sharing;
  title: string;
  about: string;
  disabled?: boolean;
}) {
  const on = useAccess((s) => s.sharing[kind]);
  return (
    <label className="accessChoice">
      <input
        type="checkbox"
        checked={on}
        disabled={disabled}
        onChange={(e) => share({ [kind]: e.target.checked })}
      />
      <span>
        <b>{title}</b>
        <small>{about}</small>
      </span>
    </label>
  );
}

const apps = ['Claude Code', 'Codex', 'Another app'] as const;
type AIApp = (typeof apps)[number];

/** What to paste. The commands read the same in PowerShell and the Command Prompt. */
export function setupText(app: AIApp, [program = '', ...args]: string[]) {
  if (app === 'Another app')
    return JSON.stringify({ mcpServers: { 'picolume-studio': { command: program, args } } }, null, 2);
  const add = app === 'Codex' ? 'codex mcp add' : 'claude mcp add --scope user';
  return [add, 'picolume-studio', '--', '"' + program + '"', ...args].join(' ');
}

function Setup() {
  const [command, setCommand] = useState<string[]>([]);
  const [app, pick] = useState<AIApp>('Claude Code');
  const [first] = useState(() => !usedApp());
  useEffect(() => {
    void getBackend()
      .access?.command()
      .then(setCommand)
      .catch(() => {});
  }, []);
  if (!command.length) return null;
  const text = setupText(app, command);
  return (
    <details className="accessSetup" open={first}>
      <summary>First time? Add Studio to your AI app</summary>
      <div className="seg" role="group" aria-label="Your AI app">
        {apps.map((name) => (
          <button
            key={name}
            aria-pressed={name === app}
            className={name === app ? 'active' : ''}
            onClick={() => pick(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <p>
        {app === 'Another app'
          ? 'The app must support local MCP servers. Add this to its MCP settings.'
          : 'Open PowerShell from the Start menu, paste this line and press Enter.'}
      </p>
      <pre>{text}</pre>
      <button
        className="soft"
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => toast('Copied'),
            () => toast('Select the text and copy it.', 'error'),
          )
        }
      >
        <Copy />
        Copy
      </button>
      <p>
        Then restart {app === 'Another app' ? 'the app' : app}. You only do this once, unless you move Studio to
        another folder.
      </p>
    </details>
  );
}

export function ConnectApp() {
  const { phase, app, reads, last, sharing } = useAccess();
  const name = useEditor((s) => s.show.name);
  const draft = useDrafts((s) => s.waiting);
  const status = useRef<HTMLDivElement>(null);
  // The buttons stay in reach, so what they changed may be out of view.
  useEffect(() => {
    void status.current?.scrollIntoView?.({ block: 'nearest' });
  }, [phase]);
  if (!getBackend().access) return <p>Connecting an AI app needs Studio for Windows.</p>;
  return (
    <div className="connectApp">
      <AIWays now="app" />
      <div aria-live="polite" ref={status}>
        {phase === 'off' ? (
          <p>
            The app can answer questions about the open show, including unsaved edits. If you choose, it can also
            suggest changes for you to review. It cannot change, save or export anything, or reach receivers.
          </p>
        ) : phase === 'waiting' ? (
          <p>
            <b>Waiting for an app.</b> Ask your AI app something like “Use PicoLume Studio to tell me about the
            open show.” Then come back here and choose <b>Allow</b>.
          </p>
        ) : phase === 'asking' ? (
          <div className="accessAsk">
            <h3>
              Let “{app!.name}” read this show{sharing.drafts ? ' and suggest changes' : ''}?
            </h3>
            <p>
              The app chose that name itself. Allow it only if you just asked it about “{name || 'Untitled'}”. It
              keeps access until you disconnect it, open another show or close Studio. A new show that it suggests
              and you open stays connected.
            </p>
          </div>
        ) : (
          <p>
            <b>
              “{app!.name}” can read this show{sharing.drafts ? ' and suggest changes' : ''}.
            </b>{' '}
            {reads
              ? `It has read ${reads} ${reads === 1 ? 'time' : 'times'}. Last was ${last}.`
              : 'It has not read yet.'}
          </p>
        )}
        {draft && (
          <p>
            A change from “{draft.app}” is waiting for you.{' '}
            <button className="soft" onClick={() => dialog('appDraft')}>
              Review draft
            </button>
          </p>
        )}
      </div>
      {(phase === 'off' || phase === 'waiting') && <Setup />}
      <section>
        <h4>What it can read</h4>
        <p>
          Lengths, cue times, effects and colors, who is in which group by number, prop IDs, how props are made,
          how loud the music is and the show check. Also the settings of effects in My effects, so it can reuse
          them. It can look at pictures of props and of the show, which follow the choices below.
        </p>
        <Choice
          kind="names"
          title="Names"
          about="The show, performers, sections, groups, tracks, props, marks, phrases and saved effects."
        />
        <Choice kind="positions" title="Positions" about="Where each performer stands and how far they move." />
        <p>
          Never shared: notes and field notes, the recording, file locations, other projects and AI keys. Your AI
          app may send what it reads to its own provider{sharing.names ? ', including people’s names' : ''}.
        </p>
      </section>
      <section>
        <h4>What it can suggest</h4>
        <Choice
          kind="drafts"
          title="Suggest changes"
          about="Props, lighting, people, drill, music marks and whole new shows. You see each change before anything happens, and only you can apply it. One Undo takes back a change to this show."
        />
        <Choice
          kind="playback"
          title="Play previews"
          about="It can play its waiting draft on this screen, with sound."
          disabled={!sharing.drafts}
        />
      </section>
      <div className="accessActions">
        {phase === 'off' ? (
          <button
            className="primary"
            onClick={() => {
              usedAI('app');
              void openAccess();
            }}
          >
            Turn on
          </button>
        ) : phase === 'asking' ? (
          <div className="inline">
            <button className="primary" onClick={() => void decideAccess(true)}>
              <Check />
              Allow
            </button>
            <button onClick={() => void decideAccess(false)}>Do not allow</button>
          </div>
        ) : (
          <button className="soft" onClick={() => closeAccess()}>
            {phase === 'connected' ? 'Disconnect' : 'Turn off'}
          </button>
        )}
      </div>
    </div>
  );
}
