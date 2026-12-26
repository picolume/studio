// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openingShow } from '../core/studio';
import { clearDrafts, draftStatus, previewDraft, proposeDraft, watchDrafts } from '../state/appDrafts';
import { getBackend } from '../platform/backend';
import { useAudio } from '../state/audio';
import { edit, loadDocument, undo, useEditor } from '../state/store';
import { Dialogs } from './Dialogs';
import { dialog, useSpace } from './session';

const get = useEditor.getState;
let root: Root;
let stop: () => void;
const caller = {
  connection: 1,
  document: 'show_1',
  app: 'Test app',
  sharing: { names: false, positions: false, drafts: true, playback: true },
  effects: [],
  show: () => (dialog('appDraft'), true),
};
const suggest = (request: string, name: string, more: object = {}) => {
  let draft = '';
  act(() => {
    draft = proposeDraft(
      {
        document: 'show_1',
        revision: get().revision,
        request,
        explanation: 'Marks the <b>turn</b>.',
        actions: [{ op: 'marker', beat: 20, name }],
        ...more,
      },
      caller,
    ).draft;
  });
  return draft;
};
const state = (draft: string) => draftStatus({ draft }, caller).status;
const page = () => document.body.textContent!;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  );
function click(label: string) {
  const b = button(label);
  if (!b || b.disabled) throw Error('Expected enabled button ' + label);
  act(() => b.click());
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  useSpace.setState({ camera: 'Strips' });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform() {},
    fillRect() {},
    fillText() {},
  } as unknown as CanvasRenderingContext2D);
  root = createRoot(document.body.appendChild(document.createElement('div')));
  loadDocument(openingShow(), null, 'sample');
  stop = watchDrafts();
  act(() => root.render(createElement(Dialogs)));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  dialog(null);
  clearDrafts();
  stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('shows who suggests what, applies it once and leaves one undo', () => {
  const before = get().show;
  const draft = suggest('one', 'Turn');
  expect(page()).toContain('“Test app” suggests a change.');
  // The app's words stay words.
  expect(page()).toContain('Marks the <b>turn</b>.');
  expect(page()).toContain('Set marker Turn · beat 20');
  expect(page()).toContain('Receiver events 21 → 21 of 512');
  expect(get().show).toBe(before);
  click('Apply changes');
  expect(useSpace.getState().dialog).toBeNull();
  expect(get().show.marks.at(-1)).toMatchObject({ label: 'Turn', beat: 20 });
  expect([state(draft), get().past.length, get().playheadMs]).toEqual(['applied', 1, 10000]);
  act(() => void undo());
  expect(get().show).toEqual(before);
});

it('never swaps the draft under somebody who is about to apply it', () => {
  const first = suggest('one', 'Turn');
  const second = suggest('two', 'Spin', { replaces: first });
  expect(button('Apply changes')).toBeUndefined();
  expect(page()).toMatch(/replaced the draft you were reading/);
  expect(page()).not.toContain('Spin');
  click('Show the new draft');
  expect(page()).toContain('Set marker Spin');
  click('Apply changes');
  expect(get().show.marks.filter((m) => ['Turn', 'Spin'].includes(m.label))).toHaveLength(1);
  expect([state(first), state(second)]).toEqual(['superseded', 'applied']);
});

it('lets somebody decline or decide later, and explains a draft that no longer fits', () => {
  const first = suggest('one', 'Turn');
  click('Decide later');
  expect([state(first), useSpace.getState().dialog]).toEqual(['pending', null]);
  act(() => dialog('appDraft'));
  click('Decline');
  expect([state(first), get().past.length]).toEqual(['declined', 0]);

  const second = suggest('two', 'Turn');
  act(() => edit('Rename', (d) => void (d.name = 'Changed')));
  expect(state(second)).toBe('expired');
  expect(page()).toMatch(/no longer fits/);
  expect(button('Apply changes')).toBeUndefined();
  click('Close');
});

it('warns before a new show replaces an unsaved one, and opens it', async () => {
  const reset = vi.spyOn(getBackend(), 'resetAudio').mockResolvedValue();
  act(() => edit('Rename', (d) => void (d.name = 'Mine')));
  const draft = suggest('one', '', { actions: [{ op: 'newShow', name: 'Fall', performers: 6, beats: 32 }] });
  expect(page()).toContain('“Test app” suggests a new show.');
  expect(page()).toContain('New show “Fall” · 32 beats at 120 BPM · 0:16');
  expect(page()).toContain('This closes “Mine”. Undo cannot bring it back. It has changes that are not saved.');
  expect(button('Original')).toBeUndefined();
  // The open show’s music does not belong to the new one.
  act(() => useAudio.setState({ status: 'ready', peaks: { durationMs: 60000 } as never }));
  expect(page()).toContain('Silent preview');
  expect(page()).not.toContain('With music');
  expect(button('Apply changes')).toBeUndefined();
  expect(button('Save “Mine”')).toBeTruthy();
  act(() => useEditor.setState({ dirty: false }));
  expect(button('Save “Mine”')).toBeUndefined();
  expect(button('Open new show')).toBeTruthy();
  act(() => useEditor.setState({ dirty: true }));
  await act(async () => button('Open without saving')!.click());
  expect(reset).toHaveBeenCalledOnce();
  expect([get().show.name, get().show.performers.length, useSpace.getState().dialog]).toEqual(['Fall', 6, null]);
  expect(state(draft)).toBe('applied');
});

it('stays put while another window needs the person', () => {
  const draft = suggest('one', 'Turn');
  const other = document.body.appendChild(document.createElement('aside'));
  other.setAttribute('role', 'dialog');
  click('Apply changes');
  expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/other edit/);
  expect([state(draft), get().past.length]).toEqual(['pending', 0]);
  other.remove();
  click('Apply changes');
  expect(state(draft)).toBe('applied');
});

it('plays the passage an app asked for, and a person can stop it', () => {
  const draft = suggest('one', 'Turn');
  expect(button('Play preview')).toBeTruthy();
  const play = (args: object) => act(() => void previewDraft({ draft, ...args }, caller));
  play({ from: 16, to: 24, camera: 'Strips' });
  expect(button('Pause preview')).toBeTruthy();
  const value = (label: string) => document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)?.value;
  expect([value('Preview time'), value('Preview camera')]).toEqual(['8000', 'Strips']);
  click('Pause preview');
  expect(button('Play preview')).toBeTruthy();
  play({ from: 16, to: 24 });
  expect(button('Pause preview')).toBeTruthy();
  expect(useEditor.getState().playheadMs).toBe(0);
  act(() => dialog(null));
  // Opening it again later does not start the sound by itself.
  act(() => dialog('appDraft'));
  expect(button('Play preview')).toBeTruthy();
});
