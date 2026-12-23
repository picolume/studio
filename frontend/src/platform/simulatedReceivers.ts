import type { WireShow } from '../core/compile';
import type { ReceiverInfo, ReceiverRecord, ReceiverScan } from '../core/fleet';
import type { Backend, UploadProgress, UploadResult } from './backend';

/**
 * Development aid: pretend receivers are plugged in, so the props panel and
 * upload flow can be worked on without hardware. Enabled only in `npm run dev`
 * with ?simulate-receivers in the URL. Never part of a production build path.
 */

function hashWire(w: WireShow): string {
  const s = JSON.stringify(w);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0') + 'sim0';
}

/** `ready` has three up-to-date receivers, `update` has one to install on. The rest is a mixed bag. */
export function withSimulatedReceivers(base: Backend, scene = ''): Backend {
  let receivers: ReceiverInfo[] = [
    {
      drive: 'E:/',
      mode: 'upload',
      propId: 1,
      idSource: 'studio',
      firmware: '0.2.0',
      showHash: 'olderhash',
      showSize: 6000,
    },
    {
      drive: 'F:/',
      mode: 'upload',
      propId: 2,
      idSource: 'studio',
      firmware: '0.2.0',
      showHash: 'olderhash',
      showSize: 6000,
    },
    { drive: 'G:/', mode: 'upload', propId: 17, idSource: 'device', firmware: '0.2.1', showHash: '', showSize: 0 },
    { drive: 'H:/', mode: 'upload', propId: null, idSource: '', firmware: '', showHash: '', showSize: 0 },
    { drive: 'I:/', mode: 'bootloader', propId: null, idSource: '', firmware: '', showHash: '', showSize: 0 },
  ];
  receivers.forEach((r, i) => {
    if (r.mode === 'bootloader') {
      r.board = 'RPI-RP2';
      return;
    }
    if (i < 3)
      Object.assign(r, {
        idSource: 'device',
        format: 5,
        firmware: '0.3.0',
        board: '000000000000000' + i,
        testPort: 'COM' + (i + 5),
      });
  });
  if (scene === 'ready')
    receivers = receivers.slice(0, 3).map((r) => ({ ...r, firmware: '0.4.0', formats: [5, 7] }));
  if (scene === 'update') receivers = [receivers[0]!, receivers[4]!];
  const known = new Map<number, ReceiverRecord>([
    [
      33,
      {
        propId: 33,
        showHash: 'olderhash',
        firmware: '0.1.0',
        lastSeen: new Date(Date.now() - 3 * 864e5).toISOString(),
      },
    ],
  ]);
  const listeners = new Set<(p: UploadProgress) => void>();
  const emit = (p: UploadProgress) => listeners.forEach((l) => l(p));
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const observe = () => {
    for (const r of receivers)
      if (r.mode === 'upload' && r.propId != null)
        known.set(r.propId, {
          propId: r.propId,
          showHash: r.showHash,
          firmware: r.firmware,
          lastSeen: new Date().toISOString(),
        });
  };

  return {
    ...base,
    supportsDevices: true,
    async showHash(w) {
      return hashWire(w);
    },
    async scanReceivers(): Promise<ReceiverScan> {
      observe();
      return {
        bundle: { version: '0.4.0', sha256: 'simulated' },
        receivers: receivers.map((r) => ({ ...r })),
        serialPorts: receivers.filter((r) => r.mode === 'upload').map((_, i) => ({ name: `COM${5 + i}` })),
        known: [...known.values()],
      };
    },
    async installReceiver(r) {
      await sleep(350);
      const i = receivers.findIndex((x) => x.mode === 'bootloader' && x.drive === r.drive);
      if (i >= 0) receivers.splice(i, 1);
    },
    async testReceiver() {
      await sleep(150);
    },
    async tagReceiver(drive, propId) {
      const r = receivers.find((x) => x.drive === drive);
      if (!r) throw new Error(`${drive} is not a connected receiver`);
      if (r.idSource === 'device')
        throw new Error('this receiver reports its own prop ID; change it on the receiver');
      r.propId = propId;
      r.idSource = 'studio';
    },
    async uploadShow(w, reviewed): Promise<UploadResult> {
      const hash = hashWire(w);
      const targets = receivers.filter((r) => r.mode === 'upload');
      if (JSON.stringify(targets) !== JSON.stringify(reviewed))
        throw new Error('Connected receivers changed. Review the drives again.');
      if (!targets.length) throw new Error('no receivers are in upload mode');
      const drives: UploadResult['drives'] = [];
      for (const r of targets) {
        emit({ drive: r.drive, state: 'writing', message: 'Writing show.bin' });
        await sleep(450);
        r.showHash = hash;
        r.showSize =
          1808 +
          w.events.length * 52 +
          w.events.reduce((n, e) => n + (e.keys?.length ?? 0) * 10, 0) +
          (w.cues.some((c) => c !== null) ? 32 : 0);
        if (r.propId != null)
          known.set(r.propId, {
            propId: r.propId,
            showHash: hash,
            firmware: r.firmware,
            lastSeen: new Date().toISOString(),
            uploadedAt: new Date().toISOString(),
          });
        drives.push({ drive: r.drive, propId: r.propId, ok: true, error: '' });
        emit({ drive: r.drive, state: 'done', message: 'Written' });
      }
      emit({ drive: '', state: 'reloading', message: `Asking ${targets.length} receivers to reload` });
      await sleep(800);
      emit({ drive: '', state: 'finished', message: '' });
      return {
        hash,
        eventCount: w.events.length,
        drives,
        reset: { sent: targets.map((_, i) => `COM${5 + i}`), locked: [], failed: [] },
        stillMounted: [],
      };
    },
    onUploadProgress(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}
