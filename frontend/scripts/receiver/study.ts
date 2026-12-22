import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { showBinary } from '../../src/core/binary';
import { compileShow, exportReadiness, HEADER_BYTES, EVENT_BYTES } from '../../src/core/compile';
import { KEY_BYTES } from '../../src/core/animation';
import { parseShow, serializeShow } from '../../src/core/schema';
import { buildHost } from './host';
import { checkLayers } from './checkLayers';
import { checkMinute } from './checkMinute';
import { checkProduction } from './checkProduction';
import { checkRemote } from './checkRemote';
import { boundary, colorDrift, fullBudget, hit, minute } from './projects';

const projects = {
  hit: hit(),
  minute: minute(),
  overlap: minute({ overlap: true }),
  accent: minute({ accent: 'seven' }),
  whole: minute({ accent: 'whole' }),
  budget: fullBudget(),
  expanded: fullBudget(true),
  drift: colorDrift(),
  events512: boundary(512, 0),
  events513: boundary(513, 0),
  keys1024: boundary(512, 1024),
  keys1025: boundary(512, 1025),
};
type Name = keyof typeof projects;
const names = Object.keys(projects) as Name[];

function compareEncoders() {
  const compiled = new Map(names.map((name) => [name, compileShow(parseShow(serializeShow(projects[name])))]));
  const input = JSON.stringify(Object.fromEntries(names.map((name) => [name, compiled.get(name)!.wire])));
  const desktop: Record<Name, { data?: string; error?: string }> = JSON.parse(
    execFileSync('go', ['run', './scripts/receiver/desktop'], { input, encoding: 'utf8' }),
  );
  const files = new Map<Name, Buffer>();
  for (const name of names) {
    const result = compiled.get(name)!;
    const report = exportReadiness(result);
    const blocked = name === 'expanded' || name === 'events513' || name === 'keys1025';
    assert.equal(report.canExport, !blocked, name);
    console.log(name, report.events, 'events', report.keys, 'keys', blocked ? 'blocked' : report.bytes + ' bytes');
    if (blocked) {
      const key = name === 'keys1025';
      assert.deepEqual(
        report.issues.map((issue) => issue.code),
        [key ? 'key-limit' : 'event-limit'],
      );
      assert.throws(() => showBinary(result.wire), key ? /keyframe limit/ : /event limit/);
      assert.match(desktop[name].error!, key ? /exceeds capacity/ : /at most 512/);
    } else {
      const browser = Buffer.from(showBinary(result.wire));
      assert.equal(browser.length, report.bytes);
      assert(browser.equals(Buffer.from(desktop[name].data!, 'base64')), name + ' differs between encoders');
      files.set(name, browser);
    }
  }
  const digest = createHash('sha256').update(files.get('hit')!).digest('hex');
  assert.equal(digest, '75043a27d33fbf86a667d10a32621dedac8ac58fe2a5bbda6fd3924423267a18');
  console.log('Hit SHA-256', digest);
  return files;
}

// Both writers refuse the over-limit cases. Insert one complete record in an
// otherwise valid file to exercise the firmware checks independently.
function exceed(file: Buffer, key: boolean) {
  const eventsEnd = HEADER_BYTES + 512 * EVENT_BYTES;
  const at = key ? eventsEnd + 1023 * KEY_BYTES : HEADER_BYTES;
  const extra = Buffer.from(file.subarray(at, at + (key ? KEY_BYTES : EVENT_BYTES)));
  if (key) {
    extra[2] = 50; // Final event now has keys at 0, 50 and 100%.
  } else {
    extra.writeUInt32LE(512000); // Prepend the latest event in descending start order.
  }
  const copy = Buffer.concat([file.subarray(0, at), extra, file.subarray(at)]);
  copy.writeUInt16LE(key ? 1025 : 513, key ? 8 : 6);
  return copy;
}

function peak(frame: number[], from: number, to: number) {
  const level = frame.slice(from - 1, to).map((c) => Math.max(c >> 16, (c >> 8) & 255, c & 255));
  if (level.every((v) => v === level[0])) return '-';
  return from + level.indexOf(Math.max(...level));
}
function hex(c: number) {
  return '#' + c.toString(16).padStart(6, '0');
}
function gaps(frame: number[]) {
  assert(
    [...frame.slice(50, 77), ...frame.slice(139, 144)].every((c) => c === 0),
    'routing gap lit',
  );
}

