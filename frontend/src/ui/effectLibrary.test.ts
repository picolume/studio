// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startCustom } from '../core/customEffect';
import type { Show } from '../core/model';
import { readEffects } from '../core/myEffects';
import { parseShow, serializeShow } from '../core/schema';
import { designerShow } from '../core/studio';
import { getBackend } from '../platform/backend';
import { useMyEffects } from '../state/myEffects';
import { loadDocument, undo, useEditor } from '../state/store';
import { addPicked, placeEffect } from './effectShelf';
import { Inspector } from './Inspector';
import { space, useSpace } from './session';

const get = useEditor.getState;
const stored = () => localStorage.getItem('PicoLume.effects')!;
function season(clips = true): Show {
  const show = structuredClone(designerShow());
  show.sequences = [];
  show.lengthBeats = 100;
  show.clips = clips
    ? [9, 4].map((trail, i) => {
        const custom = startCustom('Soft ribbon');
        custom.motion!.trail = trail;
        return {
          id: 'c' + i,
          trackId: show.tracks[0]!.id,
          start: i * 8,
          length: 8,
          effect: 'custom',
          params: {},
          custom,
        };
      })
    : [];
  return show;
}
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  localStorage.clear();
  useMyEffects.setState({ phase: 'loading', items: [], error: '' });
  loadDocument(season(), null, 'sample');
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  space({ effect: null, picked: null, tab: 'Inspector' });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
async function openPanel() {
  act(() => space({ tab: 'Effects' }));
  act(() => root.render(createElement(Inspector, { key: Math.random() })));
  await settle();
}
const shelf = (title: string) => document.querySelector(`[role="group"][aria-label="${title}"]`);
const tiles = (title: string) =>
  [...(shelf(title)?.querySelectorAll('.effectTile b') ?? [])].map((b) => b.textContent);
async function click(label: string, within: ParentNode = document) {
  const btn = [...within.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label,
  );
  if (!btn || btn.disabled) throw Error('Expected enabled button ' + label);
  act(() => btn.click());
  await settle();
}
const useTile = async (title: string, i = 0) => {
  act(() => shelf(title)!.querySelectorAll<HTMLButtonElement>('.effectTile > button')[i]!.click());
  await settle();
};

it('shows effects from the timeline, saves one and keeps it for another show', async () => {
  await openPanel();
  expect(tiles('Used here, not saved')).toEqual(['Soft ribbon', 'Soft ribbon']);
  await click('Save Soft ribbon');
  await click('Save Soft ribbon');
  expect(tiles('Saved in this show')).toEqual(['Soft ribbon', 'Soft ribbon 2']);
  expect(shelf('Used here, not saved')).toBeNull();
  expect(get().past).toHaveLength(2);

  await click('Keep Soft ribbon 2 in My effects');
  expect(tiles('My effects')).toEqual(['Soft ribbon 2']);
  expect(tiles('Saved in this show')).toEqual(['Soft ribbon']);
  expect(readEffects(stored())).toHaveLength(1);
  // Undoing show edits is separate from what this person keeps.
  act(() => void undo());
  expect(readEffects(stored())).toHaveLength(1);

  act(() => loadDocument(season(false), null, 'sample'));
  await openPanel();
  expect(get().show.library ?? []).toEqual([]);
  // Looking at an effect, however often, never changes the show.
  const untouched = get().show;
  await useTile('My effects');
  await useTile('My effects');
  expect(get().show).toBe(untouched);
  expect(document.querySelector('.effectPreview')!.textContent).toContain('4 behind it');
  expect(useSpace.getState().tab).toBe('Effects');
  await click('Add at playhead');
  const { show, past } = get();
  expect(past).toHaveLength(1);
  expect(show.clips).toMatchObject([
    { effect: 'custom', custom: { motion: { trail: 4 } }, saved: { version: 1 } },
  ]);
  expect(show.library).toMatchObject([{ id: show.clips[0]!.saved!.id, name: 'Soft ribbon 2' }]);
  expect(parseShow(serializeShow(show)).clips).toEqual(show.clips);
  expect(useSpace.getState().tab).toBe('Inspector');
});

