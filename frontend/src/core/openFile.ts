import { unzipSync, strFromU8 } from 'fflate';
import { unpackRehearsal, verifyRehearsal } from './rehearsal';
import { parseShow } from './schema';
import { importLegacyProject } from './legacy';

export async function readShowFile(f: File) {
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
  const kind: 'legacy' | 'next' = JSON.parse(json)?.schemaVersion != null ? 'next' : 'legacy';
  const audioNames = [...files.keys()];
  const show = kind === 'next' ? parseShow(json) : importLegacyProject(json, audioNames).show;
  if (lighting) {
    if (kind !== 'next') throw Error('Expected an editable Studio project.');
    verifyRehearsal(show, audioNames, lighting);
  }

  return { show, files, packed, json, kind, audioNames };
}
