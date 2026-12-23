import { expect, it } from 'vitest';
import { startCustom } from './customEffect';
import { linkedTo } from './library';
import type { Clip, Show } from './model';
import {
  adoptEffect,
  isEffect,
  keepEffect,
  keptAs,
  mergeEffects,
  quickStep,
  readEffects,
  renameEffect,
  saveUnsaved,
  unsavedEffects,
  writeEffects,
  type Reusable,
} from './myEffects';
import { parseShow, serializeShow } from './schema';
import { designerShow } from './studio';

const ribbon = (trail: number) => {
  const custom = startCustom('Soft ribbon');
  custom.motion!.trail = trail;
  return custom;
};
const clip = (show: Show, id: string, start: number, over: Partial<Clip>): Clip => ({
  id,
  trackId: show.tracks[0]!.id,
  start,
  length: 4,
  effect: 'custom',
  params: {},
  ...over,
});
/** Two different effects share a name, one is used twice, and one clip has a layer. */
function season(): Show {
  const show = structuredClone(designerShow());
  show.sequences = [];
  delete show.library;
  show.lengthBeats = 100;
  show.clips = [
    clip(show, 'a', 0, { custom: ribbon(9) }),
    clip(show, 'b', 4, { custom: ribbon(9) }),
    clip(show, 'c', 8, { custom: ribbon(4) }),
    clip(show, 'plain', 12, { effect: 'solid', params: { color: '#ff0000' } }),
    clip(show, 'layered', 16, {
      effect: 'solid',
      params: { color: '#0000ff' },
      layers: [
        {
          id: 'l1',
          name: 'Tip',
          lights: [{ from: 1, to: 9 }],
          mode: 'replace',
          amount: 100,
          at: 0,
          for: null,
          unit: 'counts',
          effect: 'solid',
          params: { color: '#ffffff' },
        },
      ],
    }),
  ];
  return show;
}
const library = (show: Show) => (show.library ?? []).filter(isEffect);

it('lists each unsaved effect once and saves it beside another with the same name', () => {
  const show = season();
  const found = unsavedEffects(show);
  expect(found.map((u) => [u.item.kind, u.item.name, u.places.length])).toEqual([
    ['effect', 'Soft ribbon', 2],
    ['effect', 'Soft ribbon', 1],
    ['layered', 'Solid + 1 layer', 1],
  ]);
  const drawn = show.clips.map((c) => c.custom?.motion?.trail);
  expect(saveUnsaved(show, found[0]!)).toBe('Soft ribbon');
  expect(saveUnsaved(show, found[1]!)).toBe('Soft ribbon 2');
  expect(saveUnsaved(show, found[2]!)).toBe('Solid + 1 layer');
  expect(unsavedEffects(show)).toEqual([]);
  expect(library(show).map((s) => s.versions.length)).toEqual([1, 1, 1]);
  expect(show.clips.map((c) => c.custom?.motion?.trail)).toEqual(drawn);
  expect(linkedTo(show, show.clips[1]!)).toMatchObject({ item: { name: 'Soft ribbon' }, changes: [] });
  expect(linkedTo(show, show.clips[2]!)).toMatchObject({ item: { name: 'Soft ribbon 2' }, changes: [] });
  expect(parseShow(serializeShow(show))).toEqual(show);
});

it('leaves clips on a locked track untouched when it saves their effect', () => {
  const show = season();
  show.tracks[0]!.lock = true;
  const before = structuredClone(show.clips);
  saveUnsaved(show, unsavedEffects(show)[0]!);
  expect(show.clips).toEqual(before);
  expect(unsavedEffects(show)).toHaveLength(2);
});

it('lists a placed copy again once somebody changes it', () => {
  const show = season();
  for (const u of unsavedEffects(show)) saveUnsaved(show, u);
  show.clips[0]!.custom!.motion!.trail = 20;
  expect(unsavedEffects(show).map((u) => u.places.map((p) => p.id))).toEqual([['a']]);
});

