// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as compile from '../core/compile';
import { startCustom } from '../core/customEffect';
import type { Look, LookTarget } from '../core/looks';
import type { Show, StripSegment } from '../core/model';
import { designerShow } from '../core/studio';
import type { Assistant } from '../platform/backend';
import { startAudioWatch, useAudio } from '../state/audio';
import { optionsFor, useLooks } from '../state/looks';
import { loadDocument, undo, useEditor } from '../state/store';
import { CompareLooks } from './CompareLooks';
import { Inspector } from './Inspector';
import { space, useSpace } from './session';

const get = useEditor.getState;
const target: LookTarget = { clipId: 'drive', part: 'Shield' };
const options = () => optionsFor(useLooks.getState(), target);
const solid = (color: string): Look => ({ effect: 'solid', params: { color } });
/** Beats are seconds. A hold at 2, the drive at 7 and a three-second fade to gold at 17. */
function passage(shield: Look = solid('#ffffff')): Show {
  const show = structuredClone(designerShow());
  show.tempo = [{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }];
  show.lengthBeats = 30;
  show.sequences = [];
  show.marks = [];
  show.cues = { A: null, B: null, C: null, D: null };
  const parts = (look: Look, eye: string): StripSegment[] => [
    { name: 'Leg', leds: 77, ...solid('#00c800') },
    { name: 'Shield', leds: 62, ...look },
    { name: 'Eye', leds: 25, ...solid(eye) },
  ];
  const clip = (id: string, start: number, length: number, segments: StripSegment[]) => ({
    id,
    trackId: show.tracks[0]!.id,
    start,
    length,
    effect: 'segments',
    params: {},
    segments,
  });
  show.clips = [
    clip('hit', 2, 5, parts(solid('#be37ff'), '#7800dc')),
    clip('drive', 7, 10, parts(shield, '#7800dc')),
    {
      ...clip('gold', 17, 10, parts(solid('#000000'), '#ff8200')),
      blend: { kind: 'cross', length: { value: 3, unit: 'seconds' }, hold: false },
    },
  ];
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
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  loadDocument(passage(), null, 'sample');
  useEditor.setState({ selection: { clipIds: ['drive'], trackId: null } });
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  space({ compare: null });
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  )!;
function click(label: string) {
  const btn = button(label);
  if (!btn || btn.disabled) throw Error('Expected enabled button ' + label);
  act(() => btn.click());
}
function type(label: string, value: string) {
  const el = document.querySelector<HTMLInputElement>(`:is(input, select, textarea)[aria-label="${label}"]`)!;
  const proto = { SELECT: HTMLSelectElement, TEXTAREA: HTMLTextAreaElement }[el.tagName] ?? HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  if (el.tagName === 'INPUT') act(() => el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
}
const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
const cards = () => [...document.querySelectorAll('.lookCards > button')].map((b) => b.getAttribute('aria-label'));
const open = (api?: Assistant) => {
  act(() => {
    space({ compare: target });
    root.render(createElement(CompareLooks, { api }));
  });
};

it('opens from the chosen part and covers the approach and the exit', () => {
  act(() => root.render([createElement(Inspector, { key: 1 }), createElement(CompareLooks, { key: 2 })]));
  type('Strip part', '1');
  click('Compare looks for Shield');
  expect(useSpace.getState().compare).toEqual(target);
  expect(text('.compareLooks .title')).toContain('Shield');
  const slider = document.querySelector<HTMLInputElement>('[aria-label="Preview time"]')!;
  expect([slider.min, slider.max]).toEqual(['0', '20000']);
  expect(cards()).toEqual(['Now · Solid']);
  expect(button('Use this look').disabled).toBe(true);
  click('Close comparison');
  expect(document.querySelector('dialog')).toBeNull();
});

it('revises B with one detail of A and changes nothing else until B2 is used', () => {
  open();
  const before = get();
  type('Add a look', 'custom:Traveling light');
  type('Add a look', 'custom:Soft ribbon');
  type('Edge softness', '0');
  type('Add a look', 'custom:Soft ribbon');
  type('Add a look', 'effect:meteor');
  expect(cards()).toEqual([
    'Now · Solid',
    'A · Traveling light',
    'B · Soft ribbon',
    'C · Soft ribbon',
    'D · Meteor',
  ]);
  // Only a few looks can reach a receiver, and each says so.
  expect([...document.querySelectorAll('.lookCards .support')].map((e) => e.textContent)).toEqual([
    'Fits the receiver',
    'Preview only',
    'Preview only',
    'Preview only',
    'Fits the receiver',
  ]);
  expect(text('.lookSupport')).toMatch(/Whole show\d+ of 512 events · 0 of 1,024 keys/);

  click('C · Soft ribbon');
  expect(text('.lookSupport')).toContain('Not counted. No receiver can play it.');
  expect(text('.lookDiff')).toContain('The next clip fades from this look');
  const kept = options();
  click('Revise');
  expect(cards().at(-1)).toBe('C2 · Soft ribbon');
  expect(text('.lookDiff')).toContain('Changed from CNothing yet.');
  type('Take one detail from', kept[1]!.id);
  const details = [...document.querySelectorAll('.lookBorrow button b')].map((b) => b.textContent);
  expect(details).toEqual(['Color edges']);
  act(() => document.querySelector<HTMLButtonElement>('.lookBorrow button')!.click());
  type('Trail behind the head', '4');
  type('Edges over time', 'change');
  expect([...document.querySelectorAll('.lookDiff li')].map((li) => li.textContent)).toEqual([
    'Color edges: 100% soft → 0% soft, then 100% after 2 seconds, over 1 second',
    'Trail: 9 lights behind the head → 4 lights behind the head',
  ]);
  expect(options().slice(0, 4)).toEqual(kept);
  expect(get()).toBe(before);

  click('Discard C2');
  expect(cards()).toHaveLength(5);
  click('Bring it back');
  expect(cards().at(-1)).toBe('C2 · Soft ribbon');
  click('Use C2');
  expect(document.querySelector('dialog')).toBeNull();
  const [hit, drive, gold] = get().show.clips;
  const [wasHit, wasDrive, wasGold] = before.show.clips;
  expect([hit, gold]).toEqual([wasHit, wasGold]);
  expect(drive!.segments![1]!.custom).toMatchObject({ motion: { trail: 4 }, color: { softness: 0 } });
  expect([drive!.segments![0], drive!.segments![2]]).toEqual([wasDrive!.segments![0], wasDrive!.segments![2]]);
  expect(get().past).toHaveLength(1);
  undo();
  expect(get().show).toEqual(before.show);

  open();
  expect(cards().at(-1)).toBe('E · Solid');
});

it('switches looks and views on one recording without starting it again', async () => {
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
  const show = passage();
  show.audio = { ...designerShow().audio!, offsetMs: 0 };
  if (!show.audio.name) show.audio = { ...show.audio, name: 'Recording' };
  loadDocument(show, null, 'sample');
  const stopWatch = startAudioWatch();
  try {
    await vi.waitFor(() => expect(useAudio.getState().status).toBe('ready'));
    open();
    type('Add a look', 'custom:Soft ribbon');
    type('Add a look', 'custom:Rising light');
    type('Add a look', 'effect:meteor');
    vi.useFakeTimers();
    const compiles = vi.spyOn(compile, 'compileShow');
    click('Play preview');
    const slider = document.querySelector<HTMLInputElement>('[aria-label="Preview time"]')!;
    let seconds = 0;
    for (const label of [
      'A · Soft ribbon',
      'Lights',
      'B · Rising light',
      'Field',
      'C · Meteor',
      'Prop',
      'Now · Solid',
    ]) {
      seconds += 1.75;
      audio.currentTime = seconds;
      act(() => vi.advanceTimersToNextFrame());
      click(label);
      expect(+slider.value).toBeCloseTo(seconds * 1000, 3);
      // Every look shows the same moment.
      const times = [...document.querySelectorAll('.lookCards small:last-child')].map((e) => e.textContent);
      expect(new Set(times).size).toBe(1);
    }
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    expect(source.start).toHaveBeenCalledOnce();
    expect(source.stop).not.toHaveBeenCalled();
    // Playing never checks the show again.
    expect(compiles).not.toHaveBeenCalled();
    click('Close comparison');
    expect(source.stop).toHaveBeenCalledOnce();
  } finally {
    stopWatch();
    useAudio.setState(useAudio.getInitialState());
  }
});

it('adds assistant looks beside the others, refuses bad ones and ignores late replies', async () => {
  localStorage.setItem('PicoLume.ai.active', 'ollama');
  localStorage.setItem('PicoLume.ai.ollama', JSON.stringify({ provider: 'ollama', model: 'sample' }));
  const replies: ((text: string) => void)[] = [];
  const request = vi.fn(
    (..._: unknown[]) =>
      new Promise<{ text: string; input: number; output: number }>((resolve) =>
        replies.push((text) => resolve({ text, input: 0, output: 0 })),
      ),
  );
  const cancel = vi.fn(async () => {});
  open({ AIHasKey: vi.fn(), AISetKey: vi.fn(), AICancel: cancel, AIRequest: request });
  type('Add a look', 'custom:Soft ribbon');
  const [a] = options();
  const { name: _, ...ribbon } = startCustom('Soft ribbon');
  const good = JSON.stringify({
    message: 'Four trailing lights. This only previews.',
    looks: [
      { name: 'Short tail', note: 'Same lap.', custom: { ...ribbon, motion: { ...ribbon.motion, trail: 4 } } },
    ],
  });
  const before = get();

  type('Ask for a look', 'Shorten the tail');
  click('Send');
  const sent = JSON.parse(request.mock.calls[0]![3] as string);
  expect(sent).toMatchObject({ part: 'Shield', selected: 'A', room: 3, question: 'Shorten the tail' });
  click('Cancel');
  expect(cancel).toHaveBeenCalledOnce();
  await act(async () => replies[0]!(good));
  expect(options()).toEqual([a]);

  click('Send');
  await act(async () => replies[1]!('{"message":"x","looks":[{"name":"Bad","light":{"effect":"laser"}}]}'));
  expect(text('.askLooks [role="alert"]')).toContain('looks.0.light.effect');
  expect(options()).toEqual([a]);

  click('Send');
  await act(async () => replies[2]!(good));
  expect(cards()).toEqual(['Now · Solid', 'A · Soft ribbon', 'A2 · Short tail']);
  expect(options()[0]).toEqual(a);
  expect(text('.lookDiff')).toContain('Trail: 9 lights behind the head → 4 lights behind the head');
  expect(text('.askLooks [role="status"]')).toContain('Four trailing lights');
  expect(get()).toBe(before);
});
