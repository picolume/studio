import { useEffect, useRef, useState } from 'react';
import { Check, Copy, MapPin, PenLine, Play, Users, type LucideIcon } from 'lucide-react';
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
  icon: Icon,
  disabled,
}: {
  kind: keyof Sharing;
  title: string;
  about: string;
  icon: LucideIcon;
  disabled?: boolean;
}) {
  const on = useAccess((s) => s.sharing[kind]);
  return (
    <label className="accessChoice">
      <input
        type="checkbox"
        checked={on && !disabled}
        disabled={disabled}
        onChange={(e) => share({ [kind]: e.target.checked })}
      />
      <span>
        <b>
          <Icon />
          {title}
        </b>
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

const copy = (text: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast('Copied'),
    () => toast('Select the text and copy it.', 'error'),
  );
function CopyBox({ text }: { text: string }) {
  return (
    <div className="copyBox">
      <pre title={text}>{text}</pre>
      <button className="soft" onClick={() => copy(text)}>
        <Copy />
        Copy
      </button>
    </div>
  );
}

function Setup({ open }: { open: boolean }) {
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
  const other = app === 'Another app';
  return (
    <details className="accessCard accessSetup" open={first && open}>
      <summary>
        <b>Add Studio to your AI app</b>
        <small>Once per app</small>
      </summary>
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
      <CopyBox text={setupText(app, command)} />
      <p>
        {other
          ? 'Add this to the app’s MCP settings, then restart the app.'
          : `Paste this into PowerShell, press Enter, then restart ${app}.`}
      </p>
    </details>
  );
}

const ask = 'Tell me about my show in PicoLume Studio.';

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
      <div className="accessStatus" aria-live="polite" ref={status}>
        {phase === 'waiting' ? (
          <div className="accessCard waiting">
            <h3>Waiting for your AI app</h3>
            <p>Ask it something like this. Studio then asks you to allow it.</p>
            <CopyBox text={ask} />
          </div>
        ) : phase === 'asking' ? (
          <div className="accessCard asking">
            <h3>
              Let “{app!.name}” read this show{sharing.drafts ? ' and suggest changes' : ''}?
            </h3>
            <p>The app chose that name itself. Allow it only if you just asked it about “{name || 'Untitled'}”.</p>
          </div>
        ) : phase === 'connected' ? (
          <div className="accessCard connected">
            <h3>“{app!.name}” is connected</h3>
            <p>
              {reads
                ? `It has read this show ${reads} ${reads === 1 ? 'time' : 'times'}. Last was ${last}.`
                : 'It has not read this show yet.'}
            </p>
            {sharing.drafts && (
              <p>
                Try asking your app to design a blue comet in the effect designer, then ask it to add a gold trail.
              </p>
            )}
          </div>
        ) : null}
        {draft && (
          <div className="accessCard asking between">
            <b>“{draft.app}” suggested a change</b>
            <button className="soft" onClick={() => dialog('appDraft')}>
              Review draft
            </button>
          </div>
        )}
      </div>
      {(phase === 'off' || phase === 'waiting') && <Setup open={phase === 'off'} />}
      <section>
        <h4>What your AI app can use</h4>
        <div className="accessChoices">
          <Choice kind="names" icon={Users} title="Names" about="People, props and groups" />
          <Choice kind="positions" icon={MapPin} title="Positions" about="Where people stand and move" />
          <Choice kind="drafts" icon={PenLine} title="Suggest changes" about="You approve every one" />
          <Choice
            kind="playback"
            icon={Play}
            title="Play previews"
            about="Plays its draft here, with sound"
            disabled={!sharing.drafts}
          />
        </div>
        <p className="accessNote">
          Your AI app may send what it reads to its provider{sharing.names ? ', including people’s names' : ''}.
        </p>
      </section>
      <details className="accessMore">
        <summary>What is shared?</summary>
        <dl>
          <dt>Always</dt>
          <dd>
            Timing, lighting, group members by number, prop IDs and designs, music loudness, the show check, the
            settings of effects in My effects, and pictures that follow your choices above.
          </dd>
          <dt>Never</dt>
          <dd>Notes, the recording, file locations, other projects and AI keys.</dd>
          <dt>Only you</dt>
          <dd>Apply changes, save, export and send shows to props.</dd>
          <dt>Until</dt>
          <dd>
            You disconnect, open another show or close Studio. A new show that the app suggests stays connected.
          </dd>
        </dl>
      </details>
      <div className="accessActions">
        {phase === 'off' ? (
          <>
            <button
              className="primary"
              onClick={() => {
                usedAI('app');
                void openAccess();
              }}
            >
              Turn on
            </button>
            <small>Studio asks you before an app gets in.</small>
          </>
        ) : phase === 'asking' ? (
          <>
            <button className="primary" onClick={() => void decideAccess(true)}>
              <Check />
              Allow
            </button>
            <button onClick={() => void decideAccess(false)}>Do not allow</button>
          </>
        ) : (
          <button key="off" className="soft" onClick={() => closeAccess()}>
            {phase === 'connected' ? 'Disconnect' : 'Turn off'}
          </button>
        )}
      </div>
    </div>
  );
}
