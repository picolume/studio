// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startCustom } from '../core/customEffect';
import type { Show, StripSegment } from '../core/model';
import { parseShow, serializeShow } from '../core/schema';
import { designerShow } from '../core/studio';
import { edit, loadDocument, undo, useEditor } from '../state/store';
import { CompareLooks } from './CompareLooks';
import { Inspector } from './Inspector';
import { SequenceLibrary } from './SequenceEditor';
import { space } from './session';

const get = useEditor.getState;
const solid = (name: string, leds: number, color: string): StripSegment => ({
  name,
  leds,
  effect: 'solid',
  params: { color },
});
const parts = (shield: number): StripSegment[] => [
  solid('Leg', 139 - shield, '#00c800'),
  { name: 'Shield', leds: shield, effect: 'custom', params: {}, custom: startCustom('Soft ribbon') },
  solid('Eye', 25, '#7800dc'),
];
/** Two drives with a 62-light shield and one whose shield has 31. */
function season(): Show {
  const show = structuredClone(designerShow());
  show.tempo = [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }];
  show.lengthBeats = 100;
  show.sequences = [];
  const clip = (id: string, start: number, shield: number) => ({
    id,
    trackId: show.tracks[0]!.id,
    start,
    length: 10,
    effect: 'segments',
    params: {},
    segments: parts(shield),
  });
  show.clips = [clip('one', 0, 62), clip('two', 10, 62), clip('short', 20, 31)];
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
  HTMLElement.prototype.scrollIntoView = () => {};
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  loadDocument(season(), null, 'sample');
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  space({ compare: null, effect: null, tab: 'Inspector' });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  );
function click(label: string) {
  const btn = button(label);
  if (!btn || btn.disabled) throw Error('Expected enabled button ' + label);
  act(() => btn.click());
}
const field = (label: string) =>
  document.querySelector<HTMLInputElement>(`:is(input, select)[aria-label="${label}"]`)!;
