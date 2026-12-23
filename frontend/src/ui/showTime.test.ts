// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openingShow } from '../core/studio';
import { startAudioWatch, useAudio } from '../state/audio';
import { loadDocument, undo, useEditor } from '../state/store';
import { needsCheck } from '../core/music';
import { Dialogs } from './Dialogs';
import { space, useSpace } from './session';
import { openTime, openTimeNear } from './ShowTime';

const show = () => useEditor.getState().show;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const context = new Proxy({}, { get: () => () => ({}), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  const silent = openingShow();
  loadDocument({ ...structuredClone(silent), audio: null }, null, 'sample');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(createElement(Dialogs)));
});
afterEach(() => {
  act(() => root.unmount());
  act(() => space({ dialog: null }));
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')]
    .filter((b) => b.textContent?.trim() === label)
    .at(-1)!;
const field = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
function type(label: string, value: string) {
  const el = field(label);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
}
const press = (label: string) =>
  act(async () => {
    button(label).click();
  });
const text = () => document.querySelector('.showTime')?.textContent ?? '';

it('adds measures at a chosen place as one step to undo', async () => {
  const before = show();
  act(() => openTimeNear('insert', 17.4));
  expect(field('At the start of measure').value).toBe('5');
  expect(field('At the start of count').value).toBe('1');
  type('Time to add', '2');
  expect(text()).toContain('8 counts');
  expect(text()).toContain('The show ends at 0:36.000 instead of 0:32.000.');
  await press('Insert 8 counts');
  expect(useSpace.getState().dialog).toBeNull();
  expect(show().lengthBeats).toBe(before.lengthBeats + 8);
  expect(show().marks.map((m) => m.beat)).toEqual(before.marks.map((m) => (m.beat >= 16 ? m.beat + 8 : m.beat)));
  act(() => void undo());
  expect(show()).toEqual(before);
});

it('takes the section after a marker, moves the loop and warns about its cue', async () => {
  const before = show();
  const [, second, third] = before.marks;
  useEditor.setState({ loop: { on: true, startBeat: third!.beat, endBeat: before.lengthBeats } });
  act(() => openTime('remove', second!.beat));
  expect(text()).toContain('Marker ' + second!.label + ' is deleted. Cue B on the remote will need a new marker.');
  await press('Remove 16 counts');
  const by = third!.beat - second!.beat;
  expect(show().lengthBeats).toBe(before.lengthBeats - by);
  expect(show().cues.B).toBeNull();
  // Just ahead of the join, so Play goes across it.
  expect(useEditor.getState().playheadMs).toBe((second!.beat - 4) * 500);
  expect(useEditor.getState().loop).toEqual({
    on: true,
    startBeat: second!.beat,
    endBeat: before.lengthBeats - by,
  });
});

it('waits for locked tracks and refuses an end before the start', async () => {
  const id = show().tracks[0]!.id;
  useEditor.setState((s) => {
    const next = { ...s.show, tracks: s.show.tracks.map((t) => (t.id === id ? { ...t, lock: true } : t)) };
    return { show: next, committedShow: next };
  });
  act(() => openTime('remove', 16));
  expect(text()).toContain('is locked');
  expect(button('Remove 16 counts').disabled).toBe(true);
  await press('Unlock');
  expect(button('Remove 16 counts').disabled).toBe(false);
  type('To the start of measure', '2');
  expect(text()).toContain('Choose an end after the start.');
  expect(button('Remove time').disabled).toBe(true);
});

it('cuts the recording and keeps every checked moment checked', async () => {
  vi.stubGlobal(
    'AudioContext',
    class {
      createGain = () => ({ gain: {}, connect() {} });
      decodeAudioData = async () => sound(32);
    },
  );
  const sound = (duration: number) => ({
    duration,
    sampleRate: 200,
    numberOfChannels: 1,
    getChannelData: () => new Float32Array(duration * 200),
  });
  const played: number[][] = [];
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      destination = {};
      constructor(
        _: number,
        readonly length: number,
        readonly rate: number,
      ) {}
      createGain = () => ({
        gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect: (x: unknown) => x,
      });
      createBufferSource = () => ({
        connect: (x: unknown) => x,
        start: (...at: number[]) => played.push(at.map((n) => Math.round(n * 1000) / 1000)),
      });
      startRendering = async () => sound(this.length / this.rate);
    },
  );
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
  loadDocument(structuredClone(openingShow()), null, 'sample');
  const stop = startAudioWatch();
  const loaded = () => vi.waitFor(() => expect(useAudio.getState().status).toBe('ready'));
  try {
    await act(loaded);
    const old = useAudio.getState().recording!;
    useEditor.setState((s) => {
      const hit = {
        id: 'h',
        label: 'Hit',
        kind: 'hit' as const,
        keeps: 'time' as const,
        at: 20000,
        recording: old.id,
      };
      const next = { ...s.show, music: { recording: old, moments: [hit], phrases: [], rejected: [] } };
      return { show: next, committedShow: next };
    });
    act(() => openTime('remove', 16));
    await press('Remove 16 counts');
    await vi.waitFor(() => expect(useSpace.getState().dialog).toBeNull());
    expect(useAudio.getState().status).toBe('loading');
    await act(loaded);
    // The first piece, then the second with a moment of lead-in that ends exactly at the join.
    expect(played).toEqual([
      [0, 0, 8],
      [7.99, 15.99, 16.01],
    ]);
    const { music } = show();
    expect(music!.moments[0]!.at).toBe(12000);
    expect(useAudio.getState().recording!.id).not.toBe(old.id);
    expect(music!.recording!.id).toBe(useAudio.getState().recording!.id);
    expect(needsCheck(music!, music!.moments[0]!)).toBe(false);
    act(() => void undo());
    await act(loaded);
    expect(useAudio.getState().recording!.id).toBe(old.id);
  } finally {
    stop();
  }
});
