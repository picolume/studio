import { useEffect, useState } from 'react';
import { Cable, Copy, MapPin, PenLine, Play, Users, type LucideIcon } from 'lucide-react';
import type { Sharing } from '../core/access';
import { getBackend } from '../platform/backend';
import { enableServer, share, useAccess } from '../state/access';
import { useDrafts } from '../state/appDrafts';
import { toast } from '../state/store';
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

export function ConnectApp() {
  const { phase, clients, reads, last, sharing, problem } = useAccess();
  const draft = useDrafts((s) => s.waiting);
  const on = phase !== 'off';
  if (!getBackend().access) return <p>Connecting an AI app needs Studio for Windows.</p>;
  return (
    <div className="connectApp">
      <AIWays now="app" />
      <div className="accessStatus" aria-live="polite">
        <div className={'accessCard ' + phase}>
          <div className="between">
            <h3 className="inline">
              <Cable /> MCP server · {on ? 'On' : 'Off'}
            </h3>
            <button
              className={on ? 'soft' : 'primary'}
              onClick={() => {
                if (!on) usedAI('app');
                enableServer(!on);
              }}
            >
              {on ? 'Turn off' : 'Turn on'}
            </button>
          </div>
          {problem && (
            <p role="alert" className="warning">
              {problem}
            </p>
          )}
          <p>
            {on
              ? 'Local apps running under your Windows account can access the open show without asking. This includes shows you open later.'
              : 'Local apps cannot connect to this window. Studio remembers this setting when you restart.'}
          </p>
          {on && (
            <small>
              {clients.length
                ? 'Connected · ' + clients.map((app) => app.name).join(', ')
                : 'Ready for local apps'}
              {reads > 0 && ' · Last read ' + last}
            </small>
          )}
        </div>
        {draft && (
          <div className="accessCard asking between">
            <b>“{draft.app}” suggested a change</b>
            <button className="soft" onClick={() => dialog('appDraft')}>
              Review draft
            </button>
          </div>
        )}
      </div>
      <Setup open={phase !== 'connected'} />
      <section>
        <h4>What apps can use</h4>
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
          Apps may send what they read to their providers{sharing.names ? ', including people’s names' : ''}.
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
          <dd>You turn off the MCP server or close Studio. Turning it off disconnects all apps.</dd>
        </dl>
      </details>
      {on && sharing.drafts && (
        <p className="accessNote">
          Try asking your app to design a blue comet in the effect designer, then ask it to add a gold trail.
        </p>
      )}
    </div>
  );
}
