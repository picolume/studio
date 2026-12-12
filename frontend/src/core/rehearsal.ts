import { strToU8, zipSync, unzipSync } from 'fflate';
import { showBinary, lightingDifferences, maxLightingBytes } from './binary';
import { compileShow, type CompileResult, type WireShow } from './compile';
import type { Show } from './model';
import { serializeShow } from './schema';
import { runSheet } from './runSheet';

// Read the two data files in memory. The preview always regenerates the sheet.
export function unpackRehearsal(bytes: Uint8Array) {
  const limits = new Map([
    ['Project.lum', 500 * 1024 ** 2],
    ['show.bin', maxLightingBytes],
    ['Run sheet.html', 10 * 1024 ** 2],
  ]);
  const files = unzipSync(bytes, {
    filter(entry) {
      const max = limits.get(entry.name);
      if (!max || entry.originalSize > max) throw Error('Unexpected, duplicate or oversized rehearsal file.');
      limits.delete(entry.name);
      return entry.name !== 'Run sheet.html';
    },
  });
  if (limits.size || !files['show.bin']?.length || !files['Project.lum']?.length)
    throw Error('Choose a rehearsal ZIP with Project.lum, show.bin and Run sheet.html.');
  return { project: files['Project.lum'], lighting: files['show.bin'] };
}

export function verifyRehearsal(show: Show, audioNames: string[], lighting: Uint8Array) {
  const audio = show.audio;
  if (
    audio &&
    [audio.file, ...(audio.segments ?? []).map((part) => part.file)].some((name) => !audioNames.includes(name))
  )
    throw Error('Missing music in the rehearsal ZIP. Extract Project.lum to replace it.');
  const result = compileShow(show);
  if (!result.eventCount || result.diagnostics.some((d) => d.severity === 'error'))
    throw Error('Extract Project.lum to resolve show errors.');
  const changes = lightingDifferences(result.wire, lighting);
  if (changes.length)
    throw Error(
      `Project.lum and show.bin differ in ${changes.join(', ')}. Extract Project.lum to review it separately.`,
    );
}

export interface Rehearsal {
  name: string;
  manifest: string;
  wire: WireShow;
  sheet: string;
  hash: string;
}

export async function lightingHash(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function rehearsal(show: Show, result: CompileResult): Promise<Rehearsal> {
  if (!result.eventCount || result.diagnostics.some((d) => d.severity === 'error'))
    throw Error('Resolve the show checks before packing.');
  const hash = await lightingHash(showBinary(result.wire));
  const sheet = runSheet(show, result, hash);
  const title =
    show.name
      .replace(/[<>:"/\\|?*]/g, '-')
      .replace(/[\r\n\t]/g, ' ')
      .trim()
      .slice(0, 80) || 'Show';
  return { name: title + ' - Rehearsal.zip', manifest: serializeShow(show), wire: result.wire, sheet, hash };
}

export function projectArchive(json: string, files: Record<string, Uint8Array>) {
  const manifest = strToU8(json);
  const entries = Object.entries(files);
  if (
    entries.length > 99 ||
    manifest.length > 10 * 1024 ** 2 ||
    entries.some(([name, b]) => !/^audio\/[^/\\]+$/.test(name) || b.byteLength > 200 * 1024 ** 2)
  )
    throw Error('Project exceeds the Studio file limits');
  if (entries.reduce((sum, [, data]) => sum + data.byteLength, manifest.length) > 500 * 1024 ** 2)
    throw Error('Project exceeds 500 MB');
  const bytes = zipSync({ 'show.json': manifest, ...files }, { level: 0 });
  if (bytes.length > 500 * 1024 ** 2) throw Error('Project exceeds 500 MB');
  return bytes;
}
export async function rehearsalArchive(bundle: Rehearsal, project: Uint8Array) {
  const binary = showBinary(bundle.wire);
  if (bundle.hash !== (await lightingHash(binary))) throw Error('Lighting file and run sheet do not match');
  return zipSync(
    { 'Project.lum': project, 'show.bin': binary, 'Run sheet.html': [strToU8(bundle.sheet), { level: 6 }] },
    { level: 0 },
  );
}
