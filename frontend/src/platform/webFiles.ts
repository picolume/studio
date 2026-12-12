import { unzipSync, strFromU8 } from 'fflate';
import { projectArchive, rehearsalArchive, unpackRehearsal, verifyRehearsal } from '../core/rehearsal';
import { demoFile, fieldFile } from '../core/studio';
import { parseShow } from '../core/schema';
import { importLegacyProject } from '../core/legacy';
import { showBinary } from '../core/binary';
import type { Backend, Draft } from './backend';

const music = new Map<string, string>();
function reset() {
  for (const url of music.values()) URL.revokeObjectURL(url);
  music.clear();
}
function download(name: string, data: Uint8Array) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([new Uint8Array(data)]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return name;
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
export const webFiles: Pick<
  Backend,
  | 'openProject'
  | 'saveProject'
  | 'importAudio'
  | 'audioUrl'
  | 'exportShowBin'
  | 'exportRehearsal'
  | 'resetAudio'
  | 'listDrafts'
  | 'openDraft'
  | 'saveDraft'
> = {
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
    const packed = /\.zip$/i.test(f.name);
    if (f.size > (packed ? 512 : 500) * 1024 ** 2) throw Error('File exceeds the Studio size limit');
    let lighting: Uint8Array | undefined;
    let json: string;
    const files = new Map<string, Blob>();
    if (packed || /\.lum$/i.test(f.name)) {
      let bytes: Uint8Array = new Uint8Array(await f.arrayBuffer());
      if (packed) {
        const pack = unpackRehearsal(bytes);
        bytes = pack.project;
        lighting = pack.lighting;
      }
      let size = 0;
      const seen = new Set<string>();
      const zip = unzipSync(bytes, {
        filter(e) {
          if (seen.size >= 100 || seen.has(e.name)) throw Error('Invalid or duplicate project entries');
          seen.add(e.name);
          const audio = /^audio\/[^/\\]+$/.test(e.name);
          if (!audio && !['show.json', 'project.json'].includes(e.name)) return false;
          size += e.originalSize;
          if (e.originalSize > (audio ? 200 : 10) * 1024 ** 2 || size > 500 * 1024 ** 2)
            throw Error('Project is too large');
          return true;
        },
      });
      const manifest = zip['show.json'] ?? zip['project.json'];
      if (!manifest) throw Error('Missing project data');
      json = strFromU8(manifest);
      for (const [key, data] of Object.entries(zip))
        if (key.startsWith('audio/')) files.set(key, new Blob([new Uint8Array(data)]));
    } else {
      if (f.size > 10 * 1024 ** 2) throw Error('Project data exceeds 10 MB');
      json = await f.text();
    }
    const kind = JSON.parse(json)?.schemaVersion != null ? 'next' : 'legacy';
    const audioNames = [...files.keys()];
    if (lighting) verifyRehearsal(parseShow(json), audioNames, lighting);
    else if (kind === 'next') parseShow(json);
    else importLegacyProject(json, audioNames);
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
