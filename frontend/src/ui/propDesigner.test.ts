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
      window.dispatchEvent(new MouseEvent('pointerup', { clientX, clientY }));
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

const canvas = () => document.querySelector<SVGSVGElement>('.routeCanvas')!;
const knots = () => document.querySelectorAll('[data-knot]').length;
/** Holds the button down along a path. */
function sketch(at: (t: number) => [number, number], steps = 80) {
  const send = (el: EventTarget, type: string, t: number) => {
    const [clientX, clientY] = at(t);
    act(() => void el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY })));
  };
  send(canvas(), 'pointerdown', 0);
  for (let i = 1; i <= steps; i++) send(window, 'pointermove', i / steps);
  send(window, 'pointerup', 1);
}
const S: [number, number][] = [
  [310, 80],
  [240, 40],
  [170, 90],
  [240, 150],
  [310, 220],
  [240, 280],
  [170, 230],
];
const profile = () => get().show.profiles[0]!;

it('draws an S in seven clicks and reopens the same seven points', () => {
  click('Draw');
  click('Curved');
  draw(...S);
  click('Finish');
  expect(knots()).toBe(7);
  click('Save profile');
  expect(profile().design!.knots).toHaveLength(7);
  expect(profile().design!.points.length).toBeGreaterThan(40);
  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  act(() => openDesigner());
  expect(knots()).toBe(7);
  // Making it all corners leaves the plain points.
  click('Make all corners');
  click('Save profile');
  expect(profile().design!.knots).toBeUndefined();
  expect(profile().design!.points).toEqual(S.map(([x, y]) => ({ x, y })));
});

it('turns a freehand line into a few points, and closes one that returns to its start', () => {
  click('Draw');
  sketch((t) => [80 + 300 * t, 160 + 60 * Math.sin(2 * Math.PI * t)]);
  expect(knots()).toBeGreaterThan(2);
  expect(knots()).toBeLessThan(12);
  click('Finish');
  click('Draw');
  sketch((t) => [240 + 90 * Math.cos(2 * Math.PI * t), 160 + 90 * Math.sin(2 * Math.PI * t)]);
  // A closed line needs no more points, so the pen is down.
  expect(button('Draw')).toBeTruthy();
  click('Save profile');
  const { points } = profile().design!;
  expect(points[0]).toEqual(points.at(-1));
});

it('closes a route by clicking its first point, and moves both ends together', () => {
  click('Draw');
  click('Straight');
  draw([100, 100], [300, 100], [200, 250], [102, 101]);
  expect(knots()).toBe(4);
  const first = document.querySelector('[data-knot="0"]')!;
  act(
    () => void first.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 })),
  );
  act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: 80, clientY: 60 })));
  act(() => void window.dispatchEvent(new MouseEvent('pointerup', { clientX: 80, clientY: 60 })));
  click('Save profile');
  const { points } = profile().design!;
  expect(points[0]).toEqual({ x: 80, y: 60 });
  expect(points.at(-1)).toEqual({ x: 80, y: 60 });
});

it('zooms at the pointer with the wheel, and fits the prop again', () => {
  const box = () => canvas().getAttribute('viewBox')!.split(' ').map(Number);
  const [, , wide] = box();
  act(
    () =>
      void canvas().dispatchEvent(
        new WheelEvent('wheel', { deltaY: -300, clientX: 120, clientY: 80, bubbles: true, cancelable: true }),
      ),
  );
  const [x, y, w, h] = box() as [number, number, number, number];
  expect(w).toBeLessThan(wide! * 0.8);
  // The spot under the pointer stays there.
  expect((120 - x) / w).toBeCloseTo(120 / 480);
  expect((80 - y) / h).toBeCloseTo(80 / 320);
  click('Fit whole prop');
  expect(box()[2]).toBe(wide);
});

it('keeps the plan still while somebody draws a smooth line, then saves and resizes it', () => {
  click('New plan');
  click('Curved');
  const before = canvas().getAttribute('viewBox');
  draw(...S.map(([x, y]): [number, number] => [x, y - 320]));
  expect(canvas().getAttribute('viewBox')).toBe(before);
  click('Finish');
  const width = Number.parseFloat(field('Overall width').value);
  enter('Overall width', width * 2 + ' in');
  click('Save plan');
  expect(planLine().corners).toHaveLength(7);
  expect(planLine().corners.every((c) => c.smooth)).toBe(true);
  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  act(() => openDesigner(get().show.plans[0]!.id));
  expect(Number.parseFloat(field('Overall width').value)).toBeCloseTo(width * 2, 1);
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
  expect(document.body.textContent).toContain('runs that connect the pieces');
});

it('keeps the test chase available for hardware profiles', () => {
  const chase = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Test chase')!;
  expect(chase().disabled).toBe(false);
  drawPlan();
  expect(chase().disabled).toBe(true);
  enter('Planned LED count', '48');
  expect(chase().disabled).toBe(false);
});

