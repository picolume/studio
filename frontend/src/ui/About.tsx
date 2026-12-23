import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { version } from '../../package.json';
import { getBackend } from '../platform/backend';
import { problemReport } from '../state/problems';
import { checkForUpdates, newerVersion, setAutoUpdates, useUpdates } from '../state/updates';
import { toast } from '../state/store';
import type { Host } from '../platform/backend';

export async function copyReport(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
    return true;
  } catch {
    toast('Could not copy. Select the text and press Ctrl+C.', 'error');
    return false;
  }
}

export function About() {
  const { host } = getBackend();
  const [report, load] = useState<string>();
  useEffect(() => void problemReport().then(load), []);
  return (
    <>
      <div className="aboutTitle">
        <img src="./studio.svg" alt="" />
        <div>
          <b>PicoLume Studio</b>
          <span>Version {version}</span>
        </div>
      </div>
      {host ? <Updates host={host} /> : <p>Studio in a browser is always the published version.</p>}
      <h4>Problems</h4>
      {report ? (
        <>
          <p>
            {host ? 'Studio keeps this log on this computer.' : 'This list is gone when you close the page.'} It is
            never sent anywhere. It can contain file names, so read it before you share it.
          </p>
          <textarea className="problemLog" readOnly aria-label="Problem log" value={report} />
          <button className="soft" onClick={() => void copyReport(report)}>
            Copy
          </button>
        </>
      ) : (
        <p>{report === undefined ? 'Loading…' : 'Nothing has gone wrong so far.'}</p>
      )}
      <p className="aboutLegal">Free software under the GNU General Public License, version 3.</p>
    </>
  );
}

function Updates({ host }: { host: Host }) {
  const updates = useUpdates();
  const newer = newerVersion(updates);
  return (
    <>
      <h4>Updates</h4>
      <p role="status">
        {updates.phase === 'checking'
          ? 'Checking…'
          : updates.phase === 'failed'
            ? updates.error
            : newer
              ? `Version ${newer} is available. Save your show and close Studio before you replace it.`
              : updates.checked
                ? `You have the newest version. Checked ${new Date(updates.checked).toLocaleString()}.`
                : 'Studio has not checked yet.'}
      </p>
      <div className="inline">
        {newer && (
          <button className="primary" onClick={() => void host.openDownloads()}>
            <Download />
            Open download page
          </button>
        )}
        <button
          className="soft"
          disabled={updates.phase === 'checking'}
          onClick={() => void checkForUpdates(host)}
        >
          Check now
        </button>
      </div>
      <label className="inline aboutAuto">
        <input type="checkbox" checked={updates.auto} onChange={(e) => setAutoUpdates(e.target.checked)} />
        Check once a day
      </label>
      <p>GitHub receives your IP address when Studio requests the version list. Your show stays on this PC.</p>
    </>
  );
}
