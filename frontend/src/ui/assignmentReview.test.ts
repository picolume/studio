// @vitest-environment jsdom
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { arch, inches, strip } from '../core/examples.fixture';
import type { HardwareProfile } from '../core/model';
import { planProfile } from '../core/plans';
import { addProfile, setProfile } from '../core/roster';
import { parseShow, serializeShow } from '../core/schema';
import { designerShow } from '../core/studio';
import { compiled, edit, loadDocument, undo, useEditor } from '../state/store';
import { AssignmentReview } from './AssignmentReview';
import { openDesigner, PropDesigner } from './PropDesigner';
import { ReceiverTools } from './ReceiverTools';
import { openRoster, RosterEditor } from './RosterEditor';
import { SequencePreview } from './SequencePreview';

const get = useEditor.getState;
let root: Root;
/** Every dot the sequence preview draws, in light order. */
let dots: [number, number][];
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  dots = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect: () => (dots = []),
    fillRect() {},
    beginPath() {},
    arc: (x: number, y: number) => dots.push([x / 2, y / 2]),
    fill() {},
    stroke() {},
  } as unknown as CanvasRenderingContext2D);
  loadDocument(designerShow(), null, 'sample');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      createElement(
        Fragment,
        null,
        createElement(RosterEditor),
        createElement(PropDesigner),
        createElement(AssignmentReview),
      ),
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const review = () => document.querySelector('.assignmentReview');
const section = (label: string) => review()?.querySelector(`[aria-label="${label}"]`)?.textContent ?? '';
function click(label: string, within: ParentNode = document) {
  const btn = [...within.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  );
  if (!btn || btn.disabled) throw Error('Expected enabled button ' + label);
  act(() => btn.click());
}
function field(label: string, index = 0) {
  const all = [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')].filter(
    (e) => e.getAttribute('aria-label') === label || e.closest('label')?.textContent?.trim().startsWith(label),
  );
  if (!all[index]) throw Error('Missing field ' + label);
  return all[index];
}
function enter(label: string, value: string, index = 0) {
  const el = field(label, index);
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
  act(() => {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}
const archBuild = (): HardwareProfile =>
  planProfile(
    {
      id: 'plan',
      name: 'Short arch',
      drawing: inches(arch()),
      installation: strip({ leds: 48 }),
      selections: [],
      ledCount: 48,
      ledType: 0,
      colorOrder: 0,
      brightnessCap: 255,
      parts: [
        { name: 'Left', leds: 18 },
        { name: 'Top', leds: 12 },
        { name: 'Right', leds: 18 },
      ],
    },
    'arch',
  );
const addBuild = (build: HardwareProfile) =>
  act(() => edit('Add build', (d) => void addProfile(d, build.id, build)));

it('reviews a shorter copy for one trio, and cancel leaves every build and assignment as it was', () => {
  act(() => openDesigner('std'));
  click('Duplicate');
  enter('Profile LED count', '48');
  enter('Assign on save', 'trio1');
  const before = get().show;
  click('Save profile');
  expect(review()?.textContent).toContain('3 performers: P01, P02, P03');
  expect(review()?.textContent).toContain('15 other performers keep the same hardware.');
  expect(section('Unresolved clips')).toContain('6 clips · Left wing / Center / Right wing · made for 164 LEDs');
  expect(section('Unresolved clips')).toContain('3 of 18 props on this track: P01, P02, P03');
  expect(section('Saved sequences')).toContain('Prism flight');
  click('Cancel', review()!);
  expect(review()).toBeNull();
  expect(get().show).toBe(before);
  expect(get().past).toHaveLength(0);
  // The design is still open, with nothing lost.
  expect(field('Profile LED count').value).toBe('48');

  click('Save profile');
  click('Save without assigning', review()!);
  expect(get().show.profiles.map((p) => p.ledCount)).toEqual([164, 48]);
  expect(get().show.performers.every((p) => p.profileId === 'std')).toBe(true);
  expect(compiled(get().show).wire).toEqual(compiled(before).wire);
  expect(document.querySelector('.propDesigner')).toBeNull();
});

it('applies an accepted change as one step that undo fully reverses', () => {
  act(() => openDesigner('std'));
  click('Duplicate');
  enter('Profile LED count', '48');
  enter('Assign on save', 'trio1');
  const before = get().show;
  click('Save profile');
  click('Change hardware', review()!);
  const { performers, profiles, clips } = get().show;
  expect(get().past).toHaveLength(1);
  expect(performers.filter((p) => p.profileId === profiles[1]!.id).map((p) => p.label)).toEqual([
    'P01',
    'P02',
    'P03',
  ]);
  expect(clips).toBe(before.clips);
  expect(profiles[0]).toBe(before.profiles[0]);
  act(() => void undo());
  expect(get().show).toEqual(before);
});

it('catches a reversed shared build before it reaches all 18 props', () => {
  act(() => openDesigner('std'));
  click('Reverse path');
  const before = get().show;
  click('Save profile');
  expect(review()?.textContent).toContain('Standard strip · 164 LEDs · edited for everyone who uses it');
  expect(review()?.textContent).toContain('LED 1 is at the opposite end.');
  expect(section('Clips that change direction')).toContain('18 of 18 props on this track');
  expect(section('Unresolved clips')).toBe('');
  // An existing build has no safe way to save without changing its props.
  expect(review()?.textContent).not.toContain('Save without assigning');
  act(() => void review()!.dispatchEvent(new Event('cancel', { cancelable: true })));
  expect(get().show).toBe(before);
  click('Close designer');
  click('Discard');
  expect(document.querySelector('.propDesigner')).toBeNull();
  expect(get().show).toBe(before);
});

it('reviews the same change from the roster and puts a canceled LED count back', () => {
  addBuild(archBuild());
  const before = get().show;
  act(() => openRoster());
  enter('Hardware', 'arch');
  expect(section('Unresolved clips')).toContain('1 of 18 props on this track: P01');
  click('Cancel', review()!);
  expect(get().show).toBe(before);
  expect(field('Hardware').value).toBe('std');

  act(() => edit('Plain build', (d) => void (d.profiles[0]!.design = undefined)));
  const plain = get().show;
  act(() => openRoster('hardware'));
  enter('LED count', '100');
  expect(section('Unresolved clips')).toContain('18 of 18 props');
  click('Cancel', review()!);
  expect(get().show).toBe(plain);
  expect(field('LED count').value).toBe('164');
  // Settings that leave no clip behind still apply at once.
  enter('Max brightness', '50');
  expect(review()).toBeNull();
  expect(get().show.profiles[0]!.brightnessCap).toBe(128);
  enter('LED count', '0');
  expect(review()).toBeNull();
  expect(field('LED count').value).toBe('164');
});

it('drops a pending review when another show opens', () => {
  addBuild(archBuild());
  act(() => openRoster());
  enter('Hardware', 'arch');
  expect(review()).not.toBeNull();
  act(() => loadDocument(designerShow(), null, 'next'));
  expect(review()).toBeNull();
});

it.each([false, true])('puts each light in the same place in all three views (reversed: %s)', (reversed) => {
  const build = archBuild();
  if (reversed) build.design!.lights!.reverse();
  addBuild(build);
  act(() => edit('Assign', (d) => setProfile(d, [d.performers[0]!.id], 'arch')));
  act(() => loadDocument(parseShow(serializeShow(get().show)), null, 'next'));
  const profile = get().show.profiles.find((p) => p.id === 'arch')!;
  const expected = profile.design!.lights!.map((p) => [p!.x, p!.y]);
  const at = (selector: string) =>
    [...document.querySelectorAll(selector)].map((c) => [+c.getAttribute('cx')!, +c.getAttribute('cy')!]);

  act(() => openDesigner('arch'));
  expect(at('.routeCanvas g circle')).toEqual(expected);
  click('Close designer');

  const step = (leds: number) => ({
    steps: [
      { effect: 'solid', length: 2, params: {}, segments: [{ name: 'A', leds, effect: 'solid', params: {} }] },
    ],
    tempo: get().show.tempo,
    start: 0,
    leds,
    selected: 0,
    part: 0,
    profile,
  });
  act(() => root.render(createElement(SequencePreview, step(48))));
  expect(dots).toEqual(expected);
  // A sequence for the old count must not invent positions on this build.
  act(() => root.render(createElement(SequencePreview, step(164))));
  expect(document.querySelector('.propPreview')).toBeNull();
  expect(document.body.textContent).toContain('Made for 164 LEDs. Short arch has 48');

  const receiver = {
    drive: 'E:',
    mode: 'upload' as const,
    propId: get().show.performers[0]!.propId,
    board: 'board',
    testPort: 'COM3',
    idSource: 'device',
    firmware: '0.3.0',
    format: 5,
    showHash: '',
    showSize: 0,
  };
  const scan = { receivers: [receiver], ledger: [], serialPorts: [] };
  act(() =>
    root.render(
      createElement(ReceiverTools, { mode: 'Light test', scan: scan as never, busy: false, setBusy() {} }),
    ),
  );
  expect(at('[aria-label="Test range"] circle')).toEqual(expected);
});