/** Draws the practice arch with typed lengths and predicts its lights. */
function placeArch() {
  click('New plan');
  for (const [length, way] of [
    ['36', 'up'],
    ['24', 'right'],
    ['36', 'down'],
  ] as const) {
    enter('Next section', length);
    click('Add section ' + way);
  }
  click('Finish');
  click('Lights');
  click('Place lights');
  enter('Spacing', '2');
  enter('First light at', '1');
  enter('Keep clear at end', '1');
}
const review = () =>
  [...document.querySelectorAll('[aria-label="Light map review"] li')].map((li) => li.textContent);
const rows = () =>
  [...document.querySelectorAll('.planRuns tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => td.textContent).join(' | '),
  );
const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? '';

it('predicts 48 lights, then 49 on a wider arch, and holds a counted strip at 48', () => {
  placeArch();
  expect(document.body.textContent).toContain('48 lights predicted');
  expect(rows()).toEqual([
    'Section 1 | 36 in | 1 in to 35 in | 1–18 | 18',
    'Section 2 | 24 in | 37 in to 59 in | 19–30 | 12',
    'Section 3 | 36 in | 61 in to 95 in | 31–48 | 18',
  ]);
  click('Shape');
  click('Section 2 · 24 in');
  enter('Length', '26');
  click('Lights');
  expect(document.body.textContent).toContain('49 lights predicted');
  expect(alertText()).toContain('Light 31 moved from Section 3 to Section 2.');
  click('Undo design');
  expect(alertText()).toBe('');

  enter('Counted lights', '48');
  click('Use 48 as the LED count');
  expect(field('Planned LED count').value).toBe('48');
  click('Shape');
  click('Section 2 · 24 in');
  enter('Length', '26');
  click('Lights');
  expect(review()).toEqual(['49 lights would fit in Run 1. It has 48, which leaves 3 in at the end.']);
  expect(alertText()).toContain('Light 31 moved from Section 3 to Section 2.');
  expect(document.querySelectorAll('[data-light]')).toHaveLength(48);
  // Changing a strip fact must not hide a move nobody has reviewed.
  enter('Run name', 'Arch');
  expect(alertText()).toContain('Light 31');
  click('Keep');
  expect(alertText()).toBe('');
  click('Undo design');
  expect(alertText()).toContain('Light 31');
});

it('records a measured light only when asked and keeps it through save and reopen', () => {
  placeArch();
  enter('Counted lights', '48');
  enter('Find light', '31');
  expect(document.body.textContent).toContain('Light 31 · Run 1 · 61 in along the run · estimated');
  enter('On section', field('On section').querySelectorAll('option')[0]!.value);
  expect(document.body.textContent).toContain('· estimated');
  expect(button('Record position').disabled).toBe(true);
  enter('Find light', '');
  enter('Find light', '31');
  click('Record position');
  expect(document.body.textContent).toContain('61 in along the run · measured');
  click('Shape');
  click('Section 2 · 24 in');
  enter('Length', '26');
  click('Lights');
  expect(review()[0]).toContain('Lights 1 and 31 are 62 in apart. At 2 in spacing they would be 60 in apart.');
  expect(document.body.textContent).toContain('answers to the light map conflicts');
  expect(alertText()).toBe('');
  click('Save plan');
  const saved = get().show.plans[0]!;
  expect(saved).not.toHaveProperty('kept');
  expect(saved.installation.pins).toEqual([
    { address: 31, section: planLine().sections[2]!.id, from: 'start', at: expect.closeTo(25.4) },
  ]);
  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  expect(get().show.plans[0]).toEqual(saved);
  act(() => openDesigner(saved.id));
  click('Lights');
  enter('Find light', '31');
  click('Remove measurement');
  expect(review()).toEqual(['49 lights would fit in Run 1. It has 48, which leaves 3 in at the end.']);
});

it('creates a profile with the mapped positions and drops them when its route changes', () => {
  placeArch();
  enter('LED type', '0');
  enter('Color order', '0');
  expect(document.body.textContent).toContain('counted lights in every run');
  enter('Counted lights', '18');
  enter('Spacing', '');
  click('Take Section 2 out of this run');
  click('Take Section 3 out of this run');
  click('Add run');
  enter('Type', 'dark');
  enter('Counted lights', '12');
  enter('Add a section to this run', planLineDraftOption('Section 2'));
  expect(document.body.textContent).toContain('30 lights · 18 active · 12 kept dark');
  click('Use 30 as the LED count');
  click('Use one part per run');
  click('Split part');
  click('Motion');
  // The dark part is not offered.
  expect([...field('Named part').querySelectorAll('option')].map((o) => o.textContent)).toEqual([
    'Add…',
    'Run 1',
    'Part 3',
  ]);
  enter('Named part', '1');
  expect(document.body.textContent).toContain('9 lights selected · 9 left out');
  click('Undo design');
  click('Create profile from plan');
  click('Save profile');
  const { profiles } = get().show;
  const made = profiles.at(-1)!;
  expect(made.design!.parts).toEqual([
    { name: 'Run 1', leds: 18 },
    { name: 'Run 2', leds: 12 },
  ]);
  expect(made.design!.lights).toHaveLength(30);
  expect(JSON.parse(serializeShow({ ...get().show, plans: [] })).schemaVersion).toBe(3);
  act(() => openDesigner(made.id));
  expect(document.body.textContent).toContain('placed by a plan');
  enter('Profile LED count', '31');
  expect(document.body.textContent).not.toContain('placed by a plan');
  click('Undo design');
  expect(document.body.textContent).toContain('placed by a plan');
  click('Reverse path');
  click('Save profile');
  expect(get().show.profiles.at(-1)!.design).not.toHaveProperty('lights');
});
function planLineDraftOption(name: string) {
  return [...field('Add a section to this run').querySelectorAll('option')].find((o) => o.textContent === name)!
    .value;
}

const lit = () => [...document.querySelectorAll('[data-lit]')].map((e) => +e.getAttribute('data-light')!);
const now = () => document.querySelector('.motionNow')!.textContent;
function press(section: number) {
  const line = document.querySelectorAll('[data-section]')[section]!;
  act(() => line.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
}
const seek = (count: string) => enter('Motion time', count);
const check = (label: string) => act(() => (field(label) as HTMLInputElement).click());

it('sweeps up by default and follows the outline one light at a time', () => {
  placeArch();
  enter('Counted lights', '48');
  click('Motion');
  expect(field('Motion').value).toBe('sweep');
  expect(button('Up').getAttribute('aria-pressed')).toBe('true');
  seek('2');
  expect(now()).toBe('18 in from the start · Lights 9–10, 39–40');
  seek('4');
  expect(lit()).toEqual(Array.from({ length: 14 }, (_, i) => 18 + i));
  enter('Motion', 'path');
  enter('Lights in the tail', '1');
  // The same moment, with only the motion changed.
  expect(now()).toBe('Light 48');
  enter('Motion length', '47');
  seek('20');
  expect(now()).toBe('Light 21');
  expect(document.body.textContent).toContain('Preview only');
});

it('saves overlapping selections, counts shared lights once and removes one without touching the other', () => {
  placeArch();
  enter('Counted lights', '48');
  click('Motion');
  press(0);
  press(2);
  expect(document.body.textContent).toContain('36 lights selected · 12 left out');
  click('Start each at the bottom');
  enter('Selection name', 'Uprights');
  click('Save selection');
  click('All active lights');
  enter('From light', '15');
  enter('To light', '18');
  click('Add lights');
  enter('From light', '34');
  enter('To light', '31');
  click('Add lights');
  enter('Selection name', 'Tips');
  click('Save selection');
  click('Uprights · 36');
  expect(document.body.textContent).toContain('36 lights selected · 12 left out');
  click('Uprights · 36');
  expect(document.body.textContent).toContain('First 15 / 34 · middle 17 / 32 · last 18 / 31.');
  check('Checked on the real prop');
  click('Save plan');
  const plan = get().show.plans[0]!;
  expect(plan.selections.map((s) => [s.name, s.path, s.checked])).toEqual([
    [
      'Uprights',
      [
        { from: 1, to: 18 },
        { from: 48, to: 31 },
      ],
      false,
    ],
    [
      'Tips',
      [
        { from: 15, to: 18 },
        { from: 34, to: 31 },
      ],
      true,
    ],
  ]);
  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  act(() => openDesigner(plan.id));
  // Widening the top moves light 31, so the check no longer holds.
  click('Section 2 · 24 in');
  enter('Length', '26');
  expect(alertText()).toContain('Light 31 moved from Section 3 to Section 2. Used in Uprights, Tips.');
  click('Motion');
  click('Tips · 8');
  expect((field('Checked on the real prop') as HTMLInputElement).checked).toBe(false);
  click('Delete selection');
  expect(document.querySelector('[aria-label="Selections"]')!.textContent).toBe('All active lightsUprights · 36');
  click('Undo design');
  click('Undo design');
  click('Tips · 8');
  expect((field('Checked on the real prop') as HTMLInputElement).checked).toBe(true);
});

it('shows a sweep on a sketch before the strip is known', () => {
  click('New plan');
  enter('Next section', '36');
  click('Add section up');
  click('Finish');
  click('Motion');
  seek('2');
  expect(now()).toContain('Practice dots');
  expect(lit().length).toBeGreaterThan(0);
  expect(document.querySelector('[aria-label="Selections"]')).toBeNull();
});
