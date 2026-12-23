import { readShowFile } from '../core/openFile';
import { projectArchive, rehearsalArchive } from '../core/rehearsal';
import { demoFile, fieldFile } from '../core/studio';
import { parseShow } from '../core/schema';
import { showBinary } from '../core/binary';
import type { Backend, Draft } from './backend';
import { browserVideo } from './videoFile';

const music = new Map<string, string>();
function reset() {
  for (const url of music.values()) URL.revokeObjectURL(url);
  music.clear();
}
function download(name: string, data: Uint8Array) {
  save(name, [new Uint8Array(data)]);
  return name;
}
function save(name: string, parts: BlobPart[], type?: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(parts, { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function choose(accept: string) {
  return new Promise<File | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.oncancel = () => resolve(null);
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}
const bundled = new Map([
  [demoFile, './Afterglow.wav'],
  [fieldFile, './FieldLights.wav'],
]);
const audioUrl = (file: string) => music.get(file) ?? bundled.get(file) ?? null;
async function recordings(json: string) {
  const { audio } = parseShow(json);
  const files = new Map<string, Blob>();
  if (audio) {
    for (const file of new Set([audio.file, ...(audio.segments ?? []).map((p) => p.file)])) {
      const url = audioUrl(file);
      if (!url) throw Error('Relink the missing soundtrack first');
      const response = await fetch(url);
      if (!response.ok) throw Error('Cannot load soundtrack');
      files.set(file, await response.blob());
    }
  }
  return files;
}

async function projectBytes(json: string) {
  const entries: Record<string, Uint8Array> = {};
  const files = await recordings(json);
  for (const [name, file] of files) entries[name] = new Uint8Array(await file.arrayBuffer());
  return projectArchive(json, entries);
}

// Keep metadata separate so browsing recent sessions never loads their recordings.
function drafts<T>(
  mode: IDBTransactionMode,
  operation: (meta: IDBObjectStore, files: IDBObjectStore, done: (value: T) => void) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('PicoLumeStudio', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('recent', { keyPath: 'id' });
      open.result.createObjectStore('projects');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['recent', 'projects'], mode);
      db.close();
      let value: T;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error ?? Error('Recovery storage unavailable'));
      try {
        operation(tx.objectStore('recent'), tx.objectStore('projects'), (v) => {
          value = v;
        });
      } catch (e) {
        tx.abort();
        reject(e);
      }
    };
  });
}
const latest = (a: Draft, b: Draft) => b.updated - a.updated;
const kept = 'PicoLume.effects';
export const webFiles: Pick<
  Backend,
  | 'effects'
  | 'openProject'
  | 'saveProject'
  | 'importAudio'
  | 'audioUrl'
  | 'exportShowBin'
  | 'exportRehearsal'
  | 'createVideo'
  | 'resetAudio'
  | 'listDrafts'
  | 'openDraft'
  | 'saveDraft'
> = {
  effects: {
    read: async () => localStorage.getItem(kept) ?? '',
    async write(before, after) {
      if ((localStorage.getItem(kept) ?? '') !== before) return false;
      try {
        localStorage.setItem(kept, after);
      } catch {
        throw Error('This browser has no room for more effects. Save them to a file.');
      }
      return true;
    },
    async open() {
      const f = await choose('.lumeffects');
      if (!f) return null;
      if (f.size > 10 * 1024 ** 2) throw Error('Effects file exceeds 10 MB');
      return f.text();
    },
    save: async (name, json) => download(name, new TextEncoder().encode(json)),
  },
  listDrafts: () =>
    drafts<Draft[]>('readonly', (meta, _, done) => {
      const all = meta.getAll();
      all.onsuccess = () => done(all.result.sort(latest));
    }),
  async saveDraft(id, json) {
    const files = await recordings(json);
    const name = parseShow(json).name;
    return drafts<void>('readwrite', (meta, projects) => {
      meta.put({ id, name, updated: Date.now() });
      projects.put({ json, files }, id);
      const all = meta.getAll();
      all.onsuccess = () => {
        for (const old of all.result.sort(latest).slice(5)) {
          meta.delete(old.id);
          projects.delete(old.id);
        }
      };
    });
  },
  async openDraft(id) {
    const copy = await drafts<{ json: string; files: Map<string, Blob> } | undefined>(
      'readonly',
      (_, projects, done) => {
        const read = projects.get(id);
        read.onsuccess = () => done(read.result);
      },
    );
    if (!copy) throw Error('Recovery copy is unavailable');
    parseShow(copy.json);
    reset();
    for (const [name, file] of copy.files) music.set(name, URL.createObjectURL(file));
    return copy.json;
  },
  resetAudio: async () => reset(),
  async openProject() {
    const f = await choose('.lum,.zip,.json');
    if (!f) return null;
    const { files, packed, json, kind, audioNames } = await readShowFile(f);
    reset();
    for (const [key, file] of files) music.set(key, URL.createObjectURL(file));
    return { path: null, json, kind, audioNames, packed };
  },
  async saveProject(_, json, legacy) {
    const show = parseShow(json);
    const bytes = await projectBytes(json);
    return download(
      (show.name.replace(/[^a-z0-9 _.-]/gi, '-') || 'Show') + (legacy ? ' (converted)' : '') + '.lum',
      bytes,
    );
  },
  async exportShowBin(wire) {
    return download('show.bin', showBinary(wire));
  },
  async exportRehearsal(bundle) {
    return download(bundle.name, await rehearsalArchive(bundle, await projectBytes(bundle.manifest)));
  },
  createVideo: (name) => browserVideo(name, save),
  async importAudio() {
    const f = await choose('audio/*');
    if (!f) return null;
    if (f.size > 200 * 1024 ** 2) throw Error('Music exceeds 200 MB');
    const file =
      'audio/' +
      Date.now() +
      '-' +
      f.name.replace(/[^A-Za-z0-9_-]+/g, '-') +
      '.' +
      (f.name.split('.').pop() ?? 'wav').replace(/[^a-z0-9]/gi, '');
    music.set(file, URL.createObjectURL(f));
    return { file, name: f.name };
  },
  audioUrl,
};
