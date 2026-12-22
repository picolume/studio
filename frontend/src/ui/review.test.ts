// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { initialFinale, planFinale } from '../core/finale';
import type { Show } from '../core/model';
import { buildFrameContext, performerLeds } from '../core/render';
import { afterglow, openingShow } from '../core/studio';
import { tempoMapOf } from '../core/tempo';
import type { Assistant } from '../platform/backend';
import { startAudioWatch, useAudio } from '../state/audio';
import { compiled, loadDocument, redo, undo, useEditor } from '../state/store';
import { AssistantDialog } from './Assistant';
import { Dialogs } from './Dialogs';
import { dialog, useSpace } from './session';

import * as stadium from './stadium';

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
  // Exercise the real strip renderer, including which LEDs it sends to the canvas.
  useSpace.setState({ camera: 'Strips' });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform() {},
    fillRect() {},
    fillText() {},
  } as unknown as CanvasRenderingContext2D);
  root = createRoot(document.body.appendChild(document.createElement('div')));
  loadDocument(openingShow(), null, 'sample');
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  dialog(null);
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function click(label: string) {
  const btn = [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  );
  if (!btn || btn.disabled) throw Error('Expected enabled button ' + label);
  act(() => btn.click());
}

async function previewFinale() {
  dialog('briefing');
  act(() => root.render(createElement(Dialogs)));
  const cue = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Finale'))!;
  act(() => cue.click());
  await act(async () => {
    click('Draft a finale from cue D');
    await import('./FinaleDraft');
  });
  click('Preview finale');
}

it('applies the finale from the briefing, defers for another dialog and closes at cue D', async () => {
  await previewFinale();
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

function isolated(show: Show, ms: number) {
  const frame = buildFrameContext(show, tempoMapOf(show.tempo), ms);
  return show.performers.map((_, i) => performerLeds(frame, i, 48));
}

it('switches the entire Field Lights frame on one audio clock and pauses on the three gold props', async () => {
  const source = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() };
  const audio = {
    currentTime: 0,
    createGain: () => ({ gain: {}, connect() {} }),
    resume: vi.fn(),
    createBufferSource: vi.fn(() => source),
    decodeAudioData: async () => ({
      duration: 32,
      sampleRate: 200,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(6400),
    }),
  };
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        return audio;
      }
    },
  );
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
  const base = openingShow();
  base.audio!.offsetMs = -1250;
  loadDocument(base, null, 'sample');
  const draft = planFinale(base, 'D', initialFinale(base)).show;
  const before = get();
  const render = vi.spyOn(stadium, 'render');
  const stopWatch = startAudioWatch();
  try {
    await vi.waitFor(() => expect(useAudio.getState().status).toBe('ready'));
    await previewFinale();
    expect(document.body.textContent).toContain('With music');
    vi.useFakeTimers();
    click('Play preview');
    expect(source.start).toHaveBeenCalledWith(0, 20.75);
    expect(source).toMatchObject({ loop: true, loopStart: 20.75, loopEnd: 30.75 });
    function check(show: Show, ms: number) {
      expect(render.mock.lastCall![1].camera).toBe('Strips');
      expect(render.mock.lastCall![3]).toBe(ms);
      const pins = render.mock.results.at(-1)!.value as ReturnType<typeof stadium.render>;
      const leds = pins.map((p) => p.leds);
      expect(leds).toEqual(isolated(show, ms));
      return leds;
    }
    for (const seconds of [3, 8, 10.125, 33]) {
      audio.currentTime = seconds;
      act(() => vi.advanceTimersToNextFrame());
      const ms = 22000 + (seconds % 10) * 1000;
      check(draft, ms);
      click('Original');
      check(base, ms);
      click('Draft');
      check(draft, ms);
    }
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    expect(source.start).toHaveBeenCalledOnce();
    expect(source.stop).not.toHaveBeenCalled();
    click('Pause at 0:30.00');
    const gold = check(draft, 30000);
    expect(gold.slice(0, 3).every((strip) => strip.every(([r, g, b]) => r === 255 && g === 215 && b === 0))).toBe(
      true,
    );
    click('Original');
    expect(check(base, 30000).slice(3)).toEqual(gold.slice(3));
    expect(source.stop).toHaveBeenCalledOnce();
    click('Play preview');
    expect(source.start).toHaveBeenLastCalledWith(33, 28.75);
    click('Discard draft');
    expect(source.stop).toHaveBeenCalledTimes(2);
    expect(get()).toBe(before);
  } finally {
    stopWatch();
    useAudio.setState(useAudio.getInitialState());
  }
});

it('copies the selected interval, validates edits and stops at the end of a silent single pass', async () => {
  const base = openingShow();
  base.audio = null;
  loadDocument(base, null, 'sample');
  useEditor.setState({ playheadMs: 4000, loop: { on: true, startBeat: 46, endBeat: 62 } });
  const before = get();
  await previewFinale();
  expect(document.body.textContent).toContain('Silent preview');
  const slider = document.querySelector<HTMLInputElement>('[aria-label="Preview time"]')!;
  expect([slider.min, slider.max, slider.value]).toEqual(['23000', '31000', '23000']);
  const [from, to] = document.querySelectorAll<HTMLInputElement>('.proposalRange input');
  function enter(input: HTMLInputElement, value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  enter(from!, '31');
  expect(document.querySelector<HTMLButtonElement>('[aria-label="Play preview"]')!.disabled).toBe(true);
  enter(to!, '32');
  enter(from!, '31.95');
  vi.useFakeTimers();
  click('Loop preview');
  click('Play preview');
  act(() => vi.advanceTimersByTime(80));
  expect(slider.value).toBe('32000');
  click('Play preview');
  expect(slider.value).toBe('31950');
  enter(slider, '31990');
  expect(document.querySelector('[aria-label="Play preview"]')).toBeTruthy();
  expect(slider.value).toBe('31990');
  expect(get()).toBe(before);
});

it.each([false, true])('handles a pending assistant reply with project replacement = %s', async (replace) => {
  localStorage.setItem('PicoLume.ai.active', 'ollama');
  localStorage.setItem('PicoLume.ai.ollama', JSON.stringify({ provider: 'ollama', model: 'sample' }));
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
    expect(document.querySelector('canvas')?.getAttribute('aria-label')).toBe('Draft show');
    click('Original');
    expect(document.querySelector('canvas')?.getAttribute('aria-label')).toBe('Original show');
    click('Draft');
    click('Apply changes');
    expect(get().show.marks[3]!.label).toBe('Coda');
    expect(get().past).toHaveLength(1);
    expect(close).toHaveBeenCalledOnce();
    undo();
    expect(get().show).toEqual(before.show);
  }
});
