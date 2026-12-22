// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { productionShow } from '../core/production.fixture';
import { openingShow } from '../core/studio';
import { loadDocument, undo, useEditor } from '../state/store';
import { Dialogs } from './Dialogs';
import { dialog, space, useSpace } from './session';

const get = useEditor.getState;
let root: Root;
const text = () => document.body.textContent!;
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent!.includes(name))!;
const click = (el: Element) => act(() => (el as HTMLElement).click());
async function open(show = productionShow({ playable: true })) {
  act(() => loadDocument(show, null, 'next'));
  act(() => space({ reviewAt: undefined }));
  await act(async () => dialog('review'));
}
function type(label: string, value: string) {
  const box = document.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!;
  act(() => {
    box.focus();
    box.value = value;
    box.blur();
  });
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  act(() => root.render(createElement(Dialogs)));
});
afterEach(() => {
  act(() => {
    dialog(null);
    root.unmount();
  });
  vi.unstubAllGlobals();
});

it('lists every passage of the full show and how it ends', async () => {
  await open();
  expect(document.querySelectorAll('.passageList li')).toHaveLength(35);
  expect(text()).toContain('34 phrases. 33 differ from the design, 0 agreed.');
  expect(text()).toContain('The last light goes out at 18:10.773, 0:00.227 before the show ends');
  expect(text()).toContain('The lights carry on for 10:00.000 after it.');
  click(button('19 Large hit'));
  expect(text()).toContain('Remote C · 5:10 big hit');
  expect(document.querySelector('.agreed')).toBeNull();
});
it('records a difference, drops the agreement when it is reworded, and undoes each step', async () => {
  await open();
  click(button('19 Large hit'));
  const phrase = () => get().show.music!.phrases.find((p) => p.id === 'phrase19')!;
  type('Different from the design', '  The eye is brighter.  ');
  expect(phrase().differs).toBe('The eye is brighter.');
  click(document.querySelector('.agreed input')!);
  expect(phrase().agreed).toBe(true);
  expect(text()).toContain('34 differ from the design, 1 agreed.');
  type('Different from the design', 'The eye is dimmer.');
  expect(phrase()).toMatchObject({ differs: 'The eye is dimmer.' });
  expect(phrase().agreed).toBeUndefined();
  act(() => void undo());
  expect(phrase()).toMatchObject({ differs: 'The eye is brighter.', agreed: true });
  type('Different from the design', '');
  expect(phrase()).not.toHaveProperty('differs');
});
it('turns a stretch without a phrase into one', async () => {
  await open(openingShow());
  expect(text()).toContain('This show has no phrases yet');
  const before = get().show.marks.length;
  click(button('Make it a phrase'));
  expect(get().show.music!.phrases).toMatchObject([{ start: 0, end: 16 }]);
  expect(get().show.marks).toHaveLength(before);
  type('What to look for', 'A slow blue rise');
  expect(get().show.music!.phrases[0]!.brief).toBe('A slow blue rise');
});
it('shows who a wipe reaches and opens its clip', async () => {
  await open(openingShow());
  const wipe = get().show.clips.find((c) => c.effect === 'fieldWipe')!;
  const row = [...document.querySelectorAll('.passageList button')].find((b) =>
    b.textContent!.startsWith('0:16'),
  )!;
  click(row);
  expect(document.querySelectorAll('.reachField circle')).toHaveLength(18);
  expect(document.querySelectorAll('.reach li').length).toBeGreaterThan(1);
  click(document.querySelector('.reach .textLink')!);
  expect(useSpace.getState().dialog).toBeNull();
  expect(get().selection.clipIds).toEqual([wipe.id]);
});
