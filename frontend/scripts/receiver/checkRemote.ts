import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileShow } from '../../src/core/compile';
import { CUE_SLOTS } from '../../src/core/model';
import { productionShow } from '../../src/core/production.fixture';
import { follow, isLit, lightingEnd, remoteDisplay, scenarios, type Run } from '../../src/core/remote';
import { here, receiverDir, remoteSketch, receiverSketch } from './host';

const pins = { A: 6, B: 7, C: 8, D: 9, play: 15, stop: 3 } as const;

/** Plays every operator scenario through the remote and receiver sketches and compares each with Studio. */
export function checkRemote(dir: string) {
  const remote = remoteSketch(),
    prop = receiverSketch();
  writeFileSync(
    join(dir, 'remote.inc'),
    [
      remote('#define CONFIG_STOP_PIN', '#define I2C_SDA_PIN'),
      remote('struct __attribute__((packed)) RadioPacket', '// ====================== DEVICES'),
      remote('uint32_t masterTime = 0;', '// ====================== CUE LOADING'),
      remote('void loop()', '\u0000'),
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'follower.inc'),
    [
      prop('struct __attribute__((packed)) RadioPacket', '};') + '};',
      'void follow() {',
      prop('    unsigned long now = millis();\n    unsigned long delta', '    bool buttonIsDown'),
      prop('    // Reset per-frame state', '    if (buttonPressFlag'),
      prop('    if (inTestMode)\n    {\n        animationRainbowChase();', '    showIfDirty();\n\n').replace(
        /^ {4}if \(inTestMode\)\n {4}\{\n {8}animationRainbowChase\(\);\n {4}\}\n {4}else /,
        '    ',
      ),
      '}',
    ].join('\n'),
  );
  copyFileSync(join(here, 'remote.cpp'), join(dir, 'remote.cpp'));
  copyFileSync(join(receiverDir, '../picolume_remote/OneButton.h'), join(dir, 'OneButton.h'));
  const exe = join(dir, process.platform === 'win32' ? 'remote.exe' : 'remote');
  execFileSync('g++', ['-std=c++17', '-O2', '-I', dir, join(dir, 'remote.cpp'), '-o', exe], { cwd: dir });

  console.log(execFileSync(exe, ['one-button'], { encoding: 'utf8' }).trim());

  const result = compileShow(productionShow({ playable: true }));
  const all = result.wire.cues,
    end = lightingEnd(result);
  const runs: { name: string; cues: (number | null)[]; run: Run }[] = CUE_SLOTS.flatMap((slot) =>
    scenarios(all, end, slot).map((run) => ({ name: slot + ' ' + run.id, cues: [...all], run })),
  );
  const near = { from: 300000, lead: 0 };
  runs.push(
    {
      name: 'a double press',
      cues: [...all],
      run: { ...near, presses: [310000, 310120].map((at) => ({ at, button: 'C' as const })) },
    },
    {
      name: 'an empty cue',
      cues: [0, null, 310000, null],
      run: {
        ...near,
        presses: [
          { at: 305000, button: 'B' },
          { at: 305150, button: 'C' },
          { at: 306000, button: 'C' },
        ],
      },
    },
  );
  const sampled = runs.map(({ run }) => {
    const changes = [run.from, ...run.presses.map((p) => p.at), ...(run.deaf ?? [])];
    const last = Math.max(end + 2000 < run.from + 60000 ? end + 2000 : 0, ...changes) + 3000;
    // An update takes up to a tenth of a second and the display a fifth. Read both once they settle.
    return Array.from({ length: Math.ceil((last - run.from) / 137) }, (_, i) => run.from + 137 * i).filter((t) =>
      changes.every((c) => t < c || t > c + 210),
    );
  });
  const input = runs.map(({ cues, run }, i) =>
    [
      ...cues.map((c) => c ?? -1),
      end,
      run.from,
      run.lead,
      ...(run.deaf ?? [-1, -1]),
      run.presses.length,
      ...run.presses.flatMap((p) => [p.at, pins[p.button]]),
      sampled[i]!.length,
      ...sampled[i]!,
    ].join(' '),
  );
  const lines = execFileSync(exe, { input: input.join('\n'), encoding: 'utf8' })
    .trim()
    .split(/\r?\n/);
  assert.equal(lines.length, sampled.flat().length);
  let n = 0;
  runs.forEach(({ name, cues, run }, i) => {
    const studio = follow(run, cues);
    for (const t of sampled[i]!) {
      const [clock, playing, first, second, showMs, lit] = lines[n++]!.split('|');
      const where = `${name}, band at ${t} ms`;
      const r = studio.remoteAt(t),
        p = studio.propAt(t, true);
      assert(Math.abs(+clock! - r.clockMs) <= 1, `${where}: remote ${clock}, Studio ${r.clockMs}`);
      assert.equal(playing === '1', r.playing, where);
      // The display is redrawn every fifth of a second.
      const [state, seconds] = remoteDisplay(r);
      assert.equal(first!.trim(), state, where);
      assert(Math.abs(parseFloat(second!) - parseFloat(seconds)) < 0.35, `${where}: ${second} for ${seconds}`);
      assert(Math.abs(+showMs! - p.showMs) <= 1, `${where}: prop ${showMs}, Studio ${p.showMs}`);
      if (Math.abs(p.showMs - end) > 2) assert.equal(lit === '1', isLit(p, end), where + ' lit');
    }
  });
  console.log(`remote: ${runs.length} operator runs match the remote and receiver sketches at ${n} moments`);
}
