import type { AudioRef, Show } from '../core/model';
import { compareVersions, putBack, type MusicFiles, type VersionRow } from '../core/handoff';
import { readShowFile } from '../core/openFile';
import { getBackend } from '../platform/backend';
import { edit, useEditor } from './store';

const filesOf = (audio: AudioRef | null) => (audio ? (audio.segments?.map((s) => s.file) ?? [audio.file]) : []);

/** Recognizes each music file by its contents. Null when any of them cannot be read. */
async function contents(
  audio: AudioRef | null,
  read: (file: string) => Promise<ArrayBuffer>,
): Promise<MusicFiles> {
  try {
    const out: string[] = [];
    for (const file of filesOf(audio)) {
      const digest = await crypto.subtle.digest('SHA-256', await read(file));
      out.push(Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(''));
    }
    return out;
  } catch {
    return null;
  }
}

export interface ChosenVersion {
  name: string;
  show: Show;
  /** The open show it was compared with. */
  against: Show;
  rows: VersionRow[];
  /** Whether the open recording can stay when this version is put back. */
  sameMusic: boolean;
}

/** Reads a rehearsal ZIP or project without opening it. A ZIP whose files disagree is refused. */
export async function compareWithFile(file: File): Promise<ChosenVersion> {
  const against = useEditor.getState().committedShow;
  const chosen = await readShowFile(file);
  const backend = getBackend();
  const now = await contents(against.audio, async (name) => {
    const url = backend.audioUrl(name);
    const res = url ? await fetch(url) : null;
    if (!res?.ok) throw Error('Audio unavailable');
    return res.arrayBuffer();
  });
  const then = await contents(chosen.show.audio, (name) => {
    const data = chosen.files.get(name);
    return data ? data.arrayBuffer() : Promise.reject(Error('Audio missing'));
  });
  const rows = compareVersions(against, chosen.show, now, then);
  const recording = rows.find((r) => r.what === 'Recording')!;
  // A shifted start is part of the project. Another file is not.
  const sameMusic =
    !!against.audio && !!chosen.show.audio && !!now && !!then && !/^A different/.test(recording.detail);
  return { name: file.name, show: chosen.show, against, rows, sameMusic };
}

/** Puts the chosen version back as one edit, which undo takes away again. */
export function restoreVersion(v: ChosenVersion) {
  if (useEditor.getState().committedShow !== v.against)
    throw Error('The show changed since this comparison. Choose the file again.');
  edit('Go back to ' + v.name, (d) => putBack(d, v.show, v.sameMusic));
}
