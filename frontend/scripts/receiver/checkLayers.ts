import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { buildHost } from './host';
import { trialText } from './board';
import { layeredBinary, layeredBudget, layeredMinute, type Program } from './layers';

export function checkLayers(
  run: ReturnType<typeof buildHost>,
  onBoard: (sketch: string) => ReturnType<typeof buildHost>,
  v5: ReadonlyMap<string, Buffer>,
  times: number[],
) {
  for (const [name, bytes] of v5) {
    const samples = name === 'keys1024' || name === 'drift' ? [0, 500, 999, 1000, 511999] : times;
    const released = run(bytes, samples);
    assert(released);
    if (name === 'drift') assert.equal(new Set(released.slice(0, 3).map((row) => row.actual[0])).size, 3);
    assert.deepEqual(run(bytes, samples, true), released, 'v5 regression in ' + name);
    assert.deepEqual(run(bytes, ['A', 'B', 'C', 'D'], true), run(bytes, [0, 198000, 310000, 474000]));
    const noCues = bytes.subarray(0, -32);
    assert.deepEqual(run(noCues, samples, true), released, 'v5 without cue trailer in ' + name);
  }

  const plain = layeredMinute();
  const fill = (count: number): Program => ({ ...plain, layers: Array(count).fill(plain.layers[0]) });
  const cases = {
    plain,
    seven: layeredMinute('seven'),
    whole: layeredMinute('whole'),
    budget: layeredBudget(),
    max: fill(512),
    excess: fill(513),
  };
  const desktop: Record<string, { data?: string; error?: string }> = JSON.parse(
    execFileSync('go', ['run', './scripts/receiver/desktop', '--layers'], {
      input: JSON.stringify(cases),
      encoding: 'utf8',
    }),
  );
  for (const [name, program] of Object.entries(cases)) {
    if (name === 'excess') {
      assert.throws(() => layeredBinary(program));
      assert.match(desktop[name]!.error!, /budget/);
      continue;
    }
    const bytes = Buffer.from(layeredBinary(program));
    assert(bytes.equals(Buffer.from(desktop[name]!.data!, 'base64')), 'layer encoder mismatch: ' + name);
    assert.equal(run(bytes, []), null, '0.3.0 accepted experimental file');
    const samples = [...times, 335000, 336500, 338000];
    const rows = run(bytes, samples, true);
    assert(rows);
    console.log(name, program.layers.length, 'layers', bytes.length, 'bytes');
    if (name === 'max') {
      const overflow = Buffer.concat([bytes, bytes.subarray(32, 88)]);
      overflow.writeUInt16LE(513, 6);
      assert.equal(run(overflow, [], true), null);
      continue;
    }
    for (const [i, row] of rows.entries()) {
      const ms = samples[i]!;
      const expected = row.reference.map((rgb, index) => {
        if (ms < 320000 || ms >= 320300) return rgb;
        if ((name === 'seven' || name === 'budget') && index >= 82 && index < 89) return 0xff8200;
        if (name === 'whole' && (index < 50 || (index >= 77 && index < 139) || index >= 144)) return 0xff8200;
        return rgb;
      });
      assert.deepEqual(row.actual, expected, name + ' at ' + ms);
    }
    if (name === 'budget') {
      const outside = run(bytes, [0, 264999, 340000, 490773, 1090772], true)!;
      for (const row of outside) assert(row.actual.every((rgb) => rgb === 0));
    }
    if (name !== 'plain') continue;
    assert.deepEqual(run(bytes, ['A', 'B', 'C', 'D'], true), run(bytes, [0, 198000, 310000, 474000], true));
    assert(run(bytes, ['sweep'], true));
    const seek = run(bytes, [315500], true)![0]!;
    assert.equal(seek.actual[82], 0x61696e);
    const jumped = run(bytes, [319000, 'C', 315500, 278399, 315500], true)!;
    assert.deepEqual(jumped[1], rows[times.indexOf(310000)]);
    assert.deepEqual(jumped[2], seek);
    assert.deepEqual(jumped[4], seek);
    assert.equal(run(bytes.subarray(0, -1), [], true), null);
    assert.equal(run(Buffer.concat([bytes, Buffer.alloc(1)]), [], true), null);
    for (const [at, value] of [
      [0, 0],
      [4, 7],
      [12, 0],
      [14, 0],
      [32 + 26, 255],
      [32 + 23, 255],
      [32 + 27, 2],
      [32 + 33, 6],
      [32 + 34, 1],
      [32 + 39, 1],
      [32 + 40, 1],
    ] as const) {
      const invalid = Buffer.from(bytes);
      invalid[at] = value;
      assert.equal(run(invalid, [], true), null, 'accepted invalid byte at ' + at);
    }
  }
  // The sketch built for a board must agree with both players it combines.
  const trial = onBoard(trialText());
  for (const [name, bytes] of v5) {
    const samples = name === 'keys1024' || name === 'drift' ? [0, 500, 999, 1000, 511999] : times;
    assert.deepEqual(trial(bytes, samples, true), run(bytes, samples), 'trial v5 regression in ' + name);
  }
  for (const name of ['plain', 'seven', 'whole', 'budget'] as const) {
    const bytes = Buffer.from(layeredBinary(cases[name]));
    assert.deepEqual(trial(bytes, times, true), run(bytes, times, true), 'trial differs in ' + name);
    assert.equal(trial(bytes.subarray(0, -1), [], true), null);
  }
  assert(trial(Buffer.from(layeredBinary(plain)), ['sweep'], true));
  console.log('PASS: the sketch for a board trial matches the released and layered players');
  console.log('PASS: v5 replay, experimental parity, 3,151 frames per prop, cues, seek, masks and overlays');
}
