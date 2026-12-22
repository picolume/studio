import { afterEach, describe, expect, it } from 'vitest';
import { edgeSoftness, momentAt, paletteAt, sampleCustom, startCustom, toHex } from './customEffect';
import { interpretLooks, describeLooks, lookInstructions } from './lookReply';
import {
  borrowable,
  excerpt,
  lookChanges,
  lookSupport,
  nextTag,
  sameLook,
  targetLook,
  withLook,
  type Look,
  type LookTarget,
} from './looks';
import type { Clip, CustomEffect, Show, StripSegment } from './model';
import { buildFrameContext, propScene } from './render';
import { parseShow, serializeShow } from './schema';
import { designerShow } from './studio';
import { TempoMap } from './tempo';
import { addLooks, applyLook, changeLook, discardLook, optionsFor, restoreLook, useLooks } from '../state/looks';
import { edit, loadDocument, undo, useEditor } from '../state/store';

/** One beat is one second, so beat 315 is 5:15 in the recording. */
const tempo = [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }];
const tm = new TempoMap(tempo);
const solid = (name: string, leds: number, color = '#000000'): StripSegment => ({
  name,
  leds,
  effect: 'solid',
  params: { color },
});
const custom = (effect: CustomEffect): Look => ({ effect: 'custom', params: {}, custom: effect });
const stripes = (): CustomEffect => {
  const ribbon = startCustom('Soft ribbon');
  return {
    ...ribbon,
    name: '2026 reference',
    color: { ...ribbon.color, softness: 0, size: 35, loop: true, clock: { value: 2.45, unit: 'seconds' } },
  };
};
const parts = (shield: Look, eye: Look): StripSegment[] => [
  solid('Leg', 50, '#00c800'),
  solid('Back run', 27),
  { name: 'Shield', leds: 62, ...shield },
  solid('Neck run', 5),
  { name: 'Eye', leds: 20, ...eye },
];
const pulse = custom({
  ...startCustom('Slow pulse', '#7800dc'),
  brightness: { low: 45, high: 240, clock: { value: 1.5, unit: 'seconds' } },
});
/** The 5:10 hit, the 5:15 drive and the 5:35 change, each with its historical blend. */
function season(shield: Look = custom(stripes())): Show {
  const show = structuredClone(designerShow());
  show.tempo = tempo;
  show.lengthBeats = 400;
  show.sequences = [];
  show.marks = [];
  show.cues = { A: null, B: null, C: null, D: null };
  show.profiles[0]!.dark = [
    { from: 51, to: 77 },
    { from: 140, to: 144 },
  ];
  const clip = (id: string, start: number, end: number, patch: Partial<Clip>): Clip => ({
    id,
    trackId: show.tracks[0]!.id,
    start,
    length: end - start,
    effect: 'segments',
    params: {},
    ...patch,
  });
  const steady = (color: string): Look => ({ effect: 'solid', params: { color } });
  show.clips = [
    clip('hit', 310, 315, { segments: parts(steady('#be37ff'), steady('#7800dc')) }),
    clip('drive', 315, 335, {
      segments: parts(shield, pulse),
      blend: { kind: 'cross', length: { value: 1, unit: 'seconds' }, hold: false },
    }),
    clip('gold', 335, 360, {
      segments: parts(steady('#000000'), steady('#ff8200')),
      blend: { kind: 'cross', length: { value: 3, unit: 'seconds' }, hold: false },
    }),
  ];
  return show;
}
const shield: LookTarget = { clipId: 'drive', part: 'Shield' };
const frame = (show: Show, ms: number) => {
  const scene = propScene(buildFrameContext(show, tm, ms), 0)!;
  return Array.from({ length: 164 }, (_, i) => toHex(scene.color(i)));
};

