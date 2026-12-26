// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isEffect } from '../core/myEffects';
import type { Frame } from '../core/pictures';
import { openingShow } from '../core/studio';
import { getBackend, type Assistant } from '../platform/backend';
import { useMyEffects } from '../state/myEffects';
import { edit, loadDocument, undo, useEditor } from '../state/store';
import AIEffectDesigner from './AIEffectDesigner';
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
    clearRect() {},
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

function openDesigner() {
  localStorage.setItem('PicoLume.ai.active', 'openai');
  localStorage.setItem('PicoLume.ai.openai', JSON.stringify({ provider: 'openai', model: 'sample' }));
  act(() => root.render(createElement(AIEffectDesigner, { api, close })));
}

it('requires API setup when chat uses Ollama and keeps local preview and manual editing available', async () => {
  const requests = vi.spyOn(api, 'AIRequest');
  act(() => root.render(createElement(AIEffectDesigner, { api, close })));
  await click('Choose an API provider');
  expect(document.querySelector('select')?.textContent).not.toContain('Ollama');
  expect(document.querySelector('input[type=password]')).toBeTruthy();
  act(() => document.querySelector<HTMLButtonElement>('[aria-label="Back to designer"]')!.click());
  await click('Fine-tune');
  await click('Keep version');
  expect(document.querySelector('[aria-label="LED strip preview"]')).toBeTruthy();
  const original = get().show;
  const library = useMyEffects.getState();
  vi.spyOn(getBackend().effects, 'read').mockResolvedValue('');
  const write = vi.spyOn(getBackend().effects, 'write').mockResolvedValue(true);
  await click('Save to My effects');
  expect(write).toHaveBeenCalledTimes(1);
  expect(useMyEffects.getState().items).toMatchObject([
    { name: 'Ember Trail', versions: [{ look: { custom: { motion: { trail: 24 } } } }] },
  ]);
  expect(get().show).toBe(original);
  expect(get().dirty).toBe(false);
  expect(requests).not.toHaveBeenCalled();
  act(() => useMyEffects.setState(library));
});

