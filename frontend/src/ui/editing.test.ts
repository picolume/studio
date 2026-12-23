// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { boxClips } from '../core/boxClips';
import { openingShow } from '../core/studio';
import { goToStep, moveTrack, removeMark, removeTrack, toggleTrack } from '../state/commands';
import { edit, loadDocument, redo, travel, undo, useEditor } from '../state/store';
import { useAudio } from '../state/audio';
import { allActions, findActions, projectMenu } from './actions';
import { CommandList } from './CommandList';
import { ContextMenu, closeContextMenu, contextMenu } from './ContextMenu';
import { HistoryMenu, historyRows } from './History';
import { resetPreferences, startPreferences, usePreferences } from './kept';
import { copy, cut, get, mode, pasteAt, select, selectAll, space, useSpace } from './session';

let root: Root;
const rename = (name: string) => edit('Rename ' + name, (d) => void (d.name = name));
const names = () => allActions().map((a) => a.name);
const press = (el: Element, key: string) =>
  act(async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  loadDocument(openingShow(), null, 'next');
  mode('Sequence');
});
afterEach(() => {
  act(() => root.unmount());
  closeContextMenu();
  resetPreferences();
  space({ dialog: null, selected: [] });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('goes to any place in the history and back', () => {
  const opened = get().show;
  for (const n of ['A', 'B', 'C', 'D']) rename(n);
  const { show } = get();
  expect(travel(1)).toBe('Rename B');
  expect([get().show.name, get().past.length, get().future.length]).toEqual(['A', 1, 3]);
  expect(redo()).toBe('Rename B');
  expect(travel(4)).toBe('Rename D');
  expect(get().show).toEqual(show);
  expect(travel(4)).toBeNull();
  travel(-5);
  expect(get().show).toEqual(opened);
  expect(get().dirty).toBe(false);
  expect(undo()).toBeNull();
  goToStep(3);
  expect(get().toasts.at(-1)!.text).toBe('Redid 3 changes');
  // A new change replaces what was undone.
  rename('E');
  expect([get().past.length, get().future.length]).toEqual([4, 0]);
});

it('lists repeated changes as one step', () => {
  const label = (label: string) => ({ label });
  expect(historyRows(['Nudge', 'Nudge', 'Trim', 'Nudge'].map(label), ['Last', 'Next'].map(label))).toEqual({
    done: [
      { label: 'Nudge', count: 2, to: 2 },
      { label: 'Trim', count: 1, to: 3 },
      { label: 'Nudge', count: 1, to: 4 },
    ],
    undone: [
      { label: 'Next', count: 1, to: 5 },
      { label: 'Last', count: 1, to: 6 },
    ],
  });
});

it('opens and closes the history without breaking the window', async () => {
  // Newer browsers return a promise here, which React must never get as a cleanup.
  Element.prototype.scrollIntoView = vi.fn(async () => {}) as never;
  await act(async () => root.render(createElement(HistoryMenu)));
  const open = () => document.querySelector<HTMLButtonElement>('[title=History]')!;
  expect(open().disabled).toBe(true);
  await act(async () => ['A', 'B', 'C'].forEach(rename));
  await act(async () => open().click());
  const rows = [...document.querySelectorAll<HTMLButtonElement>('.popup button')];
  expect(rows.map((b) => b.textContent)).toEqual(['Show as opened', 'Rename A', 'Rename B', 'Rename C']);
  expect(rows[3]!.getAttribute('aria-current')).toBe('step');
  await act(async () => rows[1]!.click());
  expect(get().show.name).toBe('A');
  expect(document.querySelector('.popup')).toBeNull();
});

it('selects what is in the box or everything, but nothing on a locked track', () => {
  const { show } = get();
  const track = show.tracks[0]!;
  const order = [...show.clips].sort((a, b) => a.start - b.start);
  const [first, second] = order as [(typeof order)[0], (typeof order)[0]];
  const end = first.start + first.length;
  expect(boxClips(show, [track.id], 0, end)).toEqual([first.id]);
  expect(boxClips(show, [track.id], end - 0.1, second.start + 0.1)).toEqual([first.id, second.id]);
  expect(boxClips(show, [], 0, 1000)).toEqual([]);
  selectAll();
  expect(get().selection.clipIds).toHaveLength(show.clips.length);
  toggleTrack(track.id, 'lock');
  selectAll();
  expect(get().selection.clipIds).toEqual([]);
  mode('Formation');
  selectAll();
  expect(useSpace.getState().selected).toHaveLength(show.performers.length);
});

it('cuts a clip and pastes it where somebody points', () => {
  const clip = get().show.clips[1]!;
  select([clip.id]);
  cut();
  expect(get().show.clips.some((c) => c.id === clip.id)).toBe(false);
  pasteAt(clip.start + 0.2, clip.trackId);
  expect(get().show.clips.at(-1)).toMatchObject({ effect: clip.effect, start: clip.start, trackId: clip.trackId });
  expect(get().show.clips.at(-1)!.id).not.toBe(clip.id);
  select([clip.id]);
  copy();
});

it('changes tracks and markers from their menus', () => {
  const { show } = get();
  const track = show.tracks[0]!;
  toggleTrack(track.id, 'mute');
  expect(get().past.at(-1)!.label).toBe('Hide track');
  toggleTrack(track.id, 'solo');
  expect(get().show.tracks[0]).toMatchObject({ mute: false, solo: true });
  moveTrack(track.id, -1);
  expect(get().past).toHaveLength(2);
  const used = Object.values(show.cues).find(Boolean)!;
  removeMark(used);
  expect(get().show.marks.some((m) => m.id === used)).toBe(false);
  expect(Object.values(get().show.cues)).not.toContain(used);
  toggleTrack(track.id, 'lock');
  removeTrack(track.id);
  expect(get().show.tracks).toHaveLength(show.tracks.length);
  toggleTrack(track.id, 'lock');
  removeTrack(track.id);
  expect(get().show.clips.some((c) => c.trackId === track.id)).toBe(false);
});

it('finds commands by name first and leaves impossible ones last', () => {
  select();
  const find = (text: string) => findActions(allActions(), text).map((a) => a.name);
  expect(new Set(names()).size).toBe(names().length);
  expect(find('save')[0]).toBe('Save');
  expect(find('open sh')).toEqual(['Open show']);
  expect(find('backup')).toEqual(['Recent & recovery']);
  expect(find('go to fin')).toEqual(['Go to Finale']);
  expect(find('MARKER')[0]).toBe('Add marker');
  expect(find('zzz')).toEqual([]);
  expect(find('').length).toBe(allActions().length);
  expect(find('clips').at(-1)).toBe('Delete clips');
  // The guide sends people to these.
  expect(projectMenu.flat().map((g) => g.group)).toEqual(['File', 'Show', 'Rehearsal', 'Examples', 'Studio']);
});

it('runs a command from the keyboard, but not one that is impossible now', async () => {
  select();
  const close = vi.fn();
  await act(async () => root.render(createElement(CommandList, { close })));
  const input = document.querySelector('input')!;
  const type = (text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  await type('duplicate');
  await press(input, 'Enter');
  expect(close).not.toHaveBeenCalled();
  await type('camera');
  await press(input, 'ArrowDown');
  expect(document.querySelector('[aria-selected=true]')!.textContent).toContain('Overhead');
  await press(input, 'Enter');
  expect(close).toHaveBeenCalledTimes(1);
  expect(useSpace.getState().camera).toBe('Overhead');
});

it('keeps shortcuts away from the show while a right-click menu is open', async () => {
  const run = vi.fn();
  const shortcut = vi.fn();
  window.addEventListener('keydown', shortcut);
  const Place = () =>
    createElement(
      'div',
      {
        id: 'place',
        onContextMenu: (e) =>
          contextMenu(e, 'Clip', [
            null,
            { name: 'Off', off: true, run },
            { name: 'First', run: () => run('first') },
            null,
            { name: 'Second', run: () => run('second') },
            null,
          ]),
      },
      createElement(ContextMenu),
    );
  await act(async () => root.render(createElement(Place)));
  const open = () =>
    act(
      async () =>
        void document
          .querySelector('#place')!
          .dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }),
          ),
    );
  await open();
  const menu = () => document.querySelector('[role=menu]');
  expect(menu()!.querySelectorAll('hr')).toHaveLength(1);
  await press(menu()!, 'Delete');
  await press(menu()!, 'ArrowDown');
  expect(document.activeElement!.textContent).toBe('First');
  await press(document.activeElement!, 'ArrowUp');
  expect(document.activeElement!.textContent).toBe('Second');
  await act(async () => (document.activeElement as HTMLElement).click());
  expect(run.mock.calls).toEqual([['second']]);
  expect(menu()).toBeNull();
  await open();
  await press(menu()!, 'Escape');
  expect(menu()).toBeNull();
  await open();
  await act(async () => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  expect(menu()).toBeNull();
  expect(shortcut).not.toHaveBeenCalled();
  window.removeEventListener('keydown', shortcut);
});

it('remembers preferences and survives a damaged entry', () => {
  let stop = startPreferences();
  usePreferences.setState({ follow: false, startWith: 'last' });
  useEditor.setState((s) => ({ ui: { ...s.ui, snap: 0.25 } }));
  useAudio.setState({ volume: 0.2 });
  space({ labels: true });
  stop();
  resetPreferences();
  expect(get().ui.snap).toBe(1);
  stop = startPreferences();
  expect(usePreferences.getState()).toEqual({ follow: false, startWith: 'last' });
  expect([get().ui.snap, useAudio.getState().volume, useSpace.getState().labels]).toEqual([0.25, 0.2, true]);
  stop();
  for (const bad of ['{broken', 'null', '{"snap":3,"volume":"loud","follow":1,"startWith":7}']) {
    localStorage.setItem('PicoLume.preferences', bad);
    startPreferences()();
    expect(usePreferences.getState()).toEqual({ follow: true, startWith: 'example' });
    expect([get().ui.snap, useAudio.getState().volume]).toEqual([1, 0.55]);
  }
});
