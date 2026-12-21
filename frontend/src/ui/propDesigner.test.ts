// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseShow, serializeShow } from '../core/schema';
import { openingShow } from '../core/studio';
import { compiled, loadDocument, undo, useEditor } from '../state/store';
import type { PlanLine } from '../core/model';
import { openDesigner, PropDesigner } from './PropDesigner';
import { setReference, useReferences } from './planReference';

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
const labelText = (e: Element) =>
  [...(e.closest('label')?.childNodes ?? [])]
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join('')
    .trim();
function field(label: string) {
  const el = [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')].find(
    (e) => e.getAttribute('aria-label') === label || labelText(e) === label,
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
// The stub maps client pixels to millimeters. SVG y grows down.
const arch: [number, number][] = [
  [0, 0],
  [0, -36 * 25.4],
  [24 * 25.4, -36 * 25.4],
  [24 * 25.4, 0],
];
const planLine = () => get().show.plans.at(-1)!.drawing.pieces[0] as PlanLine;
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
  expect(planLine().corners).toEqual(arch.map(([x, y]) => ({ x, y: -y || 0, fixed: false })));
  expect(planLine().sections.every((s) => !s.locked)).toBe(true);
  expect(get().show.profiles).toHaveLength(1);
  expect(compiled(get().show).wire).toEqual(wire);

  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  act(() => openDesigner(plan!.id));
  expect(document.querySelector('.propDesigner')?.textContent).toContain('96 in of path · LED count unknown');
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

it('draws typed dimensions before the strip is known and edits one without losing the others', () => {
  click('New plan');
  enter('Next section', '3 ft');
  click('Add section up');
  enter('Next section', '24');
  click('Add section right');
  enter('Next section', '36');
  click('Add section down');
  click('Finish');
  expect(document.body.textContent).toContain('96 in of path · LED count unknown');
  click('Section 2 · 24 in');
  enter('Section name', 'Top');
  enter('Length', '26 in');
  click('Section 3 · 36 in');
  expect(field('Direction').value).toBe('270');
  click('Undo design');
  click('Top · 24 in');
  enter('Units', 'cm');
  expect(field('Length').value).toBe('60.96 cm');
  click('Save plan');
  const saved = get().show.plans[0]!;
  expect(saved.ledCount).toBeNull();
  expect(planLine().sections.map((s) => [s.name, s.locked])).toEqual([
    ['Section 1', true],
    ['Top', true],
    ['Section 3', true],
  ]);
  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  expect(get().show.plans[0]).toEqual(saved);
});

it('shows which locks block an edit and lets one be released', () => {
  drawPlan();
  const corner = document.querySelector('[data-corner="3"]')!;
  act(
    () => void corner.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 609.6, clientY: 0 })),
  );
  act(() => void window.dispatchEvent(new MouseEvent('pointerup')));
  act(() => (field('Fix in place') as HTMLInputElement).click());
  click('Section 2 · 24 in');
  enter('Length', '26');
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('fixed in place');
  expect(field('Length').value).toBe('24 in');
  click('Release corner 4');
  enter('Length', '26');
  expect(document.querySelector('[role="alert"]')).toBeNull();
  click('Save plan');
  expect(planLine().corners[3]!.x).toBeCloseTo(26 * 25.4);
});

it('keeps a traced drawing after its picture is removed and never saves the picture', () => {
  const revoke = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { revokeObjectURL: revoke }));
  drawPlan();
  click('Save plan');
  const { id } = get().show.plans[0]!;
  const drawn = structuredClone(planLine());
  act(() => openDesigner(id));
  act(() =>
    setReference(id, {
      url: 'blob:private-photo',
      name: 'Back lot.jpg',
      width: 400,
      height: 300,
      x: 0,
      y: 0,
      mmPerPixel: 2,
      rotation: 0,
      opacity: 0.5,
      visible: true,
    }),
  );
  expect(document.querySelector('image')?.getAttribute('href')).toBe('blob:private-photo');
  click('Set scale');
  draw([0, 0], [100, 0]);
  enter('Distance between marks', '200 mm');
  expect(useReferences.getState()[id]).toMatchObject({ mmPerPixel: 4 });
  enter('Plan name', 'Traced');
  click('Save plan');
  expect(serializeShow(get().show)).not.toMatch(/blob:|Back lot|picture/i);
  act(() => openDesigner(id));
  click('Remove picture');
  expect(revoke).toHaveBeenCalledWith('blob:private-photo');
  expect(document.querySelector('image')).toBeNull();
  expect(planLine()).toEqual(drawn);
});

it('starts a new piece when undo removes the first corner of the one being drawn', () => {
  drawPlan();
  click('Draw another piece');
  draw([1200, 0]);
  click('Undo design');
  draw([1500, 0], [1500, -254]);
  click('Save plan');
  const { pieces } = get().show.plans[0]!.drawing;
  expect(pieces.map((p) => p.kind === 'line' && p.corners.length)).toEqual([4, 2]);
});

it('ignores a stray starting point and refuses an oversized oval', () => {
  drawPlan();
  click('Draw another piece');
  draw([1200, 0]);
  click('Finish');
  expect(document.body.textContent).toContain('Still needed: LED count, LED type, color order.');
  click('Add oval');
  enter('Width', '200000 mm');
  expect(field('Width').value).toBe('12 in');
  enter('Center right', '99999 mm');
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('100 meters');
  expect(document.body.textContent).toContain('connection between pieces');
});

it('keeps the test chase available for hardware profiles', () => {
  const chase = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Test chase')!;
  expect(chase().disabled).toBe(false);
  drawPlan();
  expect(chase().disabled).toBe(true);
  enter('Planned LED count', '48');
  expect(chase().disabled).toBe(false);
});
