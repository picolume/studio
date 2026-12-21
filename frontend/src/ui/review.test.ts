// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { afterglow, openingShow } from '../core/studio';
import type { Assistant } from '../platform/backend';
import { compiled, loadDocument, redo, undo, useEditor } from '../state/store';
import { AssistantDialog } from './Assistant';
import { Dialogs } from './Dialogs';
import { dialog, useSpace } from './session';

// The canvas and native window primitives need a graphics host. Keep the real
// dialog controls, planners, editor, and history in these interaction tests.
vi.mock('./ProposalPreview', () => ({ ProposalPreview: () => null }));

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
  HTMLElement.prototype.scrollIntoView = vi.fn();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  loadDocument(openingShow(), null, 'sample');
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  dialog(null);
  localStorage.clear();
  vi.unstubAllGlobals();
});

function click(label: string) {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  if (!btn || btn.disabled) throw Error('Expected enabled button ' + label);
  act(() => btn.click());
}

it('applies the finale from the briefing, defers for another dialog and closes at cue D', async () => {
  dialog('briefing');
  act(() => root.render(createElement(Dialogs)));
  const cue = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Finale'))!;
  act(() => cue.click());
  await act(async () => {
    click('Draft a finale from cue D');
    await import('./FinaleDraft');
  });
  click('Preview finale');
  click('Discard draft');
  expect(get().past).toHaveLength(0);
  click('Draft a finale from cue D');
  click('Preview finale');
  const other = document.body.appendChild(document.createElement('aside'));
  other.setAttribute('role', 'dialog');
  click('Apply changes');
  expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/other edit/);
  expect(get().past).toHaveLength(0);
  other.remove();
  click('Apply changes');
  expect(useSpace.getState().dialog).toBeNull();
  expect(get().playheadMs).toBe(24000);
  expect(get().show.sequences?.[0]?.name).toBe('Blue and gold');
  expect(compiled(get().show).eventCount).toBe(23);
  undo();
  expect(compiled(get().show).eventCount).toBe(21);
  redo();
  expect(compiled(get().show).eventCount).toBe(23);
});

it.each([false, true])('handles a pending assistant reply with project replacement = %s', async (replace) => {
  localStorage.setItem('PicoLume.ai.active', 'ollama');
  let deliver!: (result: Awaited<ReturnType<Assistant['AIRequest']>>) => void;
  const api: Assistant = {
    AIHasKey: vi.fn(),
    AISetKey: vi.fn(),
    AICancel: async () => {},
    AIRequest: () =>
      new Promise((resolve) => {
        deliver = resolve;
      }),
  };
  const close = vi.fn();
  act(() => root.render(createElement(AssistantDialog, { api, close })));
  click('Lighting');
  click('Send');
  if (replace) act(() => loadDocument(afterglow(), null, 'sample'));
  const before = get();
  await act(async () =>
    deliver({
      text: JSON.stringify({ message: 'Ready', actions: [{ op: 'marker', name: 'Coda', beat: 48, cue: 'D' }] }),
      input: 0,
      output: 0,
    }),
  );
  expect(get()).toBe(before);
  if (replace) {
    expect(document.querySelector('[role="alert"]')?.textContent).toMatch(/project changed/);
    expect(document.body.textContent).not.toContain('Apply changes');
    expect(close).not.toHaveBeenCalled();
  } else {
    click('Apply changes');
    expect(get().show.marks[3]!.label).toBe('Coda');
    expect(get().past).toHaveLength(1);
    expect(close).toHaveBeenCalledOnce();
    undo();
    expect(get().show).toEqual(before.show);
  }
});
