// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isEffect } from '../core/myEffects';
import type { Frame } from '../core/pictures';
import { openingShow } from '../core/studio';
import { getBackend, type Assistant } from '../platform/backend';
import { useMyEffects } from '../state/myEffects';
import { edit, loadDocument, useEditor } from '../state/store';
import { AssistantDialog } from './Assistant';
import { useSpace } from './session';

let root: Root;
let answer: { message: string; actions: unknown[] };
let sent: { show: { savedEffects?: { name: string; design?: unknown }[] }; previousProposal?: unknown[] };
let seen: string | undefined;
let shown: string[] = [];
vi.mock('./picture', () => ({
  drawProps: (_: unknown, frames: Frame[]) => void (shown = frames.map((f) => f.caption)),
  drawFrames: (frames: Frame[]) => frames.map((f) => f.caption).join(),
}));
const close = vi.fn();
const api: Assistant = {
  AIHasKey: async () => true,
  AISetKey: async () => {},
  AICancel: async () => {},
  AIRequest: async (_provider, _model, _instructions, input, _test, picture) => {
    sent = JSON.parse(input);
    seen = picture;
    return { text: JSON.stringify(answer), input: 0, output: 0 };
  },
};
const get = useEditor.getState;
const text = () => document.body.textContent!;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
async function click(label: string) {
  const b = button(label);
  if (!b || b.disabled) throw Error('Expected enabled button ' + label);
  await act(async () => {
    b.click();
    await new Promise((r) => setTimeout(r, 20));
  });
}
async function ask(...actions: unknown[]) {
  answer = { message: 'Here is a draft.', actions };
  // A prompt button writes a question.
  if (button('Lighting')) await click('Lighting');
  else
    act(() => {
      const box = document.querySelector('textarea')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Again');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
  await click('Send');
}
const comet = {
  op: 'newEffect',
  name: 'Comet',
  design: { color: { stops: [{ at: 0, color: '#ffffff' }] }, motion: { trail: 24 } },
};
const fall = { op: 'newShow', name: 'Fall show', performers: 24, sections: 3, bpm: 120, beats: 256 };

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform() {},
    fillRect() {},
    fillText() {},
  } as unknown as CanvasRenderingContext2D);
  useSpace.setState({ camera: 'Strips' });
  localStorage.setItem('PicoLume.ai.active', 'ollama');
  localStorage.setItem('PicoLume.ai.ollama', JSON.stringify({ provider: 'ollama', model: 'sample' }));
  loadDocument(openingShow(), null, 'sample');
  close.mockClear();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(createElement(AssistantDialog, { api, close })));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('designs, keeps and places a custom effect, then finds it among the saved ones', async () => {
  await ask({ ...comet, keep: true }, { op: 'placeEffect', effect: 'Comet', track: 'All props', start: 0 });
  expect(sent.show.savedEffects).toBeUndefined();
  await click('Apply changes');
  expect(
    get()
      .show.library?.filter(isEffect)
      .map((e) => e.name),
  ).toEqual(['Comet']);
  expect(get().show.clips.some((c) => c.start === 0 && c.effect === 'custom')).toBe(true);
  expect(useMyEffects.getState().items.map((e) => e.name)).toEqual(['Comet']);

  // Another show has it only through My effects, and only once somebody shares them.
  act(() => root.render(null));
  loadDocument(openingShow(), null, 'sample');
  act(() => root.render(createElement(AssistantDialog, { api, close })));
  act(() => document.querySelector<HTMLInputElement>('.aiShare input')!.click());
  expect(text()).toContain('Also shares the names and settings');
  await ask({ op: 'placeEffect', effect: 'comet', track: 'All props', start: 0, length: 8 });
  expect(sent.show.savedEffects).toMatchObject([{ name: 'Comet', design: { motion: { trail: 24 } } }]);
  await click('Apply changes');
  expect(get().show.clips.find((c) => c.start === 0)).toMatchObject({ effect: 'custom', length: 8 });
});

it('sends a picture only when somebody ticks it, then of the draft', async () => {
  await ask();
  expect(seen).toBeUndefined();
  act(() => document.querySelectorAll<HTMLInputElement>('.aiShare input')[1]!.click());
  expect(text()).toContain('Also shares a picture');
  await ask({ op: 'prop', name: 'Hoop', leds: 120 });
  // Nobody carries it, so the field would show nothing.
  expect(document.querySelector<HTMLSelectElement>('[aria-label="Preview camera"]')!.value).toBe('Props');
  expect(shown).toEqual(['Hoop']);
  await click('Original');
  expect(shown).toEqual([]);
  expect(seen).toMatch(/^The show at beat \d.*,Prop Standard strip$/);
  await ask();
  expect(seen).toMatch(/^Your last draft at beat .*Prop Hoop$/);
});

it('starts a new show, revises it and opens it only when asked', async () => {
  act(() => root.render(null));
  edit('Rename', (d) => void (d.name = 'Old show'));
  act(() => root.render(createElement(AssistantDialog, { api, close })));
  await ask(fall);
  expect(text()).toContain('24 performers with prop IDs 1–24 · 3 sections');
  expect(text()).toContain(
    'This closes “Old show”. Undo cannot bring it back. It has changes that are not saved.',
  );
  expect(button('Apply changes')).toBeUndefined();
  expect(button('Save “Old show”')!.className).toBe('primary');

  await ask(fall, comet, { op: 'placeEffect', effect: 'Comet', track: 'Section 1', start: 0, length: 16 });
  expect(sent.previousProposal).toMatchObject([{ op: 'newShow', name: 'Fall show' }]);
  expect(get().show.name).toBe('Old show');
  await click('Open without saving');
  expect(close).toHaveBeenCalled();
  expect(get()).toMatchObject({ dirty: true, filePath: null, show: { name: 'Fall show', lengthBeats: 256 } });
  expect(get().show.performers.map((p) => p.propId)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
  expect(get().show.clips).toMatchObject([{ start: 0, length: 16, effect: 'custom' }]);
  expect(get().past).toHaveLength(0);
});

it('still opens the new show after saving the old one from the draft', async () => {
  act(() => root.render(null));
  edit('Rename', (d) => void (d.name = 'Old show'));
  act(() => root.render(createElement(AssistantDialog, { api, close })));
  await ask(fall);
  const save = vi.spyOn(getBackend(), 'saveProject').mockResolvedValue('C:\\Old show.lum');
  await click('Save “Old show”');
  expect(save).toHaveBeenCalledTimes(1);
  expect(text()).not.toContain('not saved');
  await click('Open new show');
  expect(get().show.name).toBe('Fall show');
});

it('refuses a new show that comes late, and does not open one after the project changed', async () => {
  await ask({ op: 'marker', beat: 4, name: 'Late' }, fall);
  expect(document.querySelector('[role="alert"]')).toBeTruthy();
  expect(button('Open new show')).toBeUndefined();
  await ask(fall);
  await act(async () => edit('Rename', (d) => void (d.name = 'Changed')));
  await click('Open without saving');
  expect(document.querySelector('[role="alert"]')).toBeTruthy();
  expect(get().show.name).toBe('Changed');
});