it('carries an effect to another show and brings later changes as a version', () => {
  const show = season();
  for (const u of unsavedEffects(show)) saveUnsaved(show, u);
  let mine: Reusable[] = [];
  for (const item of library(show)) mine = keepEffect(mine, item);
  expect(library(show).map((s) => keptAs(mine, s))).toEqual(['same', 'same', 'same']);

  const next = season();
  next.library = [
    {
      id: 'other',
      kind: 'effect',
      name: 'Soft ribbon',
      note: '',
      versions: [{ leds: 5, look: { effect: 'fire', params: { color: '#ff0000' } } }],
    },
  ];
  const link = adoptEffect(next, mine[0]!);
  expect(library(next)[1]).toMatchObject({ id: link.id, name: 'Soft ribbon 2' });
  // Using it again adds nothing.
  expect(adoptEffect(next, mine[0]!)).toEqual(link);
  expect(next.library).toHaveLength(2);

  const edited = structuredClone(library(show)[0]!);
  if (edited.kind !== 'effect') throw Error('kind');
  const look = structuredClone(edited.versions[0]!.look);
  look.custom!.motion!.trail = 30;
  edited.versions.push({ leds: 164, look });
  expect(keptAs(mine, edited)).toBe('different');
  mine = keepEffect(mine, edited);
  expect(mine).toHaveLength(3);
  expect(mine[0]!.versions).toHaveLength(1);
  expect(adoptEffect(next, mine[0]!)).toEqual({ id: link.id, version: 2 });
});

it('keeps no link into the show a layered effect came from', () => {
  const show = season();
  for (const u of unsavedEffects(show)) saveUnsaved(show, u);
  const c = show.clips[1]!;
  const item: Reusable = {
    id: 'mix',
    kind: 'layered',
    name: 'Mix',
    note: '',
    versions: [{ leds: 164, step: { effect: c.effect, params: {}, custom: c.custom, saved: c.saved, length: 4 } }],
  };
  expect(JSON.stringify(keepEffect([], item))).not.toContain('"saved"');
  expect(item.versions[0]!.step.saved).toBeDefined();
});

it('adds an effect directly unless parts need a choice', () => {
  const show = season();
  const [effect, , layered] = unsavedEffects(show).map((u) => u.item);
  expect(quickStep(effect!, { leds: 31, parts: [] })).toMatchObject({
    fitted: true,
    fit: { leds: 31, lap: 'time' },
  });
  expect(quickStep(effect!, null)).toMatchObject({ fitted: false });
  expect(quickStep(layered!, { leds: 164, parts: [] })).toMatchObject({
    length: 4,
    step: { layers: [{ name: 'Tip' }] },
  });
  expect(quickStep(layered!, { leds: 31, parts: [] })).toBeNull();
});

it('reads back what it writes and refuses anything it would lose', () => {
  const show = season();
  const items = unsavedEffects(show).map((u, i) => ({ ...u.item, id: 'e' + i }));
  const text = writeEffects(items);
  expect(readEffects(text)).toEqual(items);
  const bad =
    (edit: (d: { version: number; format: string; effects: Record<string, unknown>[] }) => void) => () => {
      const d = JSON.parse(text);
      edit(d);
      readEffects(JSON.stringify(d));
    };
  expect(bad((d) => (d.version = 2))).toThrow('newer Studio');
  expect(bad((d) => (d.format = 'show'))).toThrow('not a Studio effects file');
  expect(bad((d) => (d.effects[0]!.glow = 1))).toThrow('damaged or from a newer Studio');
  expect(bad((d) => (d.effects[1]!.id = 'e0'))).toThrow('duplicate IDs');
  expect(() => readEffects('PK')).toThrow('not a Studio effects file');
});

it('adds effects from a file without replacing any', () => {
  const show = season();
  const items = unsavedEffects(show).map((u, i) => ({ ...u.item, id: 'e' + i, name: 'Effect ' + i }));
  expect(mergeEffects(items, structuredClone(items))).toMatchObject({ added: 0, already: 3 });
  // The same ID with different contents was changed on another computer.
  const changed = structuredClone(items[0]!);
  if (changed.kind === 'effect') changed.versions[0]!.look.custom!.motion!.trail = 1;
  const merged = mergeEffects(items, [changed]);
  expect(merged.items.slice(0, 3)).toEqual(items);
  expect(merged.items[3]).toMatchObject({ name: 'Effect 0 2' });
  expect(merged.items[3]!.id).not.toBe('e0');
});

it('places a renamed effect under its new name', () => {
  const show = season();
  saveUnsaved(show, unsavedEffects(show)[0]!);
  renameEffect(show.library![0]!, 'Blue comet');
  expect(quickStep(library(show)[0]!, null)!.step.custom!.name).toBe('Blue comet');
  expect(linkedTo(show, show.clips[0]!)!.changes).toEqual([]);
});
