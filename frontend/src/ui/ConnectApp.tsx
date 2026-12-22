import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { getBackend } from '../platform/backend';
import { closeAccess, decideAccess, openAccess, share, useAccess } from '../state/access';
import { toast, useEditor } from '../state/store';
import './connectApp.css';

function Choice({ kind, title, about }: { kind: 'names' | 'positions'; title: string; about: string }) {
  const on = useAccess((s) => s.sharing[kind]);
  return (
    <label className="accessChoice">
      <input type="checkbox" checked={on} onChange={(e) => share({ [kind]: e.target.checked })} />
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
  if (!getBackend().access) return <p>Connecting an AI app needs Studio for Windows.</p>;
  return (
    <div className="connectApp">
      <div aria-live="polite">
        {phase === 'off' ? (
          <p>
            Let an AI app on this computer answer questions about the open show, including unsaved edits. It can
            only read. It cannot change, save, play or export anything, or reach receivers.
          </p>
        ) : phase === 'waiting' ? (
          <p>
            <b>Waiting for an app.</b> Ask your AI app about the show. Studio asks you before it answers.
          </p>
        ) : phase === 'asking' ? (
          <div className="accessAsk">
            <h3>Let “{app!.name}” read this show?</h3>
            <p>
              The app chose that name itself. Allow it only if you just asked it about “{name || 'Untitled'}”. It
              keeps access until you disconnect it, open another show or close Studio.
            </p>
          </div>
        ) : (
          <p>
            <b>“{app!.name}” can read this show.</b>{' '}
            {reads
              ? `It has read ${reads} ${reads === 1 ? 'time' : 'times'}. Last was ${last}.`
              : 'It has not read yet.'}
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
