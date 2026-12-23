// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { openingShow } from '../core/studio';
import { tempoMapOf } from '../core/tempo';
import { captionAt, frameCount, musicSlice, videoBitrate, videoName, videoParts } from '../core/video';
import type { VideoFile } from '../platform/backend';
import { browserVideo, desktopVideo } from '../platform/videoFile';
import { startVideo, stopVideo, useVideo, watchFrames } from '../state/video';
import { Dialogs } from './Dialogs';
import { space, useSpace } from './session';
import { timeLeft } from './VideoExport';
import type { VideoJob } from './videoMaker';

afterEach(() => {
  vi.unstubAllGlobals();
  space({ dialog: null });
  useVideo.setState({ making: null, error: '', saved: '' });
});
const bytes = (...n: number[]) => new Uint8Array(n);

it('offers the whole show, the loop and each passage', () => {
  const show = openingShow();
  const names = (loop?: Parameters<typeof videoParts>[1]) => videoParts(show, loop).map((p) => p.name);
  expect(names()).toEqual(['Whole show', 'Intro', 'Spectrum', 'Sweep', 'Finale']);
  expect(names({ on: false, startBeat: 0, endBeat: 8 })).not.toContain('The loop');
  const parts = videoParts(show, { on: true, startBeat: 8, endBeat: 999 });
  expect(parts[1]).toMatchObject({ id: 'loop', startMs: 4000, endMs: 32000 });
  expect(parts.find((p) => p.name === 'Sweep')).toMatchObject({ startMs: 16000, endMs: 24000 });
  expect(frameCount(parts[0]!, 30)).toBe(960);
  show.marks = [];
  expect(videoParts(show).map((p) => p.name)).toEqual(['Whole show']);
});

it('names files so that Windows accepts them', () => {
  const part = videoParts(openingShow());
  expect(videoName('Field Lights', part[0]!)).toBe('Field Lights.mp4');
  expect(videoName('A/B: "Finale"?', part[1]!)).toBe('A B Finale - Intro.mp4');
  expect(videoName(' ..\n', part[0]!)).toBe('Show.mp4');
  expect(videoName('x'.repeat(300), part[0]!).length).toBeLessThan(110);
});

it('names the section and count that performers know', () => {
  const show = openingShow(),
    tm = tempoMapOf(show.tempo);
  expect(captionAt(show, tm, 0)).toEqual({ section: 'Intro', count: 'Measure 1 · Count 1' });
  expect(captionAt(show, tm, 8000)).toEqual({ section: 'Spectrum', count: 'Measure 5 · Count 1' });
  expect(captionAt(show, tm, 7999).section).toBe('Intro');
  show.marks = [];
  expect(captionAt(show, tm, 600)).toEqual({ section: '', count: 'Measure 1 · Count 2' });
});

it('cuts music at the exact sample, with silence outside the recording', () => {
  const left = Float32Array.from({ length: 100 }, (_, i) => i + 1),
    right = left.map((v) => -v);
  const whole = { from: -10, to: 120, fade: 4 };
  const early = musicSlice([left, right], -10, 20, whole);
  expect([...early.slice(8, 13)]).toEqual([0, 0, 1, 2, 3]);
  expect([...early.slice(30, 32)]).toEqual([-1, -2]);
  const late = musicSlice([left], 95, 10, whole);
  expect([...late.slice(0, 10)]).toEqual([96, 97, 98, 99, 100, 0, 0, 0, 0, 0]);
  // One channel plays on both sides.
  expect([...late.slice(10)]).toEqual([...late.slice(0, 10)]);
  const cut = [...musicSlice([left], 40, 20, { from: 40, to: 60, fade: 4 }).slice(0, 20)];
  expect(cut.slice(0, 5)).toEqual([0, 42 * 0.25, 43 * 0.5, 44 * 0.75, 45]);
  expect(cut.at(-1)).toBe(60 * 0.25);
  // Two slices in a row are the same as one.
  const part = { from: 40, to: 60, fade: 4 };
  expect([
    ...musicSlice([left], 40, 7, part).slice(0, 7),
    ...musicSlice([left], 47, 13, part).slice(0, 13),
  ]).toEqual(cut);
  expect(videoBitrate(1920, 1080, 30)).toBe(10e6);
});

