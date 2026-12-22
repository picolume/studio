// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { compileShow } from '../core/compile';
import { productionShow } from '../core/production.fixture';
import { projectArchive, rehearsal, rehearsalArchive } from '../core/rehearsal';
import { loadDocument, undo, useEditor } from '../state/store';
import { Dialogs } from './Dialogs';
import { dialog } from './session';

const get = useEditor.getState;
let root: Root;
const text = () => document.body.textContent!;
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent!.trim() === name)!;
const click = (el: Element) => act(() => (el as HTMLElement).click());
const press = (name: string) =>
  act(() => void button(name).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
const show = productionShow({ playable: true });
async function open(kind: 'remote' | 'handoff', doc = show) {
  act(() => loadDocument(structuredClone(doc), null, 'next'));
  await act(async () => dialog(kind));
}
/** Paints between looks, which a wait inside act() would hold back. */
async function until(check: () => void) {
  for (let i = 0; ; i++)
    try {
      return check();
    } catch (e) {
      if (i > 60) throw e;
      await act(() => new Promise((r) => setTimeout(r, 25)));
    }
}
async function pick(name: string, bytes: Uint8Array) {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Earlier version"]')!;
  const file = new File([bytes as BlobPart], name);
  file.arrayBuffer ??= async () => new Uint8Array(bytes).buffer;
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  Object.defineProperty(input, 'value', { configurable: true, writable: true, value: '' });
  act(() => void input.dispatchEvent(new Event('change', { bubbles: true })));
  await until(() => expect(document.querySelector('[role=status], .error')).toBeTruthy());
}
async function packed(doc = show) {
  const bundle = await rehearsal(doc, compileShow(doc));
  return { bundle, zip: await rehearsalArchive(bundle, projectArchive(bundle.manifest, {})) };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  act(() => root.render(createElement(Dialogs)));
});
afterEach(() => {
  act(() => {
    dialog(null);
    root.unmount();
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('explains a missed, repeated and stopped cue without touching the show', async () => {
  await open('remote');
  const before = get().show;
  click(button('Miss B when the lights are behind'));
  expect(text()).toContain('The lights reach B by themselves.');
  expect(text()).toContain('2 s behind');
  click(button('Press Stop during the show'));
  expect(text()).toContain('STOPPED · 00.0 s');
  expect(text()).toContain('Play/Pause then starts the show from the beginning');
  expect(get().show).toBe(before);
});
it('lets somebody practice, with one prop that misses Stop', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  await open('remote');
  click(button('Try the buttons'));
  // Ten seconds before B, two seconds behind.
  click(button('Begin'));
  const display = () => document.querySelector('.remoteBox pre')!.textContent;
  expect(display()).toBe('PLAYING\n186.0 s');
  act(() => void vi.advanceTimersByTime(10000));
  expect(display()).toBe('PLAYING\n196.0 s');
  press('B');
  expect(display()).toBe('CUE B PLAY\n198.0 s');
  expect(text()).toContain('The lights jumped 2 s forward. They are together with the band.');
  click(document.querySelector('.practiceProps input')!);
  act(() => void vi.advanceTimersByTime(1000));
  press('Stop');
  act(() => void vi.advanceTimersByTime(1000));
  const [near, far] = [...document.querySelectorAll('.practiceProps figcaption')].map((c) => c.textContent);
  expect(near).toMatch(/Dark$/);
  expect(far).not.toMatch(/Dark$/);
  click(document.querySelector('.practiceProps input')!);
  act(() => void vi.advanceTimersByTime(200));
  expect(document.querySelectorAll('.practiceProps figcaption')[1]!.textContent).toMatch(/Dark$/);
  click(button('End practice'));
  expect(button('Begin')).toBeTruthy();
});
it('keeps a field note with the lighting it was seen with', async () => {
  await open('handoff');
  const { bundle } = await packed();
  await until(() => expect(text()).toContain(bundle.hash));
  expect(text()).toContain('Nobody has written down seeing this lighting');
  click(button('Write a note'));
  const field = (name: string) => document.querySelector<HTMLInputElement>(`.addNote [name="${name}"]`)!;
  expect(field('lighting').value).toBe(bundle.hash);
  field('note').value = 'All nine props hit together';
  field('where').value = '19 Large hit';
  field('lighting').value = 'newest';
  const submit = () =>
    act(
      () =>
        void document
          .querySelector('.addNote')!
          .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    );
  submit();
  expect(get().show.observations).toBeUndefined();
  field('lighting').value = bundle.hash;
  submit();
  expect(get().show.observations).toMatchObject([
    { note: 'All nine props hit together', where: '19 Large hit', lighting: bundle.hash, result: 'good' },
  ]);
  await until(() => expect(text()).toContain('1 field note with this lighting: 1 worked'));
  // Changing the lights turns it into a note about something else.
  await act(async () => {
    const { edit } = await import('../state/store');
    edit('Dim', (d) => {
      d.clips.find((c) => c.start === 310)!.segments![0]!.params.color = '#112233';
    });
  });
  await until(() => expect(text()).toContain('Seen with other lighting (' + bundle.hash));
});
it('compares with an earlier pack and goes back to it as one step', async () => {
  const { zip } = await packed();
  const changed = structuredClone(show);
  changed.clips.find((c) => c.start === 310)!.segments![0]!.params.color = '#112233';
  changed.observations = [
    { id: 'n', on: '2026-10-02', lighting: 'a'.repeat(16), result: 'problem', note: 'Prop 7 stayed dark' },
  ];
  await open('handoff', changed);
  await pick('October - Rehearsal.zip', zip);
  expect(text()).toContain('Differs between 5:10.000 and 5:15.000');
  click(button('Go back to this version'));
  expect(get().show.clips).toEqual(show.clips);
  expect(get().show.observations).toHaveLength(1);
  act(() => void undo());
  expect(get().show.clips).toEqual(changed.clips);
});
it('refuses a pack whose project and lighting disagree', async () => {
  const { bundle, zip } = await packed();
  const other = structuredClone(show);
  other.clips.find((c) => c.start === 310)!.segments![0]!.params.color = '#112233';
  const wrong = await packed(other);
  const mixed = zipSync({
    'Project.lum': projectArchive(bundle.manifest, {}),
    'show.bin': (await import('../core/binary')).showBinary(wrong.bundle.wire),
    'Run sheet.html': new TextEncoder().encode('x'),
  });
  expect(zip.length).toBeGreaterThan(0);
  await open('handoff');
  await pick('mixed.zip', mixed);
  expect(document.querySelector('.error')!.textContent).toContain('differ in lighting events');
  expect(button('Go back to this version')).toBeUndefined();
});