it('finds saved effects by name with the built-in ones', async () => {
  await openPanel();
  const box = document.querySelector<HTMLInputElement>('[aria-label="Find an effect"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'ribbon');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(tiles('Used here, not saved')).toHaveLength(2);
  expect(document.querySelector('.scroll')!.textContent).not.toContain('Rainbow');
});

it('previews a built-in effect and adds it only when asked', async () => {
  await openPanel();
  const before = get().show;
  await click('Rainbow');
  expect(get().show).toBe(before);
  expect(document.querySelector('.effectPreview')!.getAttribute('aria-label')).toBe('Preview of Rainbow');
  act(() => addPicked());
  expect(get().show.clips.at(-1)!.effect).toBe('rainbow');
  // The Inspector is showing now, so the shortcut has nothing to add.
  act(() => addPicked());
  expect(get().show.clips).toHaveLength(before.clips.length + 1);
});

it('keeps the preview open while its effect is saved and kept', async () => {
  await openPanel();
  await useTile('Used here, not saved');
  await click('Save Soft ribbon');
  expect(useSpace.getState().picked!.from).toBe('show');
  await click('Keep Soft ribbon in My effects');
  expect(useSpace.getState().picked!.from).toBe('mine');
  expect(shelf('My effects')!.querySelector('[aria-pressed="true"]')).not.toBeNull();
  await click('Close preview');
  expect(document.querySelector('.effectPreview')).toBeNull();
});

it('says why a locked track takes nothing', async () => {
  const show = season();
  for (const t of show.tracks) t.lock = true;
  act(() => loadDocument(show, null, 'sample'));
  await openPanel();
  await click('Rainbow');
  await click('Add at playhead');
  expect(get().show).toBe(show);
  expect(useSpace.getState().tab).toBe('Effects');
});

it('saves any effect to a file, and another computer can add it', async () => {
  const files: [string, string][] = [];
  const store = getBackend().effects;
  vi.spyOn(store, 'save').mockImplementation(async (name, json) => (files.push([name, json]), name));
  await openPanel();
  const before = get().show;
  // Nothing is saved or kept yet, so everything on the timeline is offered.
  await click('Save to file', shelf('My effects')!);
  await click('Save 2 effects');
  expect(document.querySelector('dialog')).toBeNull();
  expect(files[0]![0]).toBe('My effects.lumeffects');
  expect(readEffects(files[0]![1]).map((s) => s.name)).toEqual(['Soft ribbon', 'Soft ribbon 2']);

  // One effect goes straight from its preview, here the second of two with the same name.
  await useTile('Used here, not saved', 1);
  await click('Save to file', document.querySelector('.effectPreview')!);
  expect(files[1]![0]).toBe('Soft ribbon.lumeffects');
  expect(get().show).toBe(before);
  expect(stored()).toBeNull();

  const open = vi.spyOn(store, 'open');
  open.mockResolvedValue(files[0]![1]);
  await click('Add from file');
  expect(tiles('My effects')).toEqual(['Soft ribbon', 'Soft ribbon 2']);
  // The single file holds an effect that came with the first one.
  open.mockResolvedValue(files[1]![1]);
  await click('Add from file');
  expect(readEffects(stored())).toHaveLength(2);

  // Kept effects are ticked, and the choice can be narrowed.
  await click('Save to file', shelf('My effects')!);
  act(() => document.querySelector<HTMLInputElement>('.fileEffects input')!.click());
  await click('Save 1 effect');
  expect(readEffects(files[2]![1])[0]!.name).toBe('Soft ribbon 2');
});

const field = (label: string) =>
  document.querySelector<HTMLInputElement | HTMLSelectElement>(`dialog [aria-label="${label}"]`)!;
async function type(label: string, value: string) {
  const el = field(label);
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
  await settle();
}

it('makes and edits an effect without touching the show', async () => {
  await openPanel();
  const before = get().show;
  await click('New custom effect');
  const editor = () => document.querySelector('dialog[aria-label="New effect"], dialog[aria-label="Edit effect"]');
  // Nothing here may save to the show behind the editor.
  expect(editor()!.querySelector('[aria-label="Saved effect"]')).toBeNull();
  expect(editor()!.textContent).not.toContain('Save colors');
  await type('Start over from', 'Slow pulse');
  await type('Effect name', 'Opener glow');
  await click('Save effect');
  expect(editor()).toBeNull();
  expect(tiles('My effects')).toEqual(['Opener glow']);
  const kept = () => readEffects(stored());
  expect(kept()[0]).toMatchObject({ kind: 'effect', name: 'Opener glow' });
  expect(JSON.stringify(kept()[0])).toContain('"name":"Opener glow"');

  // The saved effect is selected, so it can be edited again at once.
  const { id } = kept()[0]!;
  await click('Edit');
  expect(field('Effect name').value).toBe('Opener glow');
  await type('Over time', 'steady');
  await click('Close effect');
  expect(editor()!.textContent).toContain('Discard your changes?');
  await click('Keep editing');
  await click('Save effect');
  expect(kept()).toHaveLength(1);
  expect(kept()[0]!.id).toBe(id);
  expect(JSON.stringify(kept()[0])).toContain('"clock":null');
  expect(get().show).toBe(before);
  expect(get().past).toHaveLength(0);

  // Only placing it copies it into the show.
  await click('Add at playhead');
  expect(get().show.clips).toHaveLength(before.clips.length + 1);
  expect(get().past).toHaveLength(1);
  const placed = get().show;
  act(() => space({ tab: 'Effects' }));
  await click('Edit');
  await type('Over time', 'pulse');
  await click('Save effect');
  expect(get().show).toBe(placed);
});

it('copies any other effect into the editor, and keeps it open when a name is taken', async () => {
  await openPanel();
  const before = get().show;
  await click('Rainbow');
  await click('Make my own version');
  await type('Effect name', 'Stripes');
  await click('Save effect');
  await useTile('Used here, not saved');
  await click('Edit a copy');
  await type('Effect name', 'stripes');
  await click('Save effect');
  expect(document.querySelector('dialog [role="alert"]')!.textContent).toContain('has that name');
  await type('Effect name', 'Ribbon two');
  await click('Add layer');
  await click('Save effect');
  expect(readEffects(stored()).map((s) => [s.kind, s.name])).toEqual([
    ['effect', 'Stripes'],
    ['layered', 'Ribbon two'],
  ]);
  // The layered effect opens again with its layer.
  await click('Edit');
  expect(document.querySelector('dialog')!.textContent).toContain('Layer 1');
  await click('Cancel');
  expect(document.querySelector('dialog')).toBeNull();
  expect(get().show).toBe(before);
});

it('never writes over a list it cannot read', async () => {
  localStorage.setItem('PicoLume.effects', '{"format":"picolume-effects","version":9,"effects":[]}');
  await openPanel();
  expect(shelf('My effects')!.textContent).toContain('newer Studio');
  await click('Save Soft ribbon');
  await click('Details of Soft ribbon');
  await click('Keep in My effects');
  expect(stored()).toContain('"version":9');
  expect(useMyEffects.getState().items).toEqual([]);
});

it('uses a kept effect on one part and copies it into the show', async () => {
  await openPanel();
  await click('Save Soft ribbon');
  await click('Keep Soft ribbon in My effects');
  const show = season(false);
  show.clips = [
    {
      id: 'split',
      trackId: show.tracks[0]!.id,
      start: 0,
      length: 8,
      effect: 'segments',
      params: {},
      segments: [
        { name: 'Leg', leds: 100, effect: 'solid', params: { color: '#00ff00' } },
        { name: 'Tip', leds: 64, effect: 'solid', params: { color: '#ff0000' } },
      ],
    },
  ];
  act(() => {
    loadDocument(show, null, 'sample');
    useEditor.setState({ selection: { clipIds: ['split'], trackId: null } });
    space({ tab: 'Inspector' });
  });
  await settle();
  const pick = document.querySelector<HTMLSelectElement>('[aria-label="Use a saved effect"]')!;
  const option = pick.querySelector<HTMLOptionElement>('optgroup[label="My effects"] option')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(pick, option.value);
    pick.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click('Use Soft ribbon');
  const now = get();
  expect(now.past).toHaveLength(1);
  expect(now.show.clips[0]!.segments![0]).toMatchObject({
    name: 'Leg',
    leds: 100,
    effect: 'custom',
    saved: { id: now.show.library![0]!.id, fit: { leds: 100 } },
  });
  expect(now.show.clips[0]!.segments![1]).toEqual(show.clips[0]!.segments![1]);
});

it('opens the choices at the drop when parts do not match', async () => {
  const show = season(false);
  const track = show.tracks[0]!.id;
  show.library = [
    {
      id: 'odd',
      kind: 'layered',
      name: 'Odd',
      note: '',
      versions: [
        {
          leds: 20,
          step: {
            effect: 'segments',
            params: {},
            length: 4,
            segments: [
              { name: 'One', leds: 10, effect: 'solid', params: { color: '#ff0000' } },
              { name: 'Two', leds: 10, effect: 'solid', params: { color: '#0000ff' } },
            ],
          },
        },
      ],
    },
  ];
  act(() => loadDocument(show, null, 'sample'));
  await openPanel();
  act(() => placeEffect({ from: 'show', id: 'odd' }, track, 12));
  await settle();
  expect(get().show.clips).toEqual([]);
  expect(document.querySelector('.placeSaved')!.textContent).toContain('Choose what plays on every part first.');
  expect(useSpace.getState().effect).toMatchObject({ trackId: track, start: 12 });
});
