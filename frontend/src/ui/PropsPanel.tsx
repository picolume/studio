import { useMemo, useState } from 'react';
import { buildFleet, type PropRow, type PropStatus, type ReceiverInfo } from '../core/fleet';
import { receiverVersion } from '../core/compile';
import { compiled, useEditor } from '../state/store';
import { openPropsPanel, tagReceiver, uploadToReceivers, useDevices } from '../state/devices';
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

function TagControl({ drive, options, used }: { drive: string; options: number[]; used: number[] }) {
  const [value, setValue] = useState<string>('');
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= 224 && !used.includes(n);
  return (
    <span className="pair">
      <label className="u" htmlFor={`tag-${drive}`}>
        This is prop #
      </label>
      <input
        id={`tag-${drive}`}
        className="inp mono"
        placeholder={options.length ? 'ID' : '1–224'}
        list="tag-options"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ''))}
        style={{ width: 70 }}
      />
      <button
        className="sm-btn"
        title={used.includes(n) ? 'ID already connected' : 'Record this prop ID'}
        disabled={!valid}
        onClick={() => tagReceiver(drive, n)}
      >
        Tag
      </button>
    </span>
  );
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
  const used = targets.flatMap((r) => (r.propId == null ? [] : [r.propId]));
  const changed = review && (review.hash !== hash || JSON.stringify(targets) !== JSON.stringify(review.targets));
  const close = () => openPropsPanel(false);
  const needs = (r: PropRow) => r.connected && r.status !== 'current';
  const rows = fleet.rows.filter((r) =>
    filter === 'all' ? true : filter === 'connected' ? r.connected : needs(r),
  );
  const needCount = fleet.connectedCount - fleet.connectedCurrent;
  const taggable = fleet.rows.filter((r) => r.inShow && !r.connected).map((r) => r.propId);
  const last = upload.last;

  return (
    <div className="overlay" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="scrim" style={{ background: 'rgba(5,8,12,.35)' }} onClick={close} />
      <aside className="drawer" role="dialog" aria-label="Props">
        <div className="drawer-head">
          <div>
            <h2>Props</h2>
            <p>Receivers plugged in over USB, and the show each one last held</p>
          </div>
          <button className="x" aria-label="Close" autoFocus onClick={close}>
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
                  <span>Not tagged</span>
                </div>
              </div>

              {scanError && <div className="note-box">Scan failed. {scanError}</div>}
              {review ? (
                <div className="note-box" style={{ marginBottom: 12 }}>
                  <b>
                    Replace show.bin on {review.targets.length} receiver{review.targets.length === 1 ? '' : 's'}{' '}
                    with “{show.name}”?
                  </b>
                  <p>
                    Lighting file <code>{review.hash}</code> · Compare this code with the printed run sheet.
                  </p>
                  <p>
                    {review.targets
                      .map((t) => t.drive + ' ' + (t.propId === null ? 'Untagged' : '#' + t.propId))
                      .join(' · ')}
                  </p>
                  {review.targets.some((t) => t.propId === null) && (
                    <p>Untagged receivers will also be overwritten. Confirm their physical IDs.</p>
                  )}
                  {receiverVersion(compiled(show).wire.events) > 3 && (
                    <p className="warning">
                      This show needs v{receiverVersion(compiled(show).wire.events)} firmware on every receiver.
                      Studio cannot detect firmware versions.
                    </p>
                  )}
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
                      disabled={!!changed || !!scanError || upload.running}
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
                  <b>Duplicate prop IDs · #{fleet.duplicateProps.join(', #')}</b> Verify the physical IDs and
                  correct the tags below. Device-reported IDs must be changed on the receiver.
                </div>
              )}

              {last && !upload.running && (
                <div className="note-box" style={{ marginBottom: 10 }}>
                  <b>Last upload:</b> {last.drives.filter((d) => d.ok).length} of {last.drives.length} receivers
                  took the show. Lighting file <code>{last.hash}</code>
                  {last.drives
                    .filter((d) => !d.ok)
                    .map((d) => (
                      <div key={d.drive}>
                        {d.drive}: {d.error}
                      </div>
                    ))}
                  {(last.reset.locked ?? []).length > 0 && (
                    <div>
                      {(last.reset.locked ?? []).join(', ')} could not be reloaded because another program has the
                      port open.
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

              {!review && !upload.running && targets.some((t) => t.idSource !== 'device') && (
                <div style={{ marginBottom: 14 }}>
                  <datalist id="tag-options">
                    {taggable.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                  {targets.some((t) => t.propId !== null && t.idSource !== 'device') && (
                    <details open={fleet.duplicateProps.length > 0 || undefined}>
                      <summary style={{ cursor: 'pointer' }}>Correct a receiver tag</summary>
                      <p>Tags identify drives in Studio. Set the physical ID on the receiver itself.</p>
                      {targets
                        .filter((t) => t.propId !== null && t.idSource !== 'device')
                        .map((t) => (
                          <div
                            className="issue"
                            key={t.drive + '-' + t.propId}
                            style={{ gridTemplateColumns: '64px 1fr auto' }}
                          >
                            <span className="mono">{t.drive}</span>
                            <span>Tagged #{t.propId}</span>
                            <TagControl drive={t.drive} options={taggable} used={used} />
                          </div>
                        ))}
                    </details>
                  )}
                  {fleet.untagged.length > 0 && (
                    <>
                      <span className="lbl" style={{ display: 'block', marginBottom: 6 }}>
                        Receivers to identify
                      </span>
                      {fleet.untagged.map((r) => (
                        <div key={r.drive} className="issue" style={{ gridTemplateColumns: '64px 1fr auto' }}>
                          <span className="mono">{r.drive}</span>
                          <p style={{ margin: 0 }}>
                            {r.showHash
                              ? r.showHash === hash
                                ? 'Holds this show.'
                                : 'Holds a different show.'
                              : 'Holds no show.'}{' '}
                            Check the prop number on its screen, then tag it.
                          </p>
                          <TagControl drive={r.drive} options={taggable} used={used} />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}

              {fleet.bootloader.map((r) => (
                <div key={r.drive} className="note-box" style={{ marginBottom: 10 }}>
                  <b>{r.drive}</b> is in firmware-update mode. If this is your receiver, reconnect it while holding
                  CONFIG to upload a show.
                </div>
              ))}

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
                                  <span className="sdot" style={{ background: r.sectionColor, borderRadius: 2 }} />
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
                                title={r.fromLedger ? 'From the last time Studio saw this receiver' : undefined}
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
                Studio tells receivers apart by a PICOLUME.TXT file it writes to each one when you tag it. Props
                that are not plugged in show what Studio saw last time.
              </p>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
