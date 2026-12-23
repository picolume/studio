import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Sharing } from '../core/access';
import { getBackend } from '../platform/backend';
import { closeAccess, decideAccess, openAccess, share, useAccess } from '../state/access';
import { useDrafts } from '../state/appDrafts';
import { toast, useEditor } from '../state/store';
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

function Setup() {
  const [command, setCommand] = useState<string[]>([]);
  useEffect(() => {
    void getBackend()
      .access?.command()
      .then(setCommand)
      .catch(() => {});
  }, []);
  const [program, ...args] = command;
  const config = JSON.stringify({ mcpServers: { 'picolume-studio': { command: program, args } } }, null, 2);
  return (
    <details className="accessSetup">
      <summary>Set up your AI app the first time</summary>
      <p>
        Your app needs to support local MCP servers. Add this to its MCP settings and restart it. Studio does not
        change settings in other apps.
      </p>
      {program && (
        <>
          <pre>{config}</pre>
          <button
            className="soft"
            onClick={() =>
              void navigator.clipboard.writeText(config).then(
                () => toast('Copied'),
                () => toast('Select the text and copy it.', 'error'),
              )
            }
          >
            <Copy />
            Copy
          </button>
        </>
      )}
    </details>
  );
}

export function ConnectApp() {
  const { phase, app, reads, last, sharing } = useAccess();
  const name = useEditor((s) => s.show.name);
  const draft = useDrafts((s) => s.waiting);
  if (!getBackend().access) return <p>Connecting an AI app needs Studio for Windows.</p>;
  return (
    <div className="connectApp">
      <div aria-live="polite">
        {phase === 'off' ? (
          <p>
            Let an AI app on this computer answer questions about the open show, including unsaved edits. If you
            choose, it can also suggest changes for you to review. It cannot change, save or export anything, or
            reach receivers.
          </p>
        ) : phase === 'waiting' ? (
          <p>
            <b>Waiting for an app.</b> Ask your AI app about the show. Studio asks you before it answers.
          </p>
        ) : phase === 'asking' ? (
          <div className="accessAsk">
            <h3>
              Let “{app!.name}” read this show{sharing.drafts ? ' and suggest changes' : ''}?
            </h3>
            <p>
              The app chose that name itself. Allow it only if you just asked it about “{name || 'Untitled'}”. It
              keeps access until you disconnect it, open another show or close Studio.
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
      <section>
        <h4>What it can read</h4>
        <p>
          Lengths, cue times, effects and colors, who is in which group by number, prop IDs, light counts and the
          show check.
        </p>
        <Choice
          kind="names"
          title="Names"
          about="The show, performers, sections, groups, tracks, props, marks and phrases."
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
          about="You see each change before anything happens. Only you can apply it, and one Undo takes it back."
        />
        <Choice
          kind="playback"
          title="Play previews"
          about="It can play its waiting draft on this screen, with sound."
          disabled={!sharing.drafts}
        />
      </section>
      {phase === 'off' ? (
        <button className="primary" onClick={() => void openAccess()}>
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
      {phase !== 'connected' && phase !== 'asking' && <Setup />}
    </div>
  );
}