describe('three looks for the shield at 5:15', () => {
  const show = season();
  const looks = {
    B: custom(startCustom('Soft ribbon')),
    C: custom(startCustom('Rising light', '#7800dc')),
  };

  it('plays the approach at 5:08 through the end of the exit blend at 5:38', () => {
    expect(excerpt(show, show.clips[1]!, tm)).toEqual({ from: 308000, to: 338000, exit: true });
    expect(excerpt(show, show.clips[2]!, tm)).toEqual({ from: 330000, to: 363000, exit: false });
  });

  it('changes only the shield, from the entry blend to the exit blend', () => {
    const original = JSON.stringify(show);
    for (const look of Object.values(looks)) {
      const option = withLook(show, shield, look);
      for (const ms of [308000, 312000, 315000, 315500, 316000, 325000, 334999, 336500, 338000, 350000]) {
        const before = frame(show, ms),
          after = frame(option, ms);
        const changed = before.flatMap((c, i) => (c === after[i] ? [] : [i + 1]));
        expect(changed.every((led) => led >= 78 && led <= 139)).toBe(true);
        // Nothing before the entry or after the exit. The exit blend still carries the chosen look.
        expect(changed.length > 0).toBe(ms > 315000 && ms < 338000);
      }
    }
    expect(JSON.stringify(show)).toBe(original);
  });

  it('keeps the hold still visible as the clip starts', () => {
    for (const look of Object.values(looks))
      expect(frame(withLook(show, shield, look), 315000)).toEqual(frame(show, 314999));
  });

  it('raises a level band of light by height', () => {
    const rising = looks.C.custom!;
    const heights = Array.from({ length: 11 }, (_, i) => i / 10);
    const brightest = (counts: number) => {
      const levels = heights.map((_, i) => {
        const { rgb } = sampleCustom(rising, { ms: 0, beats: counts }, i, 11, heights);
        return rgb[0] + rgb[1] + rgb[2];
      });
      return levels.indexOf(Math.max(...levels));
    };
    expect([0, 1.2, 2, 3.2].map(brightest)).toEqual([0, 3, 5, 8]);
  });

  it('reports the clip as preview only and counts the rest of the show', () => {
    const plain = season({
      effect: 'meteor',
      params: { color: '#ffffff', speed: 1, width: 0.25, reverse: false },
    });
    for (const c of plain.clips) delete c.blend;
    plain.clips[1]!.segments![4] = solid('Eye', 20, '#7800dc');
    const fits = lookSupport(plain, 'drive');
    expect(fits).toMatchObject({ state: 'fits', reasons: [], maxEvents: 512, maxKeys: 1024, elsewhere: 0 });
    expect(fits.clipEvents).toBeGreaterThan(0);

    const preview = lookSupport(withLook(plain, shield, looks.B), 'drive');
    expect(preview).toMatchObject({ state: 'preview', clipEvents: 0, elsewhere: 0 });
    expect(preview.events).toBe(fits.events - fits.clipEvents);
    expect(preview.reasons.join()).toContain('Soft ribbon');

    // Another clip that cannot export is not this look's fault, but it is still reported.
    const other = withLook(plain, { clipId: 'gold', part: 'Shield' }, looks.B);
    expect(lookSupport(other, 'drive')).toMatchObject({ state: 'fits', elsewhere: 1 });
  });

  it('refuses a look that lights protected strip', () => {
    const plain = season();
    for (const c of plain.clips) delete c.blend;
    plain.clips[1]!.segments![4] = solid('Eye', 20, '#7800dc');
    const back = withLook(
      withLook(plain, shield, solid('', 1, '#00ff00')),
      { clipId: 'drive', part: 'Back run' },
      solid('', 1, '#ffffff'),
    );
    expect(lookSupport(back, 'drive')).toMatchObject({ state: 'blocked' });
  });
});

