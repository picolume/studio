import { useEffect, useState } from 'react';
import { compatible, declared, receiverIssue, type ReceiverScan, type ReceiverInfo } from '../core/fleet';
import { LAYERED_FORMAT } from '../core/layered';
import { profileLights, routes } from '../core/props';
import { getBackend } from '../platform/backend';
import { rescan } from '../state/devices';
import { useEditor } from '../state/store';
import { Color } from './Color';
import './receiver.css';

type Props = {
  mode: 'Firmware' | 'Light test';
  scan: ReceiverScan | null;
  busy: boolean;
  setBusy: (busy: boolean) => void;
};
/** What the firmware in this Studio plays. */
const current = { format: LAYERED_FORMAT };
export function ReceiverTools({ mode, scan, busy, setBusy }: Props) {
  const all = scan?.receivers ?? [];
  const targets = all.filter((t) => t.mode === 'upload');
  const boot = all.filter((t) => t.mode === 'bootloader');
  const bundle = scan?.bundle;
  const target = boot.length === 1 && boot[0]!.board === 'RPI-RP2' ? boot[0] : undefined;
  const [review, confirm] = useState<string>();
  const [status, report] = useState('');
  const [board, choose] = useState('');
  const selected =
    targets.find((t) => t.board === board) ?? (!board ? targets.find((t) => compatible(t)) : undefined);
  const show = useEditor((s) => s.show);
  const profileId = show.performers.find((p) => p.propId != null && p.propId === selected?.propId)?.profileId;
  const profile = show.profiles.find((p) => p.id === profileId);
  const [index, pick] = useState(-1);
  const [pattern, select] = useState(2);
  const [color, paint] = useState('#38ceff');
  const [running, run] = useState('');
  const parts = profile?.design?.parts ?? [];
  const count = parts[index]?.leds ?? profile?.ledCount ?? 0;
  const offset = index < 0 ? 0 : parts.slice(0, index).reduce((n, p) => n + p.leds, 0);
  const identity = target && bundle ? target.drive + bundle.sha256 : '';
  useEffect(() => {
    confirm(undefined);
  }, [identity, mode]);
  useEffect(() => {
    pick(-1);
    report('');
  }, [selected?.board, profileId, mode]);
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => run(''), 5000);
    return () => clearTimeout(timer);
  }, [running]);
  async function perform(action: () => Promise<void>, message: string) {
    setBusy(true);
    report('');
    try {
      await action();
      report(message);
    } catch (e) {
      report(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      confirm(undefined);
      void rescan();
    }
  }
  async function test(t: ReceiverInfo, command: number) {
    if (!profile || !t.testPort) return;
    await perform(
      async () => {
        await getBackend().testReceiver(t, {
          pattern: command,
          total: profile.ledCount,
          type: profile.ledType,
          order: profile.colorOrder,
          cap: profile.brightnessCap,
          offset,
          count,
          color,
        });
        run(command ? t.board! : '');
      },
      command
        ? 'Prop #' + t.propId + ' confirmed the test on LEDs ' + (offset + 1) + '–' + (offset + count) + '.'
        : 'Receiver confirmed stop.',
    );
  }
  const canTest = selected && compatible(selected) && selected.testPort && profile;
  const points = profile
    ? profileLights(profile.design ?? { points: routes.Staff, parts: [] }, profile.ledCount)
    : [];
  return (
    <div className="receiverTools">
      {bundle?.sha256 === 'simulated' && <p className="warning">Simulated USB devices · no hardware connected</p>}
      {status && (
        <div className="note-box" role="status">
          {status}
        </div>
      )}
      {mode === 'Firmware' ? (
        <>
          <h3>Receiver firmware</h3>
          <p>Connect a receiver while holding CONFIG to check its version and show format.</p>
          {targets.map((r) => (
            <div className="receiverRow" key={r.drive}>
              <span>
                {r.drive} · {r.propId ? 'Prop #' + r.propId : 'Unknown prop'}
              </span>
              <span>{[r.firmware || 'Unreported', declared(r)].filter(Boolean).join(' · ')}</span>
              <b className={compatible(r, current) ? 'ready' : 'warning'}>
                {receiverIssue(r) ?? (compatible(r, current) ? 'Up to date' : 'Update available')}
              </b>
            </div>
          ))}
          <div className="serviceCard">
            <div className="between">
              <h3>Install on Raspberry Pi Pico</h3>
              <b>{bundle ? 'v' + bundle.version : 'No bundled image'}</b>
            </div>
            <p>RP2040 · 2 MB flash · 1 MB filesystem</p>
            {bundle ? (
              <>
                <p>
                  Keep a saved copy of the show. Eject the receiver, unplug it, then hold BOOTSEL while connecting
                  it. Connect only one board in BOOTSEL mode.
                </p>
                {boot.length > 1 ? (
                  <p className="warning">Disconnect the other bootloader drives to continue.</p>
                ) : !target ? (
                  <p>
                    {boot.length
                      ? 'Unrecognized board. Only an RP2040 Pico is supported.'
                      : 'Waiting for a Pico in BOOTSEL mode…'}
                  </p>
                ) : (
                  <>
                    <b>
                      {target.drive} · {target.board}
                    </b>
                    <details>
                      <summary>Bundled image SHA-256</summary>
                      <code>{bundle.sha256}</code>
                    </details>
                    {review === identity ? (
                      <>
                        <p className="warning">
                          Replace the firmware on {target.drive} with PicoLume Receiver {bundle.version}? BOOTSEL
                          cannot identify the prop. Confirm this board is a PicoLume receiver. A remote or another
                          Pico would lose its program.
                        </p>
                        <div className="inline">
                          <button className="soft" disabled={busy} onClick={() => confirm(undefined)}>
                            Cancel
                          </button>
                          <button
                            className="primary"
                            disabled={busy}
                            onClick={() =>
                              perform(
                                () => getBackend().installReceiver(target, bundle.sha256),
                                'Image sent. After the board restarts, reconnect holding CONFIG and check that it shows ' +
                                  bundle.version +
                                  ' above.',
                              )
                            }
                          >
                            {busy ? 'Sending…' : 'Install on ' + target.drive}
                          </button>
                        </div>
                      </>
                    ) : (
                      <button className="soft" disabled={busy} onClick={() => confirm(identity)}>
                        Review installation
                      </button>
                    )}
                  </>
                )}
              </>
            ) : (
              <p>
                This build has no validated receiver image. Build with the receiver bundle to enable installation.
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <h3>Test a prop</h3>
          <p>
            Hold CONFIG while connecting the receiver. Use the strip’s normal power supply. Tests end after five
            seconds and leave show.bin unchanged.
          </p>
          <div className="serviceCard">
            <label>
              Receiver
              <select
                className="inp"
                disabled={busy || !!running}
                value={selected?.board ?? ''}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="" disabled>
                  Select a receiver
                </option>
                {targets
                  .filter((t) => compatible(t))
                  .map((t) => (
                    <option key={t.drive} value={t.board}>
                      Prop #{t.propId} · {t.drive} · {t.testPort || 'No serial match'}
                    </option>
                  ))}
              </select>
            </label>
            {!selected ? (
              <p>Connect a receiver or check Firmware.</p>
            ) : !profile ? (
              <p className="warning">Assign a hardware profile to this prop in Roster &amp; hardware first.</p>
            ) : (
              <>
                <div className="testGrid">
                  <svg viewBox="0 0 480 320" aria-label="Test range">
                    {points.map(
                      (p, i) =>
                        p && (
                          <circle
                            key={i}
                            cx={p.x}
                            cy={p.y}
                            r={5}
                            fill={i >= offset && i < offset + count ? color : '#434958'}
                          />
                        ),
                    )}
                  </svg>
                  <div>
                    <b>
                      {profile.name} · {profile.ledCount} LEDs
                    </b>
                    <label>
                      Part
                      <select
                        className="inp"
                        disabled={busy || !!running}
                        value={index}
                        onChange={(e) => pick(+e.target.value)}
                      >
                        <option value={-1}>Whole strip</option>
                        {parts.map((p, i) => (
                          <option key={i} value={i}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Pattern
                      <select
                        className="inp"
                        disabled={busy || !!running}
                        value={pattern}
                        onChange={(e) => select(+e.target.value)}
                      >
                        <option value={2}>Chase</option>
                        <option value={1}>First and last</option>
                        <option value={3}>Evenly spaced</option>
                      </select>
                    </label>
                  </div>
                </div>
                <Color label="Test color" value={color} change={paint} />
                <p>
                  LEDs {offset + 1}–{offset + count} · up to 16 lit at once ·{' '}
                  {Math.round((Math.min(profile.brightnessCap, 24) * 100) / 255)}% brightness cap
                </p>
                {!selected.testPort && (
                  <p className="warning">
                    No matching USB serial port. Close any serial monitor and reconnect this receiver.
                  </p>
                )}
                {!profile.brightnessCap && <p className="warning">The profile brightness is zero.</p>}
                <button
                  className={running ? 'soft' : 'primary'}
                  disabled={
                    busy || !canTest || !profile.brightnessCap || (!!running && running !== selected.board)
                  }
                  onClick={() => test(selected, running ? 0 : pattern)}
                >
                  {busy ? 'Sending…' : running ? 'Stop test' : 'Run 5-second test'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
