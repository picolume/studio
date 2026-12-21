import { useMemo, useState } from 'react';
import { buildFleet, receiverIssue, type PropRow, type PropStatus, type ReceiverInfo } from '../core/fleet';
import { RECEIVER_FORMAT } from '../core/compile';
import { ReceiverTools } from './ReceiverTools';
import { useEditor } from '../state/store';
import { openPropsPanel, uploadToReceivers, useDevices } from '../state/devices';
import { Icon } from './icons';
import { openRoster } from './RosterEditor';

const STATUS: Record<PropStatus, { label: string; dot: string }> = {
  current: { label: 'Current show', dot: 'current' },
  outdated: { label: 'Older show', dot: 'outdated' },
  empty: { label: 'No show', dot: 'outdated' },
  unknown: { label: 'Unknown', dot: 'offline' },
};

function ago(iso: string | null): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString();
}

type Filter = 'all' | 'connected' | 'needs';

export function PropsPanel() {
  const open = useDevices((s) => s.panelOpen);
  return open ? <ReceiverDrawer /> : null;
}
function ReceiverDrawer() {
  const [review, setReview] = useState<{ hash: string; targets: ReceiverInfo[] } | null>(null);
  const scanError = useDevices((s) => s.scanError);
  const supported = useDevices((s) => s.supported);
  const scan = useDevices((s) => s.scan);
  const hash = useDevices((s) => s.currentHash);
  const upload = useDevices((s) => s.upload);
  const show = useEditor((s) => s.show);
  const [filter, setFilter] = useState<Filter>('all');
  const fleet = useMemo(() => buildFleet(show, scan, hash), [show, scan, hash]);

  const targets = scan?.receivers.filter((r) => r.mode === 'upload') ?? [];
  const blocked = targets.flatMap((r) => {
    const issue = receiverIssue(r);
    return issue ? [{ receiver: r, issue }] : [];
  });
  const changed = review && (review.hash !== hash || JSON.stringify(targets) !== JSON.stringify(review.targets));
  const close = () => {
    if (!busy) openPropsPanel(false);
  };
  const needs = (r: PropRow) => r.connected && r.status !== 'current';
  const rows = fleet.rows.filter((r) =>
    filter === 'all' ? true : filter === 'connected' ? r.connected : needs(r),
  );
  const needCount = fleet.connectedCount - fleet.connectedCurrent;
  const [mode, tab] = useState<'Show' | 'Light test' | 'Firmware'>('Show');
  const [busy, setBusy] = useState(false);
  const last = upload.last;

  return (
    <div className="overlay" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="scrim" style={{ background: 'rgba(5,8,12,.35)' }} onClick={close} />
      <aside className="drawer" role="dialog" aria-label="Props">
        <div className="drawer-head">
          <div>
            <h2>Receivers</h2>
            <p>Receivers plugged in over USB, and the show each one last held</p>
          </div>
          <button className="x" aria-label="Close" disabled={busy} autoFocus onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="drawer-body">
          {!supported ? (
            <div className="note-box">
              Use the Windows app to connect receivers over USB. In this browser, choose Export to download
              show.bin.
            </div>
          ) : (
            <>
              <div className="dev-tools">
                <div className="seg" aria-label="Receiver tools">
                  {(['Show', 'Light test', 'Firmware'] as const).map((m) => (
                    <button
                      key={m}
                      disabled={busy || upload.running}
                      className={mode === m ? 'on' : ''}
                      aria-pressed={mode === m}
                      onClick={() => {
                        setReview(null);
                        tab(m);
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <b style={{ marginLeft: 'auto' }}>Show format v{RECEIVER_FORMAT}</b>
              </div>
              {scanError && <div className="note-box">Scan failed. {scanError}</div>}
              {mode !== 'Show' ? (
                <ReceiverTools mode={mode} scan={scanError ? null : scan} busy={busy} setBusy={setBusy} />
              ) : (
                <>
                  <div className="stats">
                    <div className={`stat ${fleet.showCurrent === fleet.showTotal ? 'ok' : 'warn'}`}>
                      <b>
                        {fleet.showCurrent}/{fleet.showTotal}
                      </b>
                      <span>Props with this show</span>
                    </div>
                    <div className="stat">
                      <b>{fleet.connectedCount}</b>
                      <span>Connected now</span>
                    </div>
                    <div className={`stat ${needCount ? 'warn' : 'mut'}`}>
                      <b>{needCount}</b>
                      <span>Connected, need upload</span>
                    </div>
                    <div className={`stat ${fleet.untagged.length ? 'warn' : 'mut'}`}>
                      <b>{fleet.untagged.length}</b>
                      <span>No ID</span>
                    </div>
                  </div>

                  {(!!blocked.length || !!fleet.bootloader.length) && (
                    <div className="note-box">
                      {!!blocked.length && (
                        <>
                          <b>Upload paused for all receivers</b>
                          {blocked.map(({ receiver: r, issue }) => (
                            <p className="warning" key={r.drive}>
                              {r.propId == null ? 'Unknown prop' : 'Prop #' + r.propId} · {r.drive} · {issue}
                            </p>
                          ))}
                          <p>Check or disconnect these receivers, then review the upload again.</p>
                        </>
                      )}
                      {!!fleet.bootloader.length && (
                        <p>{fleet.bootloader.length} USB bootloader drive(s) connected.</p>
                      )}
                      <button
                        className="soft"
                        onClick={() => {
                          setReview(null);
                          tab('Firmware');
                        }}
                      >
                        Manage firmware
                      </button>
                    </div>
                  )}
                  {review ? (
                    <div className="note-box" style={{ marginBottom: 12 }}>
                      <b>
                        Replace show.bin on {review.targets.length} receiver
                        {review.targets.length === 1 ? '' : 's'} with “{show.name}”?
                      </b>
                      <p>
                        Lighting file <code>{review.hash}</code> · Compare this code with the printed run sheet.
                      </p>
                      <p>{review.targets.map((t) => t.drive + ' ' + '#' + t.propId).join(' · ')}</p>

                      <p>All reviewed receivers reported support for v{RECEIVER_FORMAT}.</p>
                      {scan?.serialPorts.length !== targets.length && (
                        <p>After upload, eject the drives in Windows and reconnect without CONFIG.</p>
                      )}
                      {show.performers.some((p) => (p.propId ?? 0) > 20) && (
                        <p>Standard firmware selects IDs 1–20. Check firmware support for higher IDs.</p>
                      )}
                      {review.targets.some(
                        (t) => t.propId !== null && !show.performers.some((p) => p.propId === t.propId),
                      ) && <p>Some IDs are outside this show and will receive no lights.</p>}
                      {changed && <p>The show or connected receivers changed. Cancel and review again.</p>}
                      <div className="dev-tools">
                        <button className="pill-btn" onClick={() => setReview(null)}>
                          Cancel
                        </button>
                        <button
                          className="pill-btn primary"
                          disabled={!!blocked.length || !!changed || !!scanError || upload.running}
                          onClick={() => {
                            setReview(null);
                            void uploadToReceivers(review.targets);
                          }}
                        >
                          Replace and upload
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="dev-tools">
                      <button
                        className="pill-btn primary"
                        disabled={
                          upload.running ||
                          !!blocked.length ||
                          targets.length === 0 ||
                          !hash ||
                          !!scanError ||
                          fleet.duplicateProps.length > 0
                        }
                        onClick={() => hash && setReview({ hash, targets })}
                      >
                        <Icon name="download" size={13} />
                        {upload.running
                          ? 'Uploading…'
                          : fleet.connectedCount
                            ? `Review upload · ${targets.length} receiver${targets.length > 1 ? 's' : ''}`
                            : 'No receivers connected'}
                      </button>
                      <span style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>
                        {upload.running
                          ? upload.phase
                          : !hash
                            ? 'Fix the show check errors to upload.'
                            : 'Hold CONFIG on a receiver while plugging it in to put it in upload mode.'}
                      </span>
                    </div>
                  )}

                  {fleet.duplicateProps.length > 0 && (
                    <div className="note-box" style={{ borderColor: 'var(--bad)', marginBottom: 10 }}>
                      <b>Duplicate prop IDs · #{fleet.duplicateProps.join(', #')}</b> Change duplicate IDs on the
                      receivers.
                    </div>
                  )}

                  {last && !upload.running && (
                    <div className="note-box" style={{ marginBottom: 10 }}>
                      <b>Last upload:</b> {last.drives.filter((d) => d.ok).length} of {last.drives.length}{' '}
                      receivers took the show. Lighting file <code>{last.hash}</code>
                      {last.drives
                        .filter((d) => !d.ok)
                        .map((d) => (
                          <div key={d.drive}>
                            {d.drive}: {d.error}
                          </div>
                        ))}
                      {(last.reset.locked ?? []).length > 0 && (
                        <div>
                          {(last.reset.locked ?? []).join(', ')} could not be reloaded because another program has
                          the port open.
                        </div>
                      )}
                      {(last.stillMounted ?? []).length > 0 && (
                        <div>
                          Still mounted: {(last.stillMounted ?? []).join(', ')}. Eject in Windows, then reconnect
                          without holding CONFIG.
                        </div>
                      )}
                    </div>
                  )}

                  <div className="dev-tools">
                    <button
                      className="sm-btn"
                      onClick={() => {
                        openPropsPanel(false);
                        openRoster();
                      }}
                    >
                      Edit roster…
                    </button>
                    <div className="seg" role="radiogroup" aria-label="Filter props">
                      {(
                        [
                          ['all', 'All'],
                          ['connected', 'Connected'],
                          ['needs', 'Needs upload'],
                        ] as const
                      ).map(([v, l]) => (
                        <button
                          key={v}
                          role="radio"
                          aria-checked={filter === v}
                          className={filter === v ? 'on' : ''}
                          onClick={() => setFilter(v)}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Prop</th>
                          <th>Performer</th>
                          <th>Hardware</th>
                          <th>Connection</th>
                          <th>Firmware</th>
                          <th>Show</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => {
                          const prog = r.drive ? upload.progress[r.drive] : undefined;
                          const st = STATUS[r.status];
                          return (
                            <tr key={r.propId}>
                              <td className="num">#{String(r.propId).padStart(2, '0')}</td>
                              <td>
                                {r.performer ? (
                                  <span className="st">
                                    {r.sectionColor && (
                                      <span
                                        className="sdot"
                                        style={{ background: r.sectionColor, borderRadius: 2 }}
                                      />
                                    )}
                                    {r.performer}
                                  </span>
                                ) : (
                                  <span style={{ color: 'var(--fg-3)' }}>Not in this show</span>
                                )}
                              </td>
                              <td style={{ color: r.profile || !r.inShow ? undefined : 'var(--bad)' }}>
                                {r.profile ?? (r.inShow ? 'No profile' : '—')}
                              </td>
                              <td>
                                {r.connected ? (
                                  <span className="mono">{r.drive}</span>
                                ) : (
                                  <span style={{ color: 'var(--fg-3)' }}>
                                    {r.lastSeen ? `Seen ${ago(r.lastSeen)}` : 'Never seen'}
                                  </span>
                                )}
                              </td>
                              <td className="num">{r.firmware || '—'}</td>
                              <td>
                                {prog && prog.state !== 'finished' ? (
                                  <span className="st">
                                    <span
                                      className={`sdot ${prog.state === 'failed' ? 'outdated' : prog.state === 'done' ? 'current' : 'uploading'}`}
                                    />
                                    {prog.state === 'writing'
                                      ? 'Writing…'
                                      : prog.state === 'done'
                                        ? 'Written'
                                        : prog.message}
                                  </span>
                                ) : (
                                  <span
                                    className="st"
                                    title={
                                      r.fromLedger ? 'From the last time Studio saw this receiver' : undefined
                                    }
                                  >
                                    <span className={`sdot ${st.dot}`} />
                                    {st.label}
                                    {r.fromLedger ? ' (last seen)' : ''}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {!rows.length && (
                          <tr>
                            <td colSpan={6} style={{ color: 'var(--fg-3)' }}>
                              Nothing to show for this filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <p style={{ color: 'var(--fg-3)', fontSize: 12, marginTop: 10 }}>
                    Connected receivers report their own prop ID and firmware. Disconnected rows show the last
                    recorded values.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