describe('B2, revised from B with one detail of A', () => {
  const a = custom(stripes()),
    b = custom(startCustom('Soft ribbon'));

  it('takes only the hard edges and says so', () => {
    const edges = borrowable(b, a).find((d) => d.name === 'Color edges')!;
    expect(edges.changes).toEqual(['Color edges: 100% soft → 0% soft']);
    expect(edges.look).toEqual({ ...b, custom: { ...b.custom!, color: { ...b.custom!.color, softness: 0 } } });
    expect(borrowable(b, a).map((d) => d.name)).toEqual(['Color edges', 'Where colors go', 'Color movement']);
    expect(b.custom!.color.softness).toBe(100);
  });

  it('starts hard, softens from 5:17 to 5:18 and never moves the head', () => {
    const b2 = structuredClone(b.custom!);
    b2.color.softness = 0;
    b2.color.soften = { to: 100, at: 2, for: 1, unit: 'seconds' };
    b2.motion!.trail = 4;
    const soft = (s: number) => edgeSoftness(b2.color, momentAt(tm, 315000, 315000 + s * 1000));
    expect([0, 1.999, 2, 2.5, 3, 15].map(soft)).toEqual([0, 0, 0, 50, 100, 100]);
    for (let ms = 315000; ms < 335000; ms += 1730) {
      const at = momentAt(tm, 315000, ms);
      for (const led of [0, 7, 30, 61]) {
        const now = sampleCustom(b2, at, led, 62, null);
        expect(now.behind).toBe(sampleCustom(b.custom!, at, led, 62, null).behind);
        if (ms >= 318000) expect(now.color).toEqual(sampleCustom(b.custom!, at, led, 62, null).color);
      }
    }
    expect(toHex(paletteAt({ ...b2.color, softness: 0 }, 12))).toBe('#00ff28');
    expect(lookChanges(b, custom(b2))).toEqual([
      'Color edges: 100% soft → 0% soft, then 100% after 2 seconds, over 1 second',
      'Trail: 9 lights behind the head → 4 lights behind the head',
    ]);
    const show = withLook(season(), shield, custom(b2));
    expect(parseShow(serializeShow(show))).toEqual(show);
    expect(JSON.parse(serializeShow(show)).schemaVersion).toBe(3);
  });

  it('never offers a pair that cannot work', () => {
    const still = custom(startCustom('Steady', '#ffffff'));
    const onHead = structuredClone(b);
    onHead.custom!.color.along = 'head';
    const names = borrowable(still, onHead).map((d) => d.name);
    expect(names).toContain('Motion');
    expect(names).not.toContain('Where colors go');
    // Taking no motion away from a look whose colors ride on the head would strand them.
    expect(borrowable(onHead, still).map((d) => d.name)).not.toContain('Motion');
    const change = custom(startCustom('Color change', '#ff0000'));
    expect(borrowable(b, change).find((d) => d.name === 'Where colors go')!.look.custom!.color).toMatchObject({
      along: 'time',
      clock: { value: 8, unit: 'counts' },
    });
  });

  it('shares controls between receiver effects and a color with custom ones', () => {
    const meteor: Look = { effect: 'meteor', params: { color: '#ffffff', speed: 1, width: 0.25, reverse: false } };
    const chase: Look = { effect: 'chase', params: { color: '#ff0000', speed: 2, width: 0.25, reverse: false } };
    expect(borrowable(meteor, chase).map((d) => d.changes)).toEqual([
      ['Color: #ffffff → #ff0000'],
      ['Speed: 1 → 2'],
    ]);
    expect(borrowable(meteor, b)[0]!.look.params.color).toBe('#00ff28');
    expect(borrowable(b, meteor)[0]!.look.custom!.color.stops).toEqual([{ at: 0, color: '#ffffff', name: '' }]);
    expect(lookChanges(meteor, b)).toEqual(['Effect: Meteor → Soft ribbon']);
  });
});