it('designs and revises just one effect, then locally reviews and applies the chosen version to a group', async () => {
  const request = vi.spyOn(api, 'AIRequest');
  const draft = (trail: number) => ({
    text: JSON.stringify({ name: 'Spark', design: { ...comet.design, motion: { trail } } }),
    input: 830,
    output: 100,
  });
  request.mockResolvedValueOnce(draft(12)).mockResolvedValueOnce(draft(6));
  openDesigner();
  const original = get().show;
  await click('Ember Trail');
  await click('Generate effect');
  expect(request.mock.calls[0]!.slice(0, 2)).toEqual(['openai', 'sample']);
  expect(JSON.parse(request.mock.calls[0]![3])).toEqual({ leds: 164, counts: 8, request: expect.any(String) });
  act(() => {
    const box = document.querySelector('textarea')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Halve the trail');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('Generate revision');
  expect(JSON.parse(request.mock.calls[1]![3]).current.design.motion.trail).toBe(12);
  expect(text()).toContain('6 trailing LEDs');
  expect(text()).toContain('Changes from V1');
  expect(text()).toContain('12 lights behind the head → 6 lights behind the head');
  await click('Compare with V1');
  expect(document.querySelectorAll('[aria-label="LED strip preview"]')).toHaveLength(2);
  expect(document.querySelectorAll('[aria-label="Preview beat"]')).toHaveLength(1);
  await click('Restore V1');
  expect(document.querySelectorAll('[aria-label="LED strip preview"]')).toHaveLength(1);
  expect(button('V2 · Spark')).toBeTruthy();
  expect(text()).toContain('12 trailing LEDs');
  act(() => {
    const target = document.querySelector<HTMLSelectElement>('.effectPlacement select')!;
    target.value = 'group:trio1';
    target.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click('Preview in show');
  expect(get().show).toBe(original);
  expect(text()).toContain('Add top track Spark for Trio 1');
  await click('Apply changes');
  expect(request).toHaveBeenCalledTimes(2);
  expect(get().show.tracks[0]!.groupId).toBe('trio1');
  expect(get().show.clips.find((c) => c.trackId === get().show.tracks[0]!.id)).toMatchObject({
    start: 0,
    length: 8,
    custom: { name: 'Spark', motion: { trail: 12 } },
  });
  act(() => {
    undo();
  });
  expect(get().show).toStrictEqual(original);
});

it('streams the explanation, asks for direction and keeps a clarification with the original request', async () => {
  let finish!: (reply: Awaited<ReturnType<Assistant['AIRequest']>>) => void;
  const design = vi.fn<NonNullable<Assistant['design']>>();
  design.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  openDesigner();
  act(() => root.render(createElement(AIEffectDesigner, { api: { ...api, design }, close })));
  await click('Gold pulse');
  const original = document.querySelector('textarea')!.value;
  await click('Generate effect');
  expect(text()).toContain('Waiting for sample');
  act(() => design.mock.calls[0]![4]('How bright'));
  expect(text()).toContain('How bright');
  expect(text()).toContain('Example · Gold pulse');
  const question = 'How bright should it be?';
  await act(async () =>
    finish({
      text: JSON.stringify({ message: question, suggestions: ['Soft glow', 'Very bright'] }),
      input: 80,
      output: 25,
    }),
  );
  expect(document.querySelector('[role=alert]')).toBeNull();
  expect(document.querySelector('.labVersion')).toBeNull();
  await click('Soft glow');
  expect(design).toHaveBeenCalledTimes(1);
  expect(document.querySelector('textarea')!.value).toBe('Soft glow');
  design.mockResolvedValueOnce({
    text: JSON.stringify({
      message: 'A soft amber glow.',
      name: 'Glow',
      design: comet.design,
      suggestions: ['Slow down'],
    }),
    input: 100,
    output: 30,
  });
  await click('Reply to designer');
  expect(JSON.parse(design.mock.calls[1]![3])).toEqual({
    leds: 164,
    counts: 8,
    request: 'Soft glow',
    clarifications: [{ request: original, question }],
  });
  expect(text()).toContain('A soft amber glow.');
  expect(text()).toContain(question);
  expect(document.querySelector('.labUsage')?.textContent).toContain('80 in · 25 out');
  await click('Slow down');
  expect(design).toHaveBeenCalledTimes(2);
  design.mockResolvedValueOnce({
    text: JSON.stringify({ message: 'Slower glow.', name: 'Glow', design: comet.design }),
    input: 50,
    output: 10,
  });
  await click('Generate revision');
  expect(JSON.parse(design.mock.calls[2]![3])).not.toHaveProperty('clarifications');
  act(() => design.mock.calls[0]![4]('Stale partial'));
  expect(text()).not.toContain('Stale partial');
});

it('keeps independently moving layers in revisions, the library and one undoable clip', async () => {
  const base = get().show;
  const clock = { unit: 'counts', value: 8 };
  const colors = (backward: boolean, color: string) => ({
    color: {
      clock,
      backward,
      loop: true,
      stops: [
        { at: 0, color },
        { at: 50, color: '#000000' },
      ],
    },
  });
  const draft = {
    name: 'Opposing currents',
    design: colors(false, '#0088ff'),
    layers: [{ name: 'Violet', mode: 'add', amount: 70, design: colors(true, '#4400bb') }],
  };
  const request = vi
    .spyOn(api, 'AIRequest')
    .mockResolvedValue({ text: JSON.stringify(draft), input: 100, output: 40 });
  openDesigner();
  await click('Crosscurrents');
  await click('Generate effect');
  expect(text()).toContain('Toward start');
  await click('Warmer colors');
  await click('Generate revision');
  expect(JSON.parse(request.mock.calls[1]![3]).current.layers[0]).toMatchObject({
    name: 'Violet',
    mode: 'add',
    design: { color: { backward: true } },
  });
  expect(JSON.parse(request.mock.calls[1]![3]).current.layers[0]).not.toHaveProperty('id');
  await click('Fine-tune');
  expect(document.querySelector('[aria-label="Layers, top first"]')?.textContent).toContain('Violet');
  await click('Keep version');
  const previous = useMyEffects.getState();
  vi.spyOn(getBackend().effects, 'read').mockResolvedValue('');
  vi.spyOn(getBackend().effects, 'write').mockResolvedValue(true);
  await click('Save to My effects');
  expect(useMyEffects.getState().items[0]).toMatchObject({
    kind: 'layered',
    versions: [{ step: { layers: [{ name: 'Violet' }] } }],
  });
  expect(get().show).toBe(base);
  await click('Preview in show');
  await click('Apply changes');
  const clip = get().show.clips.find((c) => c.custom?.name === draft.name);
  expect(clip).toMatchObject({
    custom: { color: { backward: false } },
    layers: [{ name: 'Violet', mode: 'add', amount: 70, custom: { color: { backward: true } } }],
  });
  act(() => {
    undo();
    useMyEffects.setState(previous);
  });
  expect(get().show).toStrictEqual(base);
});

it('uses the selected Meta effort and output limit on designer requests', async () => {
  localStorage.setItem('PicoLume.ai.active', 'meta');
  localStorage.setItem('PicoLume.ai.meta', JSON.stringify({ provider: 'meta', model: 'muse-ember-1.1' }));
  const design = vi
    .fn<NonNullable<Assistant['design']>>()
    .mockResolvedValue({ text: '{"message":"Which color?"}', input: 1, output: 2 });
  act(() => root.render(createElement(AIEffectDesigner, { api: { ...api, design }, close })));
  await click('Meta · Model API · muse-ember-1.1');
  const effort = document.querySelector<HTMLSelectElement>('[aria-label="Reasoning effort"]')!;
  const limit = document.querySelector<HTMLSelectElement>('[aria-label="Output token limit"]')!;
  expect(effort.value).toBe('medium');
  expect(limit.value).toBe('16384');
  act(() => {
    effort.value = 'high';
    effort.dispatchEvent(new Event('change', { bubbles: true }));
  });
  act(() => {
    limit.value = '32768';
    limit.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click('Use settings');
  await click('Gold pulse');
  await click('Generate effect');
  expect(design.mock.calls[0]![5]).toEqual({ reasoning: 'high', maxTokens: 32768 });
  expect(JSON.parse(localStorage.getItem('PicoLume.ai.meta')!)).toMatchObject({
    reasoning: 'high',
    maxTokens: 32768,
  });
});

it('ignores canceled replies and refuses provider-supplied show actions', async () => {
  const request = vi.spyOn(api, 'AIRequest');
  let complete!: (reply: Awaited<ReturnType<Assistant['AIRequest']>>) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  openDesigner();
  await click('Gold pulse');
  await click('Generate effect');
  await click('Cancel request');
  await act(async () =>
    complete({ text: JSON.stringify({ name: 'Late', design: comet.design }), input: 0, output: 0 }),
  );
  expect(text()).not.toContain('Late');
  request.mockResolvedValueOnce({ text: JSON.stringify({ ...comet, actions: [fall] }), input: 1, output: 1 });
  await click('Generate effect');
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('Invalid effect');
  expect(get().dirty).toBe(false);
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
