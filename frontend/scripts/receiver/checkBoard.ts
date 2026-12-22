import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { showBinary } from '../../src/core/binary';
import { compileShow } from '../../src/core/compile';
import { trialText } from './board';
import { here, receiverDir, receiverText } from './host';
import { layerProgram, layeredBinary, layeredBudget, layeredMinute, type Program } from './layers';
import { minute } from './projects';

// Compiles for a Pico and reports memory. It never looks for a board or writes to one.
// Give a folder to keep what a supervised timing trial needs.
const keep = process.argv[2] && resolve(process.argv[2]);
const board = 'rp2040:rp2040:rpipico:flash=2097152_1048576';
// The toolchain keeps compiled libraries for each sketch folder, so the folder stays the same.
const dir = join(tmpdir(), 'picolume-board-check');

async function build(name: string, text: string, headers: string[]) {
  const sketch = join(dir, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(sketch, { recursive: true });
  writeFileSync(join(sketch, name + '.ino'), text);
  for (const path of headers) writeFileSync(join(sketch, basename(path)), readFileSync(path));
  const out = join(sketch, 'out');
  const { stdout } = await promisify(execFile)(
    'arduino-cli',
    ['compile', '--fqbn', board, '--output-dir', out, sketch],
    { maxBuffer: 1 << 26 },
  );
  const flash = Number(/Sketch uses (\d+) bytes/.exec(stdout)?.[1]);
  const [, ram, total] = /Global variables use (\d+) bytes[^]*Maximum is (\d+) bytes/.exec(stdout) ?? [];
  assert(flash && ram && total, 'Unexpected compiler output');
  return { flash, ram: Number(ram), total: Number(total), image: readFileSync(join(out, name + '.ino.uf2')) };
}

try {
  const shared = ['Keyframes.h', 'LightTest.h'].map((f) => join(receiverDir, f));
  const released = await build('picolume_receiver', receiverText(), shared);
  const trial = await build('picolume_trial', trialText(), [...shared, join(here, 'layers.h')]);
  console.table({
    released: { flash: released.flash, ram: released.ram, left: released.total - released.ram },
    trial: { flash: trial.flash, ram: trial.ram, left: trial.total - trial.ram },
    added: { flash: trial.flash - released.flash, ram: trial.ram - released.ram },
  });
  assert(trial.total - trial.ram > 128 * 1024, 'Too little memory is left for the strip, radio and files');
  if (keep) {
    mkdirSync(keep, { recursive: true });
    writeFileSync(join(keep, 'trial-receiver.uf2'), trial.image);
    writeFileSync(join(keep, 'restore-receiver-0.3.0.uf2'), released.image);
    const plain = layeredMinute();
    // The same picture, with a full list to search for every light.
    const idle = { kind: 'solid' as const, start: 0, end: 1000, offset: 0, count: 1, colors: [0] };
    const full: Program = layerProgram.parse({
      ...plain,
      layers: [...Array(512 - plain.layers.length).fill(idle), ...plain.layers],
    });
    // Far beyond any design. Every layer is calculated for every light through the whole minute.
    const pulse = {
      ...idle,
      kind: 'pulse' as const,
      start: 275000,
      end: 338000,
      count: 164,
      period: 2000,
      high: 60,
    };
    const stress: Program = layerProgram.parse({
      ...plain,
      layers: Array(512).fill({ ...pulse, colors: [0xffffff] }),
    });
    const v5 = compileShow(minute());
    for (const [name, bytes] of Object.entries({
      'minute-v5.bin': showBinary(v5.wire),
      'minute-v6.bin': layeredBinary(plain),
      'timeline-v6.bin': layeredBinary(layeredBudget()),
      'full-list-v6.bin': layeredBinary(full),
      'stress-v6.bin': layeredBinary(stress),
    }))
      writeFileSync(join(keep, name), bytes);
    console.log('Saved for a supervised trial: ' + keep);
  }
  console.log('PASS: the trial compiles for a Pico. Frame time still needs a board.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