it('says how long is left', () => {
  expect([3, 12, 54, 70, 200].map(timeLeft)).toEqual([
    'A few seconds left',
    'About 15 seconds left',
    'About 55 seconds left',
    'About a minute left',
    'About 3 minutes left',
  ]);
});

it('sends a video to Studio for Windows in pieces', async () => {
  const calls: unknown[] = [];
  const app = {
    VideoStart: async (name: string) => (name === 'no.mp4' ? '' : 'C:\\Videos\\' + name),
    VideoWrite: async (at: number, data: string) => void calls.push([at, data]),
    VideoFinish: async () => void calls.push('finish'),
    VideoCancel: async () => void calls.push('cancel'),
  };
  expect(await desktopVideo(app, 'no.mp4')).toBeNull();
  const file = (await desktopVideo(app, 'Show.mp4'))!;
  expect(file.name).toBe('Show.mp4');
  await file.write(7, bytes(1, 2, 255));
  await file.finish();
  expect(calls).toEqual([[7, btoa('\x01\x02\xff')], 'finish']);
});

it('writes to the chosen file in a browser, or downloads the video', async () => {
  const download = vi.fn();
  const memory = (await browserVideo('Show.mp4', download))!;
  await memory.write(0, bytes(0, 0));
  await memory.write(2, bytes(3, 4));
  await memory.write(0, bytes(1, 2));
  await memory.finish();
  expect(download).toHaveBeenCalledWith('Show.mp4', [bytes(1, 2, 3, 4)], 'video/mp4');

  const out = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
  let size = 0;
  const handle = {
    name: 'Mine.mp4',
    getFile: async () => ({ size }),
    createWritable: async () => out,
    remove: vi.fn(async () => {}),
  };
  vi.stubGlobal('showSaveFilePicker', async () => handle);
  const file = (await browserVideo('Show.mp4', download))!;
  expect(file.name).toBe('Mine.mp4');
  await file.write(4, bytes(9));
  expect(out.write).toHaveBeenCalledWith({ type: 'write', position: 4, data: bytes(9) });
  await file.cancel();
  expect(handle.remove).toHaveBeenCalledTimes(1);
  // An earlier video with something in it stays.
  size = 5;
  await file.cancel();
  expect(handle.remove).toHaveBeenCalledTimes(1);
  vi.stubGlobal('showSaveFilePicker', async () => Promise.reject(new DOMException('', 'AbortError')));
  expect(await browserVideo('Show.mp4', download)).toBeNull();
  expect(download).toHaveBeenCalledTimes(1);
});

it('keeps making a video when somebody presses Escape, until they stop it', async () => {
  const job = {} as VideoJob;
  const file = { name: 'Show.mp4' } as VideoFile;
  await startVideo(job, async () => null, vi.fn());
  expect(useVideo.getState()).toMatchObject({ making: null, saved: '', error: '' });
  await startVideo(
    job,
    async () => file,
    async () => {},
  );
  expect(useVideo.getState().saved).toBe('Show.mp4');
  await startVideo(
    job,
    async () => file,
    async () => Promise.reject('disk full'),
  );
  expect(useVideo.getState()).toMatchObject({ making: null, saved: '', error: 'disk full' });

  const seen = vi.fn();
  const end = watchFrames(seen);
  const making = startVideo(
    job,
    async () => file,
    (_, __, signal, progress) => {
      progress(1, 4, {} as OffscreenCanvas);
      return new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
    },
  );
  await vi.waitFor(() => expect(useVideo.getState().making).toMatchObject({ done: 1, total: 4 }));
  expect(seen).toHaveBeenCalledTimes(1);
  // A second video cannot start over the first.
  await startVideo(job, () => Promise.reject(Error('asked again')), vi.fn());

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  space({ dialog: 'video' });
  await act(async () => root.render(createElement(Dialogs)));
  const shown = document.querySelector('[role=dialog]')!;
  expect(shown.querySelector<HTMLButtonElement>('[title=Close]')!.disabled).toBe(true);
  await act(async () => void shown.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await act(async () => (shown.parentElement as HTMLElement).click());
  expect(useSpace.getState().dialog).toBe('video');
  await act(async () => {
    stopVideo();
    await making;
  });
  expect(useVideo.getState()).toMatchObject({ making: null, error: '', saved: '' });
  await act(async () => (shown.parentElement as HTMLElement).click());
  expect(useSpace.getState().dialog).toBeNull();
  await act(async () => root.unmount());
  end();
});
