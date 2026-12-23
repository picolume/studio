import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { here, selectReceiver } from './host';

/** Compiler that the Arduino core installed for this processor. */
function compiler() {
  const base =
    process.env.PICOLUME_ARDUINO15 ??
    (process.platform === 'win32'
      ? join(homedir(), 'AppData/Local/Arduino15')
      : join(homedir(), process.platform === 'darwin' ? 'Library/Arduino15' : '.arduino15'));
  const tools = join(base, 'packages/rp2040/tools/pqt-gcc');
  assert(existsSync(tools), 'Install the rp2040 board package first.');
  return join(tools, readdirSync(tools).sort().at(-1)!, 'bin/arm-none-eabi-g++');
}

export const CLOCK = 125e6;
/**
 * Compiles the playback code for the Pico's processor and runs it one instruction at a
 * time. The cycle count leaves out flash cache misses and interrupts. It uses the
 * compiler's slower floating point functions, where the board has faster ones in ROM.
 */
export function buildChip(dir: string, optimize = '-Os') {
  selectReceiver(dir, 'current');
  const elf = join(dir, `chip${optimize}.elf`),
    cpu = join(dir, process.platform === 'win32' ? 'cpu.exe' : 'cpu');
  const target = ['-mcpu=cortex-m0plus', '-mthumb', '-ffunction-sections', '-fdata-sections'];
  execFileSync(
    compiler(),
    [
      ...[...target, optimize, '-std=gnu++23', '-fno-exceptions', '-fno-rtti', '-fno-threadsafe-statics', '-w'],
      ...['-I', dir, join(here, 'chip.cpp'), '-nostartfiles', '-Wl,--gc-sections', '-Wl,--no-warn-rwx-segments'],
      ...['-T', join(here, 'chip.ld'), '-o', elf],
    ],
    { cwd: dir },
  );
  if (!existsSync(cpu)) execFileSync('g++', ['-std=c++17', '-O2', join(here, 'cpu.cpp'), '-o', cpu], { cwd: dir });
  let n = 0;
  return async (bytes: Uint8Array, prop: number, times: number[], profile = false) => {
    const file = join(dir, `chip-${n++}.bin`);
    writeFileSync(file, bytes);
    const { stdout, stderr } = await promisify(execFile)(cpu, [elf, file, String(prop), ...times.map(String)], {
      encoding: 'buffer',
      maxBuffer: 1 << 28,
      env: { ...process.env, ...(profile && { PROFILE: '1' }) },
    });
    const words = new Uint32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));
    const count = words[0]!;
    const [load, ...draw] = Array.from(words.subarray(1, 1 + count), (c) => (c / CLOCK) * 1000);
    const leds = words[1 + count]!;
    return {
      /** Milliseconds */
      load: load!,
      draw,
      leds,
      frames: times.map((_, i) => words.subarray(2 + count + i * leds, 2 + count + (i + 1) * leds)),
      profile: stderr.toString(),
    };
  };
}
