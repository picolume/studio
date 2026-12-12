import { strToU8, zipSync } from 'fflate';
import { showBinary } from './binary';
import type { CompileResult, WireShow } from './compile';
import type { Show } from './model';
import { serializeShow } from './schema';
import { runSheet } from './runSheet';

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