function type(label: string, value: string) {
  const el = field(label);
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  if (el.tagName !== 'SELECT') act(() => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
}
/** Chooses an option by the words somebody would read. */
function choose(label: string, words: string) {
  const option = [...field(label).querySelectorAll('option')].find((o) => o.textContent!.includes(words));
  if (!option) throw Error('No option with ' + words);
  type(label, option.value);
}
const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
const inspect = (id: string) => {
  act(() => useEditor.setState({ selection: { clipIds: [id], trackId: null } }));
  act(() => root.render([createElement(Inspector, { key: 1 }), createElement(CompareLooks, { key: 2 })]));
  type('Strip part', '1');
};
const details = async (name: string) => {
  act(() => space({ tab: 'Effects' }));
  await act(async () => root.render(createElement(Inspector)));
  click('Details of ' + name);
};
const shield = (id: string) => get().show.clips.find((c) => c.id === id)!.segments![1]!;
const trail = (id: string) => shield(id).custom!.motion!.trail;

it('saves a look, edits one copy, then updates only the uses somebody picks', async () => {
  inspect('one');
  click('Save effect');
  expect(text('.saveForm')).toContain('Set up on 62 lights.');
  expect(text('.saveForm')).toContain('are not saved with it');
  click('Save to this show');
  // Saving and linking this copy are one step.
  expect(get().past).toHaveLength(1);
  expect(shield('one').saved).toMatchObject({ version: 1, fit: { leds: 62 } });
  expect(text('.savedControls [role="status"]')).toBe('Soft ribbon · version 1 · as saved');

  inspect('two');
  choose('Use a saved effect', 'Soft ribbon');
  click('Use Soft ribbon');
  const saved = get().show.library;
  type('Trail behind the head', '4');
  expect([trail('one'), trail('two')]).toEqual([9, 4]);
  expect(get().show.library).toBe(saved);
  expect(text('.savedControls [role="status"]')).toContain('changed here');
  expect(text('.savedControls li')).toBe('Trail: 9 lights behind the head → 4 lights behind the head');
  click('Back to saved');
  expect(trail('two')).toBe(9);
  act(() => void undo());

  click('Save effect');
  expect(text('.saveForm')).toContain('Adds version 2 of Soft ribbon.');
  click('Save version 2');
  expect([trail('one'), trail('two')]).toEqual([9, 4]);
  expect(get().show.library![0]!.versions).toHaveLength(2);
  expect(get().show.library![0]!.versions[0]).toEqual(saved![0]!.versions[0]);

  await details('Soft ribbon');
  expect(text('.savedDialog')).toContain('Changed from version 1: Trail: 9 lights');
  expect(text('.savedUses h4')).toBe('Used in 2 places');
  click('Update 1 use to version 2');
  expect([trail('one'), trail('two')]).toEqual([4, 4]);
  act(() => void undo());
  expect([trail('one'), trail('two')]).toEqual([9, 4]);

  // An edited copy is listed, and left alone unless somebody asks.
  act(() => edit('Edit', (d) => void (d.clips[0]!.segments![1]!.custom!.motion!.trail = 6)));
  expect(text('.savedUses')).toContain('changed here: Trail: 9 lights');
  expect(button('Update 0 uses to version 2')!.disabled).toBe(true);

  click('Remove Soft ribbon');
  expect(text('.savedDialog .seqFooter')).toContain('All 2 placed copies will stay');
  click('Remove');
  expect(get().show.library).toEqual([]);
  expect([trail('one'), trail('two')]).toEqual([6, 4]);
  expect(parseShow(serializeShow(get().show)).clips).toHaveLength(3);
});

it('compares a 4.34-second lap with a 2.17-second lap on 31 lights', () => {
  inspect('one');
  click('Save effect');
  click('Save to this show');
  inspect('short');
  const before = get().show;
  // The Inspector stays open behind the window with the same controls.
  const lap = () => document.querySelector<HTMLInputElement>('.lookSide [aria-label="One lap takes"]')!.value;
  click('Compare looks for Shield');
  const options = [...field('Add a look').querySelectorAll('optgroup[label="Saved effects"] option')];
  expect(options.map((o) => o.textContent)).toEqual([
    'Soft ribbon · 4.34-second lap (same lap time)',
    'Soft ribbon · 2.17-second lap (same pace)',
  ]);
  choose('Add a look', '4.34-second lap');
  expect(lap()).toBe('4.34');
  expect(text('.lookSide')).toContain('140 ms per light on 31 lights.');
  choose('Add a look', '2.17-second lap');
  expect(lap()).toBe('2.17');
  expect(text('.lookSide')).toContain('70 ms per light on 31 lights.');
  expect(get().show).toBe(before);
  click('Use B');
  expect(shield('short')).toMatchObject({
    saved: { version: 1, fit: { leds: 31, lap: 'step' } },
    custom: { motion: { clock: { value: 2.17 }, trail: 9 } },
  });
  expect(shield('one')).toBe(before.clips[0]!.segments![1]);
  expect(get().show.library).toBe(before.library);
});

it('places a layered look on another prop only after every part has a choice', async () => {
  inspect('one');
  click('Add layer');
  click('Save all parts as one effect');
  type('Saved name', 'Return');
  click('Save to this show');
  const saved = structuredClone(get().show.library![0]!);
  act(() =>
    edit('New prop', (d) => {
      d.clips = [];
      const p = d.profiles[0]!;
      p.ledCount = 48;
      delete p.dark;
      p.design = {
        points: p.design!.points,
        parts: [
          { name: 'Frame', leds: 17 },
          { name: 'Shield', leds: 31 },
        ],
      };
    }),
  );
  await details('Return');
  // The matching name is filled in. The other is not guessed.
  expect([field('Plays on Frame').value, field('Plays on Shield').value]).toEqual(['', '1']);
  expect(text('.placeSaved')).toContain('Choose what plays on every part first.');
  expect(button('Place at 0:00.00')!.disabled).toBe(true);
  choose('Plays on Frame', 'Leg');
  type('Fit speed', 'step');
  expect(text('.roleMap')).toContain('Not used here: Eye.');
  expect(field('Layer 1 · was 1–77').value).toBe('1–17');
  click('Place at 0:00.00');
  const [placed] = get().show.clips;
  expect(placed!.segments!.map((p) => [p.name, p.leds])).toEqual([
    ['Frame', 17],
    ['Shield', 31],
  ]);
  expect(placed!.segments![1]!.custom!.motion!.clock.value).toBe(2.17);
  expect(placed!.layers![0]!.lights).toEqual([{ from: 1, to: 17 }]);
  expect(get().show.library![0]).toEqual(saved);
});

it('fits a saved sequence to another prop as a copy', () => {
  act(() =>
    edit('Add', (d) => {
      d.clips = [];
      d.sequences = [
        {
          id: 'bring',
          name: 'Bring it back',
          steps: [
            { effect: 'segments', params: {}, length: 4, segments: parts(62) },
            { effect: 'segments', params: {}, length: 2, segments: parts(62) },
          ],
        },
      ];
      const p = d.profiles[0]!;
      p.ledCount = 31;
      delete p.dark;
      delete p.design;
    }),
  );
  const original = get().show.sequences![0];
  act(() => root.render(createElement(SequenceLibrary)));
  act(() => document.querySelector<HTMLButtonElement>('.seqOpen')!.click());
  click('Fit to ' + get().show.profiles[0]!.name + '…');
  expect(button('Fit all steps')!.disabled).toBe(true);
  choose('Plays on Whole strip', 'Shield');
  click('Fit all steps');
  expect(field('Sequence name').value).toBe('Bring it back · 31 lights');
  click('Save sequence');
  const [first, copy] = get().show.sequences!;
  expect(first).toBe(original);
  expect(copy!.steps.map((s) => [s.effect, s.length])).toEqual([
    ['custom', 4],
    ['custom', 2],
  ]);
});

it('saves colors by themselves and uses them without moving anything else', () => {
  inspect('one');
  click('Save colors');
  type('Saved name', '2026 Shield');
  click('Save to this show');
  inspect('two');
  act(() =>
    edit(
      'Recolor',
      (d) => void d.clips[1]!.segments![1]!.custom!.color.stops.forEach((s) => (s.color = '#ff0000')),
    ),
  );
  const { motion } = shield('two').custom!;
  choose('Use a palette', '2026 Shield');
  expect(shield('two').custom!.color.stops).toEqual(shield('one').custom!.color.stops);
  expect(shield('two').custom!.motion).toEqual(motion);
});
