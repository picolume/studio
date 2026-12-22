// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { computePeaks } from '../core/audio';
import { momentBeat } from '../core/music';
import { designerShow } from '../core/studio';
import { tempoMapOf } from '../core/tempo';
import { useAudio } from '../state/audio';
import { seekMs, snapBeat } from '../state/commands';
import { loadDocument, undo, useEditor } from '../state/store';
import { useTiming } from '../state/timing';
import { Dialogs } from './Dialogs';
import { dialog } from './session';
import { TimingReview } from './TimingReview';

const get = useEditor.getState;
const rate = 4000;
/** Quiet, then loud from 30 s to 50 s, then quiet until 60 s. */
const peaks = computePeaks(
  [
    Float32Array.from({ length: rate * 60 }, (_, i) => {
      const t = i / rate;
      return (t >= 30 && t < 50 ? 0.8 : 0.1) * Math.sin(2 * Math.PI * 220 * t);
    }),
  ],
  rate,
);
const load = (id: string) =>
  useAudio.setState({
    status: 'ready',
    peaks,
    recording: { id, name: id + '.wav', durationMs: peaks.durationMs },
  });

let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  const show = structuredClone(designerShow());
  show.tempo = [{ startBeat: 0, bpm: 120, beatsPerMeasure: 4 }];
  show.lengthBeats = 120;
  show.audio = { file: 'audio/mix.wav', name: 'mix.wav', offsetMs: 0 };
  show.clips = [
    {
      id: 'land',
      trackId: show.tracks[0]!.id,
      start: 60,
      length: 10,
      effect: 'solid',
      params: { color: '#ffffff' },
    },
  ];
  show.marks = [];
  show.cues = { A: null, B: null, C: null, D: null };
  show.drill = show.drill.slice(0, 1);
  loadDocument(show, null, 'sample');
  load('mix');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => {
    dialog('music');
    root.render([createElement(Dialogs, { key: 1 }), createElement(TimingReview, { key: 2 })]);
  });
});
afterEach(() => {
  act(() => {
    root.unmount();
    dialog(null);
    useTiming.setState({ request: undefined });
    useAudio.setState({ status: 'none', peaks: null, recording: null });
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) =>
    [b.textContent?.trim(), b.getAttribute('aria-label'), b.title].includes(label),
  );
function click(label: string) {
  const btn = button(label);
  if (!btn || btn.disabled) throw Error('Expected enabled button ' + label);
  act(() => btn.click());
}
const field = (label: string) =>
  document.querySelector<HTMLInputElement>(`:is(input, select)[aria-label="${label}"]`)!;
function type(label: string, value: string) {
  const el = field(label),
    select = el.tagName === 'SELECT';
  act(() => {
    const proto = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }));
  });
  if (!select) act(() => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
}
const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
const review = () => document.querySelector('.timingReview');
const heard = () => tempoMapOf(get().show.tempo).beatToMs(get().show.clips[0]!.start);

it('marks a hit by ear and keeps it through a reviewed tempo change', () => {
  act(() => seekMs(30120));
  click('Mark a hit here');
  expect(get().show.music!.moments[0]).toMatchObject({ keeps: 'time', at: 30120, recording: 'mix' });
  // The tap was late. The recording shows where the sound starts.
  click('Move to the sound 120 ms earlier');
  expect(get().show.music!.moments[0]!.at).toBe(30000);
  type('Moment name', 'Big hit');

  act(() => seekMs(20000));
  click('Starts at this measure');
  type('Phrase end', '60');
  expect(get().show.music!.phrases[0]).toMatchObject({ start: 40, end: 60 });

  const before = get().show;
  act(() => dialog('project'));
  type('Tempo', '100');
  expect(text('.timingReview')).toContain(
    'Big hit stays at 0:30.000 in the recording. Phrase 1 ended on it and now ends 6 s after it.',
  );
  expect(get().show).toBe(before);
  click('Cancel');
  expect(review()).toBeNull();
  expect(get().show).toBe(before);

  type('Tempo', '100');
  click('Set tempo');
  const { show } = get();
  expect(show.music).toEqual(before.music);
  expect(momentBeat(show, show.music!.moments[0]!)).toBe(50);
  expect(heard()).toBe(30000);
  expect(snapBeat(50.3)).toBe(50);
  act(() => void undo());
  expect(get().show).toEqual(before);

  // Somebody can still let the lights follow their counts.
  type('Tempo', '100');
  act(() => document.querySelector<HTMLInputElement>('.timingReview input')!.click());
  click('Set tempo');
  expect(heard()).toBe(36000);
});

it('snaps to a hit that falls between counts', () => {
  act(() => seekMs(30200));
  click('Mark a hit here');
  expect(snapBeat(60.5)).toBeCloseTo(60.4);
  expect(snapBeat(60.9)).toBe(61);
});

it('answers suggestions once and keeps a rejection when it looks again', () => {
  const offered = () =>
    [...document.querySelectorAll('.suggestions > li')].map((li) => li.textContent!.slice(0, 8));
  expect(offered()).toEqual(['0:30.000', '0:50.000', '1:00.000']);
  click('Reject Suddenly louder at 0:30.000');
  click('Keep Suddenly quieter at 0:50.000');
  expect(get().show.music!.moments[0]).toMatchObject({ kind: 'release', at: 50000, suggested: true });
  const left = () => [...document.querySelectorAll('.suggestions')][0]!.textContent;
  expect(left()).not.toContain('0:30.000');
  click('Find more');
  expect(left()).not.toContain('0:30.000');
  act(() => dialog('project'));
  type('Tempo', '90');
  click('Set tempo');
  act(() => dialog('music'));
  expect(left()).not.toContain('0:30.000');
  expect(get().show.music!.rejected).toEqual([{ at: 30000, recording: 'mix' }]);
  click('Suggest again');
  expect(left()).toContain('0:30.000');
});

it('fits the tempo to a count somebody heard', () => {
  // Measure 9 is beat 32, which 120 BPM puts at 16 s.
  act(() => seekMs(19200));
  click('Lands here');
  expect(get().show.tempo[0]!.bpm).toBeCloseTo(100);
  expect(get().playheadMs).toBe(19200);
});

it('asks about a different recording without losing the map', () => {
  act(() => seekMs(30000));
  click('Mark a hit here');
  act(() => load('remaster'));
  expect(text('[aria-label="New recording"]')).toContain('made from mix.wav. This recording is the same length.');
  click('Different · check each one');
  expect(document.querySelector('[aria-label="New recording"]')).toBeNull();
  click('Not checked with this recording · Still right');
  expect(get().show.music!.moments[0]).toMatchObject({ at: 30000, recording: 'remaster' });
  expect(button('Not checked with this recording · Still right')).toBeUndefined();
});
