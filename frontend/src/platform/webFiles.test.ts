import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import { afterglow, openingShow, lightCheck, staffShow, designerShow } from '../core/studio';
import { serializeShow, parseShow } from '../core/schema';
import { importLegacyProject } from '../core/legacy';
import { webFiles } from './webFiles';
import { compileShow } from '../core/compile';
import { productionShow } from '../core/production.fixture';
import { showBinary } from '../core/binary';
import { rehearsal, rehearsalArchive } from '../core/rehearsal';
import { createHash } from 'node:crypto';
import { initialFinale } from '../core/finale';
import { savePlan } from '../core/plans';
import { sketchDrawing } from '../core/drawing';
import { createReview } from '../state/review';
import { loadDocument, useEditor } from '../state/store';

afterEach(async () => {
  await webFiles.resetAudio();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it.each(
  Object.entries({
    sample: afterglow,
    field: openingShow,
    check: lightCheck,
    staff: staffShow,
    designer: designerShow,
    looks: () => productionShow({ playable: false }),
  }),
)('keeps %s output identical to the Go contract fixture', (key, make) => {
  const fx = JSON.parse(readFileSync('../internal/showbin/testdata/' + key + '_wire.json', 'utf8'));
  const wire = compileShow(make()).wire;
  expect(wire).toEqual(fx.show);
  expect(createHash('sha256').update(showBinary(wire)).digest('hex')).toBe(fx.browserSHA256);
});
function acceptedFinale() {
  loadDocument(openingShow(), null, 'sample');
  const review = createReview({ kind: 'finale', cue: 'D' }, () => false);
  const draft = review.finale(initialFinale(review.base));
  review.apply(draft);
  return useEditor.getState().committedShow;
}

function plannedShow() {
  const show = openingShow();
  savePlan(show, {
    id: 'arch',
    name: 'Arch',
    drawing: sketchDrawing(
      [
        { x: 100, y: 280 },
        { x: 100, y: 100 },
      ],
      'sketch',
    ),
    installation: { runs: [], pins: [] },
    selections: [],
    ledCount: null,
    ledType: null,
    colorOrder: null,
    brightnessCap: 255,
    parts: [],
  });
  return show;
}

it.each(Object.entries({ afterglow, openingShow, acceptedFinale, plannedShow }))(
  'saves and reopens %s with audio and retains it on an invalid open',
  async (_name, make) => {
    const demo = make();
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
    const pack = await rehearsal(demo, compileShow(demo));
    const packed = await rehearsalArchive(pack, archive);
    file = new File([new Uint8Array(packed)], pack.name);
    const copy = await webFiles.openProject();
    expect(copy?.packed).toBe(true);
    expect(copy?.path).toBeNull();
    expect(copy?.audioNames).toContain(demoFile);
    const url = webFiles.audioUrl(demoFile)!;
    expect(url).toMatch(/^blob:/);
    const mismatched = unzipSync(packed);
    mismatched['show.bin'] = showBinary(compileShow(lightCheck()).wire);
    file = new File([new Uint8Array(zipSync(mismatched, { level: 0 }))], pack.name);
    await expect(webFiles.openProject()).rejects.toThrow(/differ/);
    expect(webFiles.audioUrl(demoFile)).toBe(url);
    file = new File([new Uint8Array(zipSync({ 'show.json': strToU8('{"schemaVersion":2}') }))], 'invalid.lum');
    await expect(webFiles.openProject()).rejects.toThrow();
    const newer = zipSync({ 'show.json': strToU8(JSON.stringify({ ...demo, schemaVersion: 4 })) });
    file = new File([new Uint8Array(newer)], 'newer.lum');
    await expect(webFiles.openProject()).rejects.toThrow(/format 4/);
    expect(webFiles.audioUrl(demoFile)).toBe(url);
    expect(music.equals(new Uint8Array(await (await fetch(url)).arrayBuffer()))).toBe(true);
    vi.runAllTimers();
  },
);

// Keep the independent archived hashes. Remove only the v5 header change
// and the empty LED ranges from these whole-strip fixtures.
function legacyLayout(data: Uint8Array) {
  const header = data.slice(0, 1808);
  expect(header[4]).toBe(5);
  header[4] = 3;
  const chunks = [header];
  let offset = 1808;
  for (let i = 0; i < new DataView(data.buffer).getUint16(6, true); i++, offset += 52) {
    chunks.push(data.slice(offset, offset + 48));
    expect(data.slice(offset + 48, offset + 52)).toEqual(new Uint8Array(4));
  }
  return Buffer.concat([...chunks, data.slice(offset)]);
}

it('preserves the original Studio lighting across all 16 effects, track priority, profile patches and cues', () => {
  // SHA-256 generated by bingen.GenerateFromJSON at af74189, independent of this compiler.
  const original = readFileSync('../internal/showbin/testdata/original_project.json', 'utf8');
  const { show } = importLegacyProject(original);
  const result = compileShow(parseShow(serializeShow(show)));
  expect(result.eventCount).toBe(18);
  expect(
    createHash('sha256')
      .update(legacyLayout(showBinary(result.wire)))
      .digest('hex'),
  ).toBe('de39623519c00fc092ff63703a9526ff7af78836cb71f6bde87cd71fc4e455f5');
});

it('preserves the original all-address profile through conversion without inventing performers', () => {
  const original = JSON.parse(readFileSync('../internal/showbin/testdata/original_project.json', 'utf8'));
  original.settings.profiles[0].assignedIds = '1-224';
  const { show } = importLegacyProject(JSON.stringify(original));
  expect(show.performers).toHaveLength(18);
  const converted = parseShow(serializeShow(show));
  // Captured from the original Go writer at af74189 with this profile assignment.
  expect(
    createHash('sha256')
      .update(legacyLayout(showBinary(compileShow(converted).wire)))
      .digest('hex'),
  ).toEqual('cc15ef89bed0668e3c627682b12dd42ecb35ba2b00f10336db1b78caab861991');
  converted.performers[17]!.propId = 224;
  const profiles = compileShow(converted).wire.profiles;
  expect(profiles[0]!.props).toContain(18);
  expect(profiles[0]!.props).not.toContain(224);
  expect(profiles[1]!.props).toContain(224);
});
