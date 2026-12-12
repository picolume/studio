import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import { afterglow, openingShow, lightCheck } from '../core/studio';
import { serializeShow, parseShow } from '../core/schema';
import { webFiles } from './webFiles';
import { compileShow } from '../core/compile';
import { showBinary } from '../core/binary';
import { createHash } from 'node:crypto';

afterEach(async () => {
  await webFiles.resetAudio();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it.each(Object.entries({ sample: afterglow, field: openingShow, check: lightCheck }))(
  'keeps %s output identical to the Go contract fixture',
  (key, make) => {
    const fx = JSON.parse(readFileSync('../internal/showbin/testdata/' + key + '_wire.json', 'utf8'));
    const wire = compileShow(make()).wire;
    expect(wire).toEqual(fx.show);
    expect(createHash('sha256').update(showBinary(wire)).digest('hex')).toBe(fx.browserSHA256);
  },
);
it.each([afterglow(), openingShow()])(
  'saves and reopens $name with audio and retains it on an invalid open',
  async (demo) => {
    vi.useFakeTimers();
    const demoFile = demo.audio!.file;
    const filename = demoFile.split('/').pop()!;
    const music = readFileSync('public/' + filename);
    const network = fetch;
    vi.stubGlobal('fetch', (url: string) => (url === './' + filename ? new Response(music) : network(url)));
    let downloaded = '',
      file: File;
    vi.stubGlobal('document', {
      createElement: (tag: string) =>
        tag === 'a'
          ? {
              href: '',
              click() {
                downloaded = this.href;
              },
            }
          : {
              get files() {
                return [file];
              },
              onchange: () => {},
              click() {
                this.onchange();
              },
            },
    });
    const name = await webFiles.saveProject(null, serializeShow(demo), false);
    expect(name).toBe(demo.name + '.lum');
    const response = await fetch(downloaded);
    const archive = new Uint8Array(await response.arrayBuffer());
    const entries = unzipSync(archive);
    expect(parseShow(strFromU8(entries['show.json']!))).toEqual(demo);
    expect(music.equals(entries[demoFile]!)).toBe(true);
    file = new File([archive], name!);
    const opened = await webFiles.openProject();
    expect(parseShow(opened!.json)).toEqual(demo);
    const url = webFiles.audioUrl(demoFile)!;
    expect(url).toMatch(/^blob:/);
    file = new File([new Uint8Array(zipSync({ 'show.json': strToU8('{"schemaVersion":2}') }))], 'invalid.lum');
    await expect(webFiles.openProject()).rejects.toThrow();
    expect(webFiles.audioUrl(demoFile)).toBe(url);
    expect(music.equals(new Uint8Array(await (await fetch(url)).arrayBuffer()))).toBe(true);
    vi.runAllTimers();
  },
);
