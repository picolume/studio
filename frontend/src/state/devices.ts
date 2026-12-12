import { create } from 'zustand';
import type { ReceiverInfo, ReceiverScan } from '../core/fleet';
import type { Show } from '../core/model';
import { getBackend, type UploadProgress, type UploadResult } from '../platform/backend';
import { compiled, toast, useEditor } from './store';

/**
 * Receiver state. Kept apart from the document store: none of it is part of
 * the show, and none of it is undoable.
 */
export interface DeviceState {
  supported: boolean;
  scan: ReceiverScan | null;
  scanError: string | null;
  /** Hash of the current show's show.bin; null while compiling or when it cannot compile. */
  currentHash: string | null;
  panelOpen: boolean;
  upload: {
    running: boolean;
    progress: Record<string, UploadProgress>;
    phase: string;
    last: UploadResult | null;
  };
}

const backend = getBackend();

export const useDevices = create<DeviceState>()(() => ({
  supported: backend.supportsDevices,
  scan: null,
  scanError: null,
  currentHash: null,
  panelOpen: false,
  upload: { running: false, progress: {}, phase: '', last: null },
}));

const set = useDevices.setState;
const get = useDevices.getState;

export const openPropsPanel = (open: boolean) => set({ panelOpen: open });

export async function rescan(): Promise<void> {
  if (!get().supported || get().upload.running) return;
  try {
    set({ scan: await backend.scanReceivers(), scanError: null });
  } catch (e) {
    set({ scanError: e instanceof Error ? e.message : String(e) });
  }
}

let hashSeq = 0;
async function refreshHash(show: Show) {
  const seq = ++hashSeq;
  const r = compiled(show);
  if (!r.eventCount || r.diagnostics.some((d) => d.severity === 'error')) {
    set({ currentHash: null });
    return;
  }
  try {
    const h = await backend.showHash(r.wire);
    if (seq === hashSeq) set({ currentHash: h });
  } catch {
    if (seq === hashSeq) set({ currentHash: null });
  }
}

/** Starts receiver polling and show-hash tracking. Returns a stop function. Desktop only. */
export function startDeviceWatch(): () => void {
  if (!get().supported) return () => undefined;
  let hashTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleHash = (show: Show) => {
    hashSeq++;
    set({ currentHash: null });
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => void refreshHash(show), 350);
  };
  scheduleHash(useEditor.getState().show);
  const unsubShow = useEditor.subscribe((s, prev) => {
    if (s.show !== prev.show) scheduleHash(s.show);
  });

  void rescan();
  // Faster while the props panel is open; scanning only stats a few drive letters.
  let pollTimer: ReturnType<typeof setTimeout>;
  const poll = () => {
    pollTimer = setTimeout(
      async () => {
        await rescan();
        poll();
      },
      get().panelOpen ? 1500 : 4000,
    );
  };
  poll();

  const unsubProgress = backend.onUploadProgress((p) => {
    set((s) => ({
      upload: {
        ...s.upload,
        phase: p.drive ? s.upload.phase : p.message,
        progress: p.drive ? { ...s.upload.progress, [p.drive]: p } : s.upload.progress,
      },
    }));
  });

  return () => {
    clearTimeout(hashTimer);
    clearTimeout(pollTimer);
    unsubShow();
    unsubProgress();
  };
}

export async function tagReceiver(drive: string, propId: number) {
  try {
    await backend.tagReceiver(drive, propId);
    toast(`Tagged ${drive} as prop #${propId}`);
    await rescan();
  } catch (e) {
    toast(`Could not tag ${drive}. ${e instanceof Error ? e.message : String(e)}`, 'error');
  }
}

const list = (a: string[] | null | undefined) => a ?? [];

/** Writes the current show to every receiver in upload mode, then asks them to reload. */
export async function uploadToReceivers(reviewed: ReceiverInfo[]) {
  if (get().upload.running) return;
  if (!get().supported) return toast('Uploading to receivers needs the desktop app.', 'error');
  const r = compiled(useEditor.getState().show);
  if (!r.eventCount) return toast('Add playable clips before uploading.', 'error');
  const limit = r.diagnostics.find((d) => d.severity === 'error');
  if (limit) {
    useEditor.setState((s) => ({ ui: { ...s.ui, checkOpen: true } }));
    return toast(limit.message, 'error');
  }
  set({ upload: { running: true, progress: {}, phase: 'Writing show.bin', last: null } });
  try {
    const res = await backend.uploadShow(r.wire, reviewed);
    // Per-drive progress is only meaningful while running; the summary keeps the outcome.
    set({ upload: { running: false, progress: {}, phase: '', last: res } });
    const ok = res.drives.filter((d) => d.ok).length;
    const failed = res.drives.length - ok;
    const stuck = list(res.stillMounted).length;
    const locked = list(res.reset.locked);
    if (failed)
      toast(`${failed} receiver${failed > 1 ? 's' : ''} did not take the show. See Props for details.`, 'error');
    if (locked.length)
      toast(
        `${locked.join(', ')} is open in another program (a serial monitor?). Close it, or eject that receiver by hand.`,
        'error',
      );
    else if (stuck)
      toast(
        `${stuck} receiver${stuck > 1 ? 's' : ''} still mounted. Eject ${stuck > 1 ? 'them' : 'it'} before unplugging.`,
        'error',
      );
    if (ok) toast(`Uploaded ${res.eventCount} events to ${ok} receiver${ok > 1 ? 's' : ''}.`);
  } catch (e) {
    set((s) => ({ upload: { ...s.upload, running: false, progress: {}, phase: '' } }));
    toast(`Upload failed. ${e instanceof Error ? e.message : String(e)}`, 'error');
  } finally {
    await rescan();
  }
}
