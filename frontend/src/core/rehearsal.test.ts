import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { compileShow } from './compile';
import { showBinary } from './binary';
import { parseShow } from './schema';
import { openingShow, lightCheck, afterglow } from './studio';
import { clockTime } from './runSheet';
import { rehearsal, projectArchive, rehearsalArchive } from './rehearsal';

describe('Rehearsal export', () => {
  it.each([openingShow(), lightCheck(), afterglow()])(
    'packages the same lighting file and editable project for $name',
    async (show) => {
      const result = compileShow(show);
      const bundle = await rehearsal(show, result);
      const audio: Record<string, Uint8Array> = {};
      if (show.audio) audio[show.audio.file] = readFileSync('public/' + show.audio.file.split('/').pop());
      const project = projectArchive(bundle.manifest, audio);
      const zip = unzipSync(await rehearsalArchive(bundle, project));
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
