import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync, zipSync } from 'fflate';
import { compileShow } from './compile';
import { showBinary, lightingDifferences } from './binary';
import { parseShow } from './schema';
import { openingShow, lightCheck, afterglow, staffShow, designerShow } from './studio';
import { clockTime } from './runSheet';
import { rehearsal, projectArchive, rehearsalArchive, unpackRehearsal, verifyRehearsal } from './rehearsal';

describe('Rehearsal export', () => {
  it.each([openingShow(), lightCheck(), afterglow(), staffShow(), designerShow()])(
    'packages the same lighting file and editable project for $name',
    async (show) => {
      const result = compileShow(show);
      const bundle = await rehearsal(show, result);
      const audio: Record<string, Uint8Array> = {};
      if (show.audio) audio[show.audio.file] = readFileSync('public/' + show.audio.file.split('/').pop());
      const project = projectArchive(bundle.manifest, audio);
      const data = await rehearsalArchive(bundle, project);
      const pack = unpackRehearsal(data);
      expect(Buffer.from(pack.project).equals(project)).toBe(true);
      verifyRehearsal(show, Object.keys(audio), pack.lighting);
      const zip = unzipSync(data);
      expect(Object.keys(zip)).toEqual(['Project.lum', 'show.bin', 'Run sheet.html']);
      expect(zip['show.bin']).toEqual(showBinary(result.wire));
      const files = unzipSync(zip['Project.lum']!);
      expect(parseShow(strFromU8(files['show.json']!))).toEqual(show);
      if (show.audio) expect(Buffer.from(files[show.audio.file]!).equals(audio[show.audio.file]!)).toBe(true);
      const html = strFromU8(zip['Run sheet.html']!);
      expect(html).toContain(bundle.hash);
      expect(html.match(/<figure>/g)).toHaveLength(show.drill.length);
      expect(html.match(/☐/g)).toHaveLength(show.performers.length);
      for (const cue of result.wire.cues) expect(html).toContain(clockTime(cue!));
      await expect(rehearsalArchive({ ...bundle, hash: 'wrong' }, project)).rejects.toThrow(/match/);
    },
  );
  it('escapes user text, formats minute boundaries and follows tempo changes', async () => {
    const show = openingShow();
    show.name = '</title><script>hello</script>';
    show.marks[1]!.label = '<img src=x>';
    show.tempo.push({ startBeat: 8, bpm: 60, beatsPerMeasure: 4 });
    const { sheet } = await rehearsal(show, compileShow(show));
    expect(sheet).not.toContain('<script>');
    expect(sheet).toContain('&lt;img src=x&gt;');
    expect(sheet).toContain('00:12.00');
    expect(clockTime(59999)).toBe('01:00.00');
  });
  it('blocks an empty or invalid lighting program', async () => {
    const show = openingShow();
    show.performers[1]!.propId = 1;
    await expect(rehearsal(show, compileShow(show))).rejects.toThrow();
    await expect(rehearsal({ ...show, clips: [] }, compileShow({ ...show, clips: [] }))).rejects.toThrow();
  });
});

describe('Lighting comparisons', () => {
  const show = openingShow();
  const result = compileShow(show);
  const lights = showBinary(result.wire);
  it('requires an exact match, including prop settings, event data and cues', () => {
    expect(lightingDifferences(result.wire, lights)).toEqual([]);
    for (const [offset, reason] of [
      [10, 'header'],
      [24, 'prop settings'],
      [1810, 'lighting events'],
      [lights.length - 1, 'remote cues'],
    ] as const) {
      const changed = lights.slice();
      changed[offset] = changed[offset]! ^ 1;
      expect(lightingDifferences(result.wire, changed)).toEqual([reason]);
      expect(() => verifyRehearsal(show, [show.audio!.file], changed)).toThrow(reason);
    }
    expect(lightingDifferences(result.wire, showBinary(compileShow(lightCheck()).wire))).toEqual([
      'prop settings',
      'lighting events',
      'remote cues',
    ]);
    expect(lightingDifferences(result.wire, showBinary(compileShow(afterglow()).wire)).join(' ')).toContain(
      'event count',
    );
    expect(() => verifyRehearsal(show, [], lights)).toThrow('Missing music');
  });
  it('rejects an incomplete, unrelated or unsupported receiver file', () => {
    for (const file of [
      lights.slice(0, 10),
      lights.slice(0, -1),
      lights.slice(0, 1808),
      new Uint8Array(30000),
      new Uint8Array(lights.length),
    ]) {
      expect(() => lightingDifferences(result.wire, file)).toThrow();
    }
  });
  it('rejects unrelated archives, missing files and oversized data', () => {
    const pack = { 'Project.lum': new Uint8Array(1), 'show.bin': lights, 'Run sheet.html': new Uint8Array(1) };
    for (const entries of [
      { 'Project.lum': pack['Project.lum'] },
      { ...pack, '../show.bin': lights },
      { ...pack, 'show.bin': new Uint8Array(200000) },
    ]) {
      expect(() => unpackRehearsal(zipSync(entries))).toThrow();
    }
  });
});
