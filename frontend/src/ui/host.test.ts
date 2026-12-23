// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Host } from '../platform/backend';
import { getBackend } from '../platform/backend';
import { openingShow } from '../core/studio';
import { parseShow } from '../core/schema';
import { edit, loadDocument, useEditor } from '../state/store';
import { keepProblem, problemReport, watchProblems } from '../state/problems';
import { useUpdates } from '../state/updates';
import { About } from './About';
import { CloseGuard } from './CloseGuard';
import { CrashScreen } from './CrashScreen';
import { dialog, useSpace } from './session';

let root: Root;
let stop: () => void;
let closing: () => void;
let written: string[];
let host: Host;
const page = () => document.body.textContent!;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
async function click(label: string) {
  const b = button(label);
  if (!b || b.disabled) throw Error('Expected enabled button ' + label);
  await act(async () => b.click());
}
const rename = () => edit('Rename show', (d) => void (d.name = 'Changed'));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  written = [];
  host = {
    onClosing: (cb) => ((closing = cb), () => {}),
    closeAsked: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    logError: vi.fn(async (m) => void written.push(m)),
    errorReport: async () => written.join('\n'),
    versions: async () => ['99.0.0'],
    installedUpdates: async () => null,
    setInstalledUpdates: vi.fn(async () => {}),
    openDownloads: vi.fn(async () => {}),
  };
  stop = watchProblems(host);
  root = createRoot(document.body.appendChild(document.createElement('div')));
  useEditor.setState({ toasts: [] });
  loadDocument(openingShow(), null, 'next');
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  dialog(null);
  stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('saves before closing, and stays open when nothing was saved', async () => {
  rename();
  const save = vi.spyOn(getBackend(), 'saveProject').mockResolvedValue(null);
  await act(async () => root.render(createElement(CloseGuard, { host })));
  await act(async () => closing());
  expect(host.closeAsked).toHaveBeenCalledTimes(1);
  expect(page()).toContain('Save the changes to “Changed” before closing?');

  await click('Save and close');
  expect(page()).toContain('The show was not saved, so Studio is still open.');
  expect(host.close).not.toHaveBeenCalled();

  save.mockResolvedValue('C:\\shows\\Changed.lum');
  await click('Save and close');
  expect(parseShow(save.mock.lastCall![1]).name).toBe('Changed');
  expect(host.close).toHaveBeenCalledTimes(1);
});

it('can close without saving, or not at all', async () => {
  rename();
  const save = vi.spyOn(getBackend(), 'saveProject');
  await act(async () => root.render(createElement(CloseGuard, { host })));
  await act(async () => closing());
  await click('Cancel');
  expect(document.querySelector('dialog')).toBeNull();
  expect(host.close).not.toHaveBeenCalled();
  // A second attempt asks again and still tells the desktop app that it is asking.
  await act(async () => closing());
  await act(async () => closing());
  expect(host.closeAsked).toHaveBeenCalledTimes(3);
  expect(document.querySelectorAll('dialog')).toHaveLength(1);
  await click('Close without saving');
  expect(host.close).toHaveBeenCalledTimes(1);
  expect(save).not.toHaveBeenCalled();
});

it('shows what to do instead of a blank window, and keeps the changes', async () => {
  rename();
  const draft = vi.spyOn(getBackend(), 'saveDraft').mockResolvedValue();
  let broken = true;
  const Fragile = () => {
    if (broken) throw new Error('No such clip');
    return createElement('p', null, 'All good');
  };
  dialog('music');
  await act(async () => root.render(createElement(CrashScreen, null, createElement(Fragile))));
  expect(page()).toContain('Studio ran into a problem');
  expect(page()).toContain('Your changes are in a recovery copy.');
  expect(draft.mock.calls[0]![0]).toBe(useEditor.getState().sessionId);
  expect(parseShow(draft.mock.calls[0]![1]).name).toBe('Changed');
  expect(written.join()).toContain('No such clip');

  broken = false;
  await click('Try again');
  expect(page()).toContain('All good');
  expect(useSpace.getState().dialog).toBeNull();
  expect(useEditor.getState().show.name).toBe('Changed');
});

it('says so when no recovery copy could be made', async () => {
  rename();
  vi.spyOn(getBackend(), 'saveDraft').mockRejectedValue(new Error('disk full'));
  const Broken = () => {
    throw new Error('broken');
  };
  await act(async () => root.render(createElement(CrashScreen, null, createElement(Broken))));
  expect(page()).toContain('Save the show before you restart.');
  expect(button('Save show as…')).toBeDefined();
});

it('logs an unexpected error once and leaves normal events out', async () => {
  const fail = (e: Error) => window.dispatchEvent(new ErrorEvent('error', { message: e.message, error: e }));
  const bad = new Error('drawing failed');
  for (let i = 0; i < 100; i++) fail(bad);
  fail(new Error('ResizeObserver loop completed with undelivered notifications.'));
  expect(written).toHaveLength(1);
  expect(written[0]).toContain('drawing failed');
  expect(useEditor.getState().toasts.filter((t) => t.text.startsWith('Something went wrong'))).toHaveLength(1);
  for (let i = 0; i < 200; i++) keepProblem('Loop', 'problem ' + i);
  expect(written.length).toBeLessThanOrEqual(50);
});

it('never fails while it keeps a problem', () => {
  const odd = new Error('odd');
  Object.defineProperty(odd, 'stack', {
    get() {
      throw new Error('no stack');
    },
  });
  expect(keepProblem('Odd', odd)).toBe(false);
});

it('keeps problems for the page when there is no log file', async () => {
  stop();
  stop = watchProblems();
  expect(await problemReport()).toBe('');
  keepProblem('Save failed', new Error('no room'));
  expect(await problemReport()).toContain('no room');
});

it('shows the version, the log and a newer version', async () => {
  vi.spyOn(getBackend(), 'saveDraft');
  Object.assign(getBackend(), { host });
  try {
    keepProblem('Save failed', new Error('no room'));
    await act(async () => root.render(createElement(About)));
    expect(page()).toMatch(/Version \d+\.\d+\.\d+/);
    expect(document.querySelector('textarea')!.value).toContain('no room');
    await click('Check now');
    expect(page()).toContain('Version 99.0.0 is available.');
    await click('Open download page');
    expect(host.openDownloads).toHaveBeenCalledTimes(1);
  } finally {
    Object.assign(getBackend(), { host: undefined });
    useUpdates.setState({ latest: '', checked: 0 });
  }
});
