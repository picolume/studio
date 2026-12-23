import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = fileURLToPath(new URL('.', import.meta.url));
const picolume = resolve(here, '../../../..');
export const receiverDir = process.env.PICOLUME_RECEIVER_DIR ?? join(picolume, 'firmware/picolume_receiver');
const historical =
  process.env.PICOLUME_2026_SKETCH ??
  join(picolume, '../Band Show/Updated Show 2026/prop_receiver_show_2026/prop_receiver_show_2026.ino');

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
function pinned(path: string, expected: string) {
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  // Boards differ in where the button is. It has nothing to do with the lights.
  assert.equal(
    digest(text.replace(/(#define CONFIG_BUTTON_PIN) \d+/, '$1 13')),
    expected,
    'Different receiver source: ' + path,
  );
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

/** Receiver 0.3.0, as released. Newer firmware has to draw its shows the same way. */
const released = 'fe87c19';
export function releasedText() {
  const text = execFileSync('git', ['show', released + ':./picolume_receiver.ino'], {
    cwd: receiverDir,
    encoding: 'utf8',
  });
  assert.equal(digest(text), 'eea8b14e7c3f518c91cf75700013ca5710fdc0391d2886ebcbc2e38617e23c83');
  return text;
}
export const receiverText = () =>
  readFileSync(join(receiverDir, 'picolume_receiver.ino'), 'utf8').replace(/\r\n/g, '\n');
export const receiverSketch = () => sections(receiverText());
export const remoteSketch = () =>
  sections(
    readFileSync(join(receiverDir, '../picolume_remote/picolume_remote.ino'), 'utf8').replace(/\r\n/g, '\n'),
  );

export type Version = 'released' | 'current';
/** Selects the loader, scheduler and drawing code. Never board setup, radio or USB. */
export function selectReceiver(dir: string, version: Version) {
  const fw = sections(version === 'released' ? releasedText() : receiverText());
  for (const name of ['Keyframes.h', ...(version === 'current' ? ['LayeredShow.h'] : [])])
    copyFileSync(join(receiverDir, name), join(dir, name));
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
}
function compile(dir: string, source: string, version: Version) {
  const exe = join(dir, source.replace('.cpp', '-' + version) + (process.platform === 'win32' ? '.exe' : ''));
  const define = version === 'current' ? ['-DCURRENT'] : [];
  // The folder with the selected sections comes first. Its headers belong to this version.
  execFileSync('g++', ['-std=c++17', '-O2', ...define, '-I', dir, join(here, source), '-o', exe], { cwd: dir });
  return exe;
}

/** Plays any show file for any props. A refused file gives null. */
export function buildPlayer(dir: string, version: Version) {
  selectReceiver(dir, version);
  const exe = compile(dir, 'play.cpp', version);
  return (bytes: Uint8Array, wanted: { prop: number; times: number[] }[]): (Uint32Array[] | null)[] => {
    const file = join(dir, 'play-' + version + '.bin');
    writeFileSync(file, bytes);
    const out = execFileSync(exe, [file], {
      input: wanted.map(({ prop, times }) => [prop, ...times].join(' ')).join('\n') + '\n',
      maxBuffer: 1 << 30,
    });
    const words = new Uint32Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.length));
    let at = 0;
    const result = wanted.map(({ times }) => {
      const leds = words[at++]!;
      if (!leds) return null;
      return times.map(() => words.subarray(at, (at += leds)));
    });
    assert.equal(at, words.length, 'unexpected output');
    return result;
  };
}

/** Compares a show with the 2026 program. */
export function buildHost(dir: string, version: Version) {
  selectReceiver(dir, version);
  const ref = sections(pinned(historical, '03969bd312a82d18309b5044f8d4a8bfe807275da75bc5f179246302da838c82'));
  writeFileSync(
    join(dir, 'historical.inc'),
    [
      ref('// BEGIN Configuration', '// Recording time'),
      ref('inline bool isActivePixel(', 'inline uint32_t clampShow('),
      '}',
      ref('// BEGIN Timeline', '// END Effects'),
    ].join('\n'),
  );
  const exe = compile(dir, 'host.cpp', version);
  return (bytes: Uint8Array, times: number[]) => {
    writeFileSync(join(dir, 'sample.bin'), bytes);
    const [status, ...rows] = execFileSync(exe, times.map(String), { cwd: dir, encoding: 'utf8' })
      .trim()
      .split(/\r?\n/);
    if (status === 'rejected') return null;
    assert.equal(status, 'accepted');
    assert.equal(rows.length, times.length);
    return rows.map((row) => {
      const [head, ...rgb] = row.trim().split(' ').map(Number);
      assert.equal(rgb.length, 3 * 164);
      return { head, actual: rgb.slice(0, 164), reference: rgb.slice(164, 328), incoming: rgb.slice(328) };
    });
  };
}
