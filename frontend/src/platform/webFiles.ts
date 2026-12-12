import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { demoFile, fieldFile } from '../core/studio';
import { parseShow } from '../core/schema';
import { importLegacyProject } from '../core/legacy';
import { showBinary } from '../core/binary';
import type { Backend } from './backend';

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
export const webFiles: Pick<
  Backend,
  'openProject' | 'saveProject' | 'importAudio' | 'audioUrl' | 'exportShowBin' | 'resetAudio'
> = {
  resetAudio: async () => reset(),
  async openProject() {
    const f = await choose('.lum,.json');
    if (!f) return null;
    if (f.size > 500 * 1024 ** 2) throw Error('Project exceeds 500 MB');
    let json: string;
    const files = new Map<string, Blob>();
    if (/\.lum$/i.test(f.name)) {
      let size = 0;
      const zip = unzipSync(new Uint8Array(await f.arrayBuffer()), {
        filter(e) {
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
    } else json = await f.text();
    const kind = JSON.parse(json)?.schemaVersion != null ? 'next' : 'legacy';
    const audioNames = [...files.keys()];
    if (kind === 'next') parseShow(json);
    else importLegacyProject(json, audioNames);
    reset();
    for (const [key, file] of files) music.set(key, URL.createObjectURL(file));
    return { path: null, json, kind, audioNames };
  },
  async saveProject(_, json) {
    const show = parseShow(json);
    const entries: Record<string, Uint8Array> = { 'show.json': strToU8(json) };
    if (show.audio) {
      for (const file of new Set([show.audio.file, ...(show.audio.segments ?? []).map((p) => p.file)])) {
        const url = audioUrl(file);
        if (!url) throw Error('Relink the missing soundtrack first');
        const response = await fetch(url);
        if (!response.ok) throw Error('Cannot load soundtrack');
        entries[file] = new Uint8Array(await response.arrayBuffer());
      }
    }
    return download(
      (show.name.replace(/[^a-z0-9 _.-]/gi, '-') || 'Show') + '.lum',
      zipSync(entries, { level: 0 }),
    );
  },
  async exportShowBin(wire) {
    return download('show.bin', showBinary(wire));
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
