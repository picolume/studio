// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseShow, serializeShow } from '../core/schema';
import { openingShow } from '../core/studio';
import { compiled, loadDocument, undo, useEditor } from '../state/store';
import { openDesigner, PropDesigner } from './PropDesigner';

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
  // jsdom has no SVG layout. Treat client coordinates as canvas coordinates.
  vi.stubGlobal(
    'DOMPoint',
    class {
      constructor(
        public x: number,
        public y: number,
      ) {}
      matrixTransform() {
        return this;
      }
    },
  );
  Object.assign(SVGElement.prototype, { getScreenCTM: () => ({ inverse: () => null }) });
  loadDocument(openingShow(), null, 'sample');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(createElement(PropDesigner)));
  act(() => openDesigner());
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function button(label: string) {
  const btn = [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  );
  if (!btn) throw Error('Missing button ' + label);
  return btn;
}
function click(label: string) {
  const btn = button(label);
  if (btn.disabled) throw Error('Disabled button ' + label);
  act(() => btn.click());
}
function field(label: string) {
  const el = [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')].find(
    (e) => e.getAttribute('aria-label') === label || e.closest('label')?.firstChild?.textContent === label,
  );
  if (!el) throw Error('Missing field ' + label);
  return el;
}
function enter(label: string, value: string) {
  const el = field(label);
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
  act(() => {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}
function draw(...points: [number, number][]) {
  for (const [clientX, clientY] of points)
    act(() => {
      document
        .querySelector('.routeCanvas')!
        .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX, clientY }));
    });
}
const arch: [number, number][] = [
  [100, 280],
  [100, 100],
  [220, 100],
  [220, 280],
];
function drawPlan() {
  click('New plan');
  draw(...arch);
  click('Finish');
}

it('saves a drawing with no strip and reopens it with nothing filled in', () => {
  const wire = compiled(get().show).wire;
  drawPlan();
  expect(document.body.textContent).toContain('Still needed: LED count, LED type, color order');
  expect(document.querySelector('.stripLayout')).toBeNull();
  expect(button('Test chase').disabled).toBe(true);
  expect(button('Create profile from plan').disabled).toBe(true);
  click('Save plan');
  expect(get().past).toHaveLength(1);
  const [plan] = get().show.plans;
  expect(plan).toMatchObject({ name: 'New plan', ledCount: null, ledType: null, colorOrder: null, parts: [] });
  expect(plan!.points).toEqual(arch.map(([x, y]) => ({ x, y })));
  expect(get().show.profiles).toHaveLength(1);
  expect(compiled(get().show).wire).toEqual(wire);

  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  act(() => openDesigner(plan!.id));
  expect(document.querySelector('.propDesigner')?.textContent).toContain('4 points · LED count unknown');
  expect(field('Planned LED count').value).toBe('');
  click('Delete plan');
  expect(get().show.plans).toEqual([]);
  act(() => void undo());
  expect(get().show.plans).toEqual([plan]);
});

it('creates a profile only after every unknown is answered and keeps the plan', () => {
  drawPlan();
  enter('Planned LED count', '48');
  enter('LED type', '0');
  expect(button('Create profile from plan').disabled).toBe(true);
  enter('Color order', '0');
  click('Create profile from plan');
  expect(get().show.plans).toHaveLength(1);
  expect(get().show.profiles).toHaveLength(1);
  click('Save profile');
  const { plans, profiles, performers } = get().show;
  expect(profiles[1]).toMatchObject({ name: 'New plan', ledCount: 48 });
  expect(profiles[1]!.id).not.toBe(plans[0]!.id);
  expect(performers.every((p) => p.profileId === 'std')).toBe(true);
});

it('clears a mistaken count, undoes it and discards without touching the show', () => {
  drawPlan();
  enter('Planned LED count', '48');
  enter('Planned LED count', '');
  expect(document.body.textContent).toContain('LED count unknown');
  click('Undo design');
  expect(field('Planned LED count').value).toBe('48');
  click('Close designer');
  click('Discard');
  expect(get().past).toHaveLength(0);
  expect(get().show.plans).toEqual([]);
});

it('still edits hardware profiles as before', () => {
  enter('Profile LED count', '100');
  click('Save profile');
  expect(get().show.profiles[0]).toMatchObject({ id: 'std', ledCount: 100 });
  expect(get().show.profiles[0]).not.toHaveProperty('kind');
  expect(JSON.parse(serializeShow(get().show)).schemaVersion).toBe(2);
});
