// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { minuteShow } from '../core/minute.fixture';
import { loadDocument, undo, useEditor } from '../state/store';
import { PartTiming } from './PartTiming';
import { space, useSpace } from './session';

const get = useEditor.getState;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  loadDocument(minuteShow(), null, 'next');
  act(() => root.render(createElement(PartTiming)));
  act(() => space({ partTiming: { clipId: 'build', part: 'Leg up' } }));
});
afterEach(() => {
  act(() => space({ partTiming: null }));
  act(() => root.unmount());
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const labeled = <T extends HTMLElement>(name: string) =>
  document.querySelector<T>('[aria-label="' + name + '"]') ?? null;
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(text))!;
const click = (el: HTMLElement) => act(() => el.click());
function type(name: string, text: string) {
  const input = labeled<HTMLInputElement>(name)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => {
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}
const report = () => {
  act(() => void vi.advanceTimersByTime(300));
  return labeled('What changes')!.textContent!;
};

it('shortens the first climb on both sides and restores it with one undo', () => {
  const before = get().show;
  expect(labeled<HTMLInputElement>('Ends')!.value).toBe('4:38.400');
  type('Lasts (s)', '2.9');
  expect(labeled<HTMLInputElement>('Ends')!.value).toBe('4:37.900');
  // The show has not changed yet.
  expect(get().show).toBe(before);
  const text = report();
  expect(text).toContain('Climb now ends at 4:37.900 instead of 4:38.400, then Solid plays');
  expect(text).toContain('lasts until 4:38.000, so its last 0.1 s now shows Solid');
  expect(text).toContain('No difference in Back routing, Shield, Eye routing, Eye');
  click(button('Apply'));
  expect(useSpace.getState().partTiming).toBeNull();
  const parts = get().show.clips.find((c) => c.id === 'build')!.segments!;
  for (const i of [0, 1]) {
    expect(parts[i]!.later![0]!.at.value).toBe(2.9);
    expect(parts[i]!.custom!.motion!.clock.value).toBe(2.9);
  }
  expect(get().past).toHaveLength(1);
  act(() => void undo());
  expect(get().show).toEqual(before);
});
it('moves one side alone when asked', () => {
  click(document.querySelector<HTMLElement>('.partFacts input[type="checkbox"]')!);
  click(labeled('End 0.5 s sooner')!);
  click(button('Apply'));
  const parts = get().show.clips.find((c) => c.id === 'build')!.segments!;
  expect(parts.slice(0, 2).map((p) => p.later![0]!.at.value)).toEqual([2.9, 3.4]);
});
it('explains why an edge on a fixed hit stays', () => {
  const before = get().show;
  act(() => space({ partTiming: null }));
  act(() => space({ partTiming: { clipId: 'fast', part: 'Eye' } }));
  click(labeled('End 0.5 s sooner')!);
  expect(document.querySelector('[role="alert"]')!.textContent).toContain('Big hit is fixed at 5:10.000');
  expect(button('Apply').hasAttribute('disabled')).toBe(true);
  expect(get().show).toBe(before);
});
it('steps back inside the draft and asks before discarding it', () => {
  click(labeled('End 0.1 s sooner')!);
  click(labeled('End 0.1 s sooner')!);
  expect(labeled<HTMLInputElement>('Ends')!.value).toBe('4:38.200');
  click(button('Undo'));
  expect(labeled<HTMLInputElement>('Ends')!.value).toBe('4:38.300');
  click(labeled('Close part timing')!);
  expect(useSpace.getState().partTiming).toBeTruthy();
  click(button('Discard'));
  expect(useSpace.getState().partTiming).toBeNull();
  expect(get().past).toHaveLength(0);
});
it('says how to write a time', () => {
  type('Ends', 'soon');
  expect(document.querySelector('[role="alert"]')!.textContent).toContain('Write a time such as 4:37.900');
});
it('drags a boundary, keeps the look in view and steps back from the keyboard', () => {
  const lanes = document.querySelector<HTMLElement>('.partLanes')!;
  lanes.getBoundingClientRect = () => ({ width: 1510 }) as DOMRect; // 14 s across 1400 pixels
  const handle = document.querySelector('.partHandle')!;
  const at = (type: string, x: number, more = {}) =>
    new MouseEvent(type, { bubbles: true, clientX: x, clientY: 0, ...more });
  act(() => void handle.dispatchEvent(at('pointerdown', 540)));
  act(() => void window.dispatchEvent(at('pointermove', 490, { altKey: true })));
  act(() => void window.dispatchEvent(at('pointerup', 490)));
  expect(document.querySelector('.partFacts h3')!.textContent).toBe('Leg up · Climb');
  expect(labeled<HTMLInputElement>('Ends')!.value).toBe('4:37.900');
  act(
    () =>
      void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })),
  );
  expect(labeled<HTMLInputElement>('Ends')!.value).toBe('4:38.400');
});