describe('keeping options', () => {
  const get = useEditor.getState;
  const options = () => optionsFor(useLooks.getState(), shield);
  const open = (show = season()) => loadDocument(show, null, 'sample');
  afterEach(() => open());

  it('letters new looks and numbers revisions', () => {
    const tags = (list: string[]) => list.map((tag) => ({ tag }));
    expect(nextTag([])).toBe('A');
    expect(nextTag(tags(['A', 'B', 'B2']))).toBe('C');
    expect(nextTag(tags(['A', 'B']), 'B')).toBe('B2');
    expect(nextTag(tags(['A', 'B', 'B2']), 'B2')).toBe('B3');
  });

  it('leaves the show, the source and the other options alone while one is revised', () => {
    open();
    const before = get();
    const [a, b] = addLooks(shield, [
      { name: 'Stripes', look: custom(stripes()) },
      { name: 'Soft ribbon', look: custom(startCustom('Soft ribbon')) },
    ]);
    const [b2] = addLooks(shield, [{ name: 'Soft ribbon', look: b!.look, from: 'B' }]);
    changeLook(shield, b2!.id, { look: borrowable(b2!.look, a!.look)[0]!.look });
    expect(options().map((o) => o.tag)).toEqual(['A', 'B', 'B2']);
    expect(options().slice(0, 2)).toEqual([a, b]);
    expect(options()[2]!.look.custom!.color.softness).toBe(0);
    expect(get()).toBe(before);
    discardLook(shield, b!.id);
    restoreLook(shield, b!, 1);
    expect(options().map((o) => o.tag)).toEqual(['A', 'B', 'B2']);
    expect(() => addLooks(shield, Array(6).fill({ name: 'x', look: b!.look }))).toThrow('Discard one');
  });

  it('uses a look in one undo step and keeps the one it replaced', () => {
    open();
    const show = get().show;
    const [a] = addLooks(shield, [{ name: 'Soft ribbon', look: custom(startCustom('Soft ribbon')) }]);
    applyLook(shield, a!);
    expect(get().past).toHaveLength(1);
    expect(targetLook(get().show, shield)!.look).toEqual(a!.look);
    expect(options().map((o) => [o.tag, o.name])).toEqual([
      ['A', 'Soft ribbon'],
      ['B', '2026 reference'],
    ]);
    applyLook(shield, options()[1]!);
    expect(options()).toHaveLength(2);
    expect(get().show).toEqual(show);
    undo();
    undo();
    expect(get().show).toEqual(show);
  });

  it('refuses a locked track or a missing part, and forgets options with the show', () => {
    open();
    const [a] = addLooks(shield, [{ name: 'Soft ribbon', look: custom(startCustom('Soft ribbon')) }]);
    edit('Lock', (d) => {
      d.tracks[0]!.lock = true;
    });
    expect(() => applyLook(shield, a!)).toThrow('Unlock');
    edit('Remove', (d) => {
      d.tracks[0]!.lock = false;
      d.clips = d.clips.filter((c) => c.id !== 'drive');
    });
    expect(() => applyLook(shield, a!)).toThrow('no longer in the show');
    open();
    expect(options()).toEqual([]);
  });

  it('changes a clip without parts, including its keyframes', () => {
    const show = season();
    const whole: LookTarget = { clipId: 'drive', part: null };
    show.clips[1] = {
      ...show.clips[1]!,
      segments: undefined,
      effect: 'solid',
      params: { color: '#ffffff' },
      keys: [],
    } as unknown as Clip;
    delete (show.clips[1] as Partial<Clip>).segments;
    const next = withLook(show, whole, custom(stripes())).clips[1]!;
    expect(next).toMatchObject({ effect: 'custom', start: 315, length: 20, blend: show.clips[1]!.blend });
    expect('keys' in next).toBe(false);
    expect(targetLook(show, shield)).toBeNull();
    expect(sameLook(next, custom(stripes()))).toBe(true);
  });
});

describe('looks from an assistant', () => {
  const { name: _, ...ribbon } = startCustom('Soft ribbon');
  const reply = (looks: unknown[]) => JSON.stringify({ message: 'Two ideas.', looks });

  it('accepts receiver effects and custom ones', () => {
    const { looks } = interpretLooks(
      '```json\n' +
        reply([
          { name: 'Comet', note: 'Watch the return.', light: { effect: 'meteor', color: '#ffffff' } },
          { name: 'Ribbon', custom: ribbon },
        ]) +
        '\n```',
    );
    expect(looks[0]).toMatchObject({ name: 'Comet', note: 'Watch the return.', look: { effect: 'meteor' } });
    expect(looks[1]!.look).toEqual(custom({ name: 'Ribbon', ...ribbon }));
    for (const { look } of looks)
      expect(() => parseShow(serializeShow(withLook(season(), shield, look)))).not.toThrow();
    expect(interpretLooks('Try a softer edge.')).toEqual({ message: 'Try a softer edge.', looks: [] });
  });

  it.each([
    [[{ name: 'Both', light: { effect: 'solid' }, custom: ribbon }], 'looks.0'],
    [[{ name: 'Field', light: { effect: 'prism' } }], 'strip effect'],
    [[{ name: 'Extra', custom: { ...ribbon, code: 'x' } }], 'looks.0.custom'],
    [[{ name: 'Late', light: { effect: 'solid' }, start: 4 }], 'looks.0'],
    [Array(4).fill({ name: 'Many', light: { effect: 'solid' } }), 'looks'],
  ])('refuses the whole reply when one look is invalid', (looks, message) => {
    expect(() => interpretLooks(reply(looks))).toThrow(message);
  });

  it('shares the part and the looks, not the rest of the show', () => {
    const show = season();
    const text = JSON.stringify(
      describeLooks(show, shield, show.profiles[0], [], null, { from: 308000, to: 338000 }, tm, null),
    );
    expect(JSON.parse(text)).toMatchObject({ part: 'Shield', lights: 62, clip: { seconds: 20, counts: 20 } });
    for (const hidden of [show.name, show.performers[0]!.label, 'Eye', 'ff8200'])
      expect(text).not.toContain(hidden);
    expect(lookInstructions.length).toBeLessThan(6500);
  });
});
