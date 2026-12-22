// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startCustom } from '../core/customEffect';
import type { StripSegment } from '../core/model';
import { parseShow, serializeShow } from '../core/schema';
import { designerShow } from '../core/studio';
import { addClip } from '../state/commands';
import { compiled, edit, loadDocument, undo, useEditor } from '../state/store';
import { Inspector } from './Inspector';
import { SequenceLibrary } from './SequenceEditor';

const get = useEditor.getState;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  HTMLElement.prototype.scrollIntoView = () => {};
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  loadDocument(designerShow(), null, 'sample');
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  )!;
const click = (label: string) => act(() => button(label).click());
const field = (label: string) =>
  document.querySelector<HTMLInputElement>(`input[aria-label="${label}"], select[aria-label="${label}"]`)!;
function type(label: string, value: string) {
  const el = field(label);
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  if (el.tagName !== 'SELECT') act(() => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
}
const levels = () => [...document.querySelectorAll('.trailLevels li')].map((li) => li.getAttribute('title'));

const plain = (name: string, leds: number, color: string): StripSegment => ({
  name,
  leds,
  effect: 'solid',
  params: { color },
});
const segments = (): StripSegment[] => [
  plain('Leg', 50, '#00c800'),
  plain('Routing', 27, '#000000'),
  { name: 'Shield', leds: 62, effect: 'custom', params: {}, custom: startCustom('Soft ribbon') },
  plain('Neck', 5, '#000000'),
  plain('Eye', 20, '#7800dc'),
];

it('shortens only the trail in a saved sequence', () => {
  edit('Add', (d) => {
    d.sequences = [
      {
        id: 'bring',
        name: 'Bring it back',
        steps: [{ effect: 'segments', length: 8, params: {}, segments: segments() }],
      },
    ];
  });
  const before = get().show;
  act(() => root.render(createElement(SequenceLibrary)));
  act(() => document.querySelector<HTMLButtonElement>('.seqOpen')!.click());
  click('Select Shield');
  expect(field('One lap takes').value).toBe('4.34');
  expect(document.body.textContent).toContain('70 ms per light on 62 lights.');
  expect(levels().slice(0, 3)).toEqual(['255 of 255', '233 of 255', '211 of 255']);

  type('Trail behind the head', '4');
  expect(document.body.textContent).toContain('1 head light + 4 trailing lights');
  expect(levels()).toEqual(['255', '206', '156', '107', '57', '12'].map((v) => v + ' of 255'));
  const changes = [...document.querySelectorAll('.effectChanges li')].map((li) => li.textContent);
  expect(changes).toEqual(['Trail: 9 lights behind the head → 4 lights behind the head']);
  expect(document.body.textContent).toContain('This sequence has a custom effect.');

  click('Save sequence');
  const expected = segments();
  expected[2]!.custom!.motion!.trail = 4;
  expect(get().show.sequences![0]!.steps[0]!.segments).toEqual(expected);
  expect(get().show.profiles).toBe(before.profiles);
  expect(get().show.clips).toBe(before.clips);
  expect(parseShow(serializeShow(get().show))).toEqual(get().show);
  act(() => void undo());
  expect(get().show).toEqual(before);
});

it('edits a placed effect, keeps its color between looks and unblocks export when replaced', () => {
  addClip('custom', get().show.tracks[0]!.id, 0, 4);
  act(() => root.render(createElement(Inspector)));
  const look = () => get().show.clips.find((c) => c.id === get().selection.clipIds[0])!;
  const blocked = () => compiled(get().show).diagnostics.filter((d) => d.code === 'preview-only').length;
  expect(blocked()).toBe(1);

  type('Hex color', '#112233');
  type('Start over from', 'Slow pulse');
  expect(look().custom).toMatchObject({ name: 'Slow pulse', motion: null, brightness: { low: 45, high: 240 } });
  expect(look().custom!.color.stops[0]!.color).toBe('#112233');
  // Percentages and stored levels must agree, or opening a field would change the look.
  type('Lowest', '17.6');
  expect(look().custom!.brightness.low).toBe(45);

  click('Add a color');
  click('Add a color');
  expect(look().custom!.color.stops.map((s) => s.at)).toEqual([0, 50, 100]);
  type('Color position', '80');
  type('Hex color', '#ffffff');
  click('Swap with the color before');
  expect(look().custom!.color.stops.map((s) => [s.at, s.color])).toEqual([
    [0, '#ffffff'],
    [80, '#112233'],
    [100, '#112233'],
  ]);
  type('Where colors go', 'time');
  expect(look().custom!.color.clock).toEqual({ value: 8, unit: 'counts' });
  type('Color change lasts unit', 'seconds');
  expect(look().custom!.color.clock).toEqual({ value: 4, unit: 'seconds' });
  expect(parseShow(serializeShow(get().show))).toEqual(get().show);

  click('Put back');
  expect(look().custom).toEqual(startCustom());
  type('Effect', 'chase');
  expect(look().custom).toBeUndefined();
  expect(look().params.color).toBe('#38ceff');
  expect(blocked()).toBe(0);
});