function study(dir: string) {
  const run = buildHost(dir);
  const files = compareEncoders();
  function frames(name: Name, times: number[]) {
    const rows = run(files.get(name)!, times);
    assert(rows, name + ' rejected by receiver');
    for (const row of rows) {
      gaps(row.actual);
      gaps(row.reference);
    }
    return rows;
  }
  for (const name of ['events512', 'keys1024'] as const) {
    const file = files.get(name)!;
    const accepted = run(file, [0, 511999]);
    assert(accepted && accepted.every((row) => row.actual.every((rgb) => rgb === 0x123456)));
    const oversized = exceed(file, name === 'keys1024');
    assert.equal(run(oversized, []), null);
    assert.equal(run(oversized, [], true), null);
  }
  const hold = frames('hit', [309999, 310000, 312000, 314999, 315000]);
  for (const row of hold.slice(1, 4)) assert.deepEqual(row.actual, row.reference);
  for (const row of [hold[0]!, hold[4]!]) assert(row.actual.every((c) => !c));
  // Negative control. Routing protection is an explicit part of each clip in v5.
  const whole = run(files.get('whole')!, [320000]);
  assert(whole && whole[0]!.actual.every((c) => c === 0xff8200));
  console.log('Whole-strip replacement lights all 32 routing addresses');
  const times = [
    275000, 275850, 276700, 277550, 278399, 278400, 281000, 285250, 286155, 309999, 310000, 314999, 315000, 315500,
    316000, 319340, 319999, 320000, 320299, 320300, 334999,
  ];
  const plain = frames('minute', times);
  const mixed = frames('overlap', times);
  const accent = frames('accent', times);
  const budget = frames('budget', times);
  console.log('Show ms | incoming vs v5 heads (up/return/shield) | final RGB differences out of 164');
  times.forEach((ms, i) => {
    const { actual, reference, incoming, head } = plain[i]!;
    const heads = (f: number[], shield: number | string) => [peak(f, 1, 33), peak(f, 34, 50), shield].join('/');
    const v5 = heads(actual, head ? peak(actual, 78, 139) : '-');
    console.log(ms, heads(incoming, head || '-'), v5, reference.filter((c, j) => actual[j] !== c).length);
    if (ms === 276700) {
      assert.deepEqual([incoming[14], incoming[42]], [0x00b900, 0x00b900]);
      assert.deepEqual([actual[14], actual[42]], [0x00b600, 0x00bf00]);
    }
    if (ms === 278399) assert.equal(v5, '1/50/107');
    if (ms === 278400) assert.equal(v5, '-/-/78');
    if (ms === 316000) assert.equal(head, 92);
    if (ms === 319340) assert.deepEqual([head, peak(actual, 78, 139)], [78, 80]);
    assert.deepEqual(mixed[i]!.actual, actual);
    assert.deepEqual(budget[i]!.actual, accent[i]!.actual);
    if (ms >= 320000 && ms < 320300) {
      const expected = actual.map((_, j) => (j >= 82 && j < 89 ? 0xff8200 : 0));
      assert.deepEqual(accent[i]!.actual, expected);
      const lost = actual.filter((c, j) => (j < 82 || j >= 89) && c).length;
      assert.equal(lost, ms === 320000 ? 73 : 75);
      console.log('Lit addresses lost outside accent', lost);
    } else assert.deepEqual(accent[i]!.actual, actual);
    if (ms === 310000 || ms === 314999) assert.deepEqual(actual, reference);
    if (ms === 276700 || ms === 278400 || ms === 315500 || ms === 316000) {
      const ids = ms === 276700 ? [17, 42, 16, 15, 43, 11] : [78, 83, 85, 92, 108, 138, 139, 145];
      for (const id of ids)
        console.log(id, 'incoming, blended, v5', ...[incoming, reference, actual].map((f) => hex(f[id - 1]!)));
    }
  });
  const direct = frames('overlap', [315500])[0]!;
  const continuous = frames(
    'overlap',
    Array.from({ length: 76 }, (_, i) => 314000 + 20 * i),
  );
  assert.deepEqual(direct, continuous.at(-1));
  assert.equal(direct.head, 85);
  assert.equal(direct.incoming[82], 0x4ad300);
  assert.deepEqual(direct.incoming.slice(137, 139), [0x393939, 0x4f4f4f]);
  assert.deepEqual(direct.actual.slice(137, 139), [0, 0]);
  assert.equal(direct.reference[82], 0x61696e);
  assert.equal(direct.actual[82], 0xcccccc);
  console.log('PASS: both encoders, firmware loading and playback probes for 18 prop IDs');
  checkMinute(run, files.get('minute')!);
  checkProduction(run);
  checkRemote(dir);
  checkLayers(
    run,
    (sketch) => {
      const trial = join(dir, 'trial');
      mkdirSync(trial);
      return buildHost(trial, sketch);
    },
    files,
    times,
  );
}

const dir = mkdtempSync(join(tmpdir(), 'picolume-study-'));
try {
  study(dir);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
