import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { showBinary } from '../../src/core/binary';
import { compileShow } from '../../src/core/compile';
import { LAYERED_FIRMWARE } from '../../src/core/layered';
import { productionShow } from '../../src/core/production.fixture';
import { projectArchive } from '../../src/core/rehearsal';
import { COLOR_ORDERS } from '../../src/core/roster';
import { serializeShow } from '../../src/core/schema';
import { receiverDir, receiverText, releasedText } from './host';
import { testScenes, testShow } from './testShow';

// Compiles the receiver and the remote for a Pico. It never looks for a board or writes to one.
// Give a folder to keep the images and shows for a test on real props.
const keep = process.argv[2] && resolve(process.argv[2]);
const board = 'rp2040:rp2040:rpipico:flash=2097152_1048576';

async function build(
  version: string,
  text: string,
  headers: string[],
  from = receiverDir,
  name = 'picolume_receiver',
) {
  // The toolchain keeps compiled libraries for each sketch folder, so the folders stay the same.
  const sketch = join(tmpdir(), 'picolume-board-check', version, name);
  rmSync(sketch, { recursive: true, force: true });
  mkdirSync(sketch, { recursive: true });
  writeFileSync(join(sketch, name + '.ino'), text);
  for (const file of headers) copyFileSync(join(from, file), join(sketch, file));
  const out = join(sketch, 'out');
  const { stdout } = await promisify(execFile)(
    'arduino-cli',
    ['compile', '--fqbn', board, '--output-dir', out, sketch],
    { maxBuffer: 1 << 26 },
  );
  const flash = Number(/Sketch uses (\d+) bytes/.exec(stdout)?.[1]);
  const [, ram, total] = /Global variables use (\d+) bytes[^]*Maximum is (\d+) bytes/.exec(stdout) ?? [];
  assert(flash && ram && total, 'Unexpected compiler output');
  const image = readFileSync(join(out, name + '.ino.uf2'));
  return { flash, ram: Number(ram), left: Number(total) - Number(ram), image };
}

const [released, current] = await Promise.all([
  build('released', releasedText(), ['Keyframes.h', 'LightTest.h']),
  build('current', receiverText(), ['Keyframes.h', 'LightTest.h', 'LayeredShow.h']),
]);
const remoteDir = join(receiverDir, '../picolume_remote');
const remoteText = readFileSync(join(remoteDir, 'picolume_remote.ino'), 'utf8');
const remoteVersion = /@version (\S+)/.exec(remoteText)![1];
assert(remoteText.includes(`"Remote ${remoteVersion}"`), 'the remote should show version ' + remoteVersion);
const remote = await build('remote', remoteText, ['OneButton.h'], remoteDir, 'picolume_remote');
const size = ({ flash, ram, left }: typeof current) => ({ flash, ram, left });
console.table({ '0.3.0': size(released), [LAYERED_FIRMWARE]: size(current), remote: size(remote) });
// The largest show takes 96 KB. The strip, radio, display and files need the rest.
assert(current.left > 96 * 1024 + 64 * 1024, 'Too little memory is left beside the largest show');
for (const text of [`firmware=${LAYERED_FIRMWARE}\\nformat=5\\nformats=5,7\\n`, `@version ${LAYERED_FIRMWARE}`])
  assert(receiverText().includes(text), 'the receiver should say ' + text);
if (keep) {
  const save = (path: string, data: Uint8Array) => {
    mkdirSync(join(keep, path, '..'), { recursive: true });
    writeFileSync(join(keep, path), data);
  };
  save(`PicoLume-${LAYERED_FIRMWARE}.uf2`, current.image);
  save(`PicoLume-Remote-${remoteVersion}.uf2`, remote.image);
  save('go-back/PicoLume-0.3.0.uf2', released.image);
  // Receivers read only a file named show.bin, so each one has its own folder.
  for (const [name, show] of [
    ['show-1-looks', testShow()],
    ['show-2-full-2026', productionShow({ playable: false })],
    ['show-3-older-format', productionShow({ playable: true })],
  ] as const) {
    // The 2026 props take red first.
    for (const p of show.profiles) p.colorOrder = COLOR_ORDERS.indexOf('RGB');
    save(name + '/show.bin', showBinary(compileShow(show).wire));
    save(name + '/' + show.name.replace(/[^\w. -]/g, '') + '.lum', projectArchive(serializeShow(show), {}));
  }
  const at = (seconds: number) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  const list = [
    'Looks in show-1-looks, eight seconds each. Lights 161-164 stay dark all the way through.',
    'Cues: A 0:00, B 0:24, C 0:56, D 1:20.',
    '',
    ...testScenes.map((s) => at(s.at) + '  ' + s.look),
    '',
  ];
  save('show-1-looks/What to look for.txt', new TextEncoder().encode(list.join('\r\n')));
  console.log('Saved ' + keep);
}
console.log('PASS: the receiver and the remote compile for a Pico. A real board has the last word.');
