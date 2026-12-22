import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = fileURLToPath(new URL('.', import.meta.url));
const picolume = resolve(here, '../../../..');
export const receiverDir = process.env.PICOLUME_RECEIVER_DIR ?? join(picolume, 'firmware/picolume_receiver');
const historical =
  process.env.PICOLUME_2026_SKETCH ??
  join(picolume, '../Band Show/Updated Show 2026/prop_receiver_show_2026/prop_receiver_show_2026.ino');

// Compile only the known playback sections. Never include board setup, radio or USB.
function pinned(path: string, digest: string) {
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(text).digest('hex'), digest, 'Different receiver source: ' + path);
  return text;
}

function sections(text: string) {
  return (begin: string, end: string) => {
    const i = text.indexOf(begin);
    // A null character stands for the end of the file.
    const j = end === '\0' ? text.length : text.indexOf(end, i);
    assert(i >= 0 && j > i, 'Missing section ' + begin);
    return text.slice(i, j);
  };
}

export const receiverText = () =>
  pinned(
    join(receiverDir, 'picolume_receiver.ino'),
    'eea8b14e7c3f518c91cf75700013ca5710fdc0391d2886ebcbc2e38617e23c83',
  );
export const receiverSketch = () => sections(receiverText());
export const remoteSketch = () =>
  sections(
    pinned(
      join(receiverDir, '../picolume_remote/picolume_remote.ino'),
      '018a6b88cd40116103791e3b58b681db1ef9e4fb36147b4d99c6f0b4919a8f44',
    ),
  );

/** Builds the released receiver, or the sketch meant for a timing trial. */
export function buildHost(dir: string, trial?: string) {
  const fw = trial ? sections(trial) : receiverSketch();
  const keys = pinned(
    join(receiverDir, 'Keyframes.h'),
    '1b51b80cf97345f40330afa66b5d6fc71427099c095100fe2872f804a3184e5f',
  );
  const ref = sections(pinned(historical, '03969bd312a82d18309b5044f8d4a8bfe807275da75bc5f179246302da838c82'));
  writeFileSync(join(dir, 'Keyframes.h'), keys);
  writeFileSync(
    join(dir, 'receiver.inc'),
    [
      fw('#define DEFAULT_NUM_LEDS', '// ===='),
      fw('#define MASK_ARRAY_SIZE', '// ===='),
      fw('enum EffectType', '// ====================== NEOPIXEL TYPE HELPER'),
      fw('struct __attribute__((packed)) ShowEvent', '// ===='),
      fw('ShowEvent showSchedule[MAX_EVENTS]', '// Button state'),
      fw('uint32_t dimColor(', '// ===='),
      fw('bool loadShowFromFlash()', '// Retry wrapper'),
      fw('void selectEffect(', '// ====================== SETUP '),
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'historical.inc'),
    [
      ref('// BEGIN Configuration', '// Recording time'),
      ref('inline bool isActivePixel(', 'inline uint32_t clampShow('),
      '}',
      ref('// BEGIN Timeline', '// END Effects'),
    ].join('\n'),
  );
  const exe = join(dir, process.platform === 'win32' ? 'receiver.exe' : 'receiver');
  const define = trial ? ['-DBOARD_TRIAL'] : [];
  execFileSync('g++', ['-std=c++17', '-O2', ...define, '-I', dir, join(here, 'host.cpp'), '-o', exe], {
    cwd: dir,
  });
  return (bytes: Uint8Array, times: (number | 'A' | 'B' | 'C' | 'D' | 'sweep')[], candidate = false) => {
    writeFileSync(join(dir, 'sample.bin'), bytes);
    const args = times.map(String);
    if (candidate) args.unshift('--candidate');
    const [status, ...rows] = execFileSync(exe, args, { cwd: dir, encoding: 'utf8' }).trim().split(/\r?\n/);
    if (status === 'rejected') return null;
    assert.equal(status, 'accepted');
    assert.equal(rows.length, times.filter((t) => t !== 'sweep').length);
    return rows.map((row) => {
      const [head, ...rgb] = row.trim().split(' ').map(Number);
      assert.equal(rgb.length, 3 * 164);
      return { head, actual: rgb.slice(0, 164), reference: rgb.slice(164, 328), incoming: rgb.slice(328) };
    });
  };
}
