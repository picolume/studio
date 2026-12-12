import { create } from 'zustand';
import { audioStartFor, computePeaks, type Peaks } from '../core/audio';
import { getBackend } from '../platform/backend';
import { useEditor } from './store';
import type { AudioRef } from '../core/model';

/**
 * Plays the show's music with Web Audio and exposes a clock for playback.
 * While music is loaded, the playhead follows the audio hardware clock so
 * lights and sound cannot drift apart.
 */

export interface AudioState {
  status: 'none' | 'loading' | 'ready' | 'error';
  file: string | null;
  peaks: Peaks | null;
  error: string | null;
  volume: number;
  muted: boolean;
}

export const useAudio = create<AudioState>()(() => ({
  status: 'none',
  file: null,
  peaks: null,
  error: null,
  volume: 0.55,
  muted: false,
}));

let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
let buffer: AudioBuffer | null = null;
let source: AudioBufferSourceNode | null = null;
let loadSeq = 0;

function context(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    gain = ctx.createGain();
    gain.connect(ctx.destination);
    applyGain();
  }
  return ctx;
}

function applyGain() {
  const s = useAudio.getState();
  if (gain) gain.gain.value = s.muted ? 0 : s.volume;
}

export function setVolume(volume: number) {
  useAudio.setState({ volume: Math.max(0, Math.min(1, volume)), muted: false });
  applyGain();
}
export function toggleMute() {
  useAudio.setState((s) => ({ muted: !s.muted }));
  applyGain();
}

async function decode(file: string) {
  const url = getBackend().audioUrl(file);
  if (!url) throw new Error('Audio unavailable. Re-import the music file.');
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not read ' + file + '. Check your music files.');
  return context().decodeAudioData(await res.arrayBuffer());
}

async function soundtrack(ref: AudioRef, seq: number) {
  if (!ref.segments?.length) return decode(ref.file);
  const duration = Math.max(...ref.segments.map((p) => p.startMs + p.durationMs)) / 1000;
  if (duration > 1200) throw new Error('Imported mixes over 20 minutes need a single replacement recording.');
  const rate = 44100;
  const mix = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
  const files = new Map<string, AudioBuffer>();
  for (const part of ref.segments) {
    if (seq !== loadSeq) return null;
    const decoded = files.get(part.file) ?? (await decode(part.file));
    files.set(part.file, decoded);
    const source = mix.createBufferSource(),
      gain = mix.createGain();
    source.buffer = decoded;
    gain.gain.value = part.volume;
    source.connect(gain).connect(mix.destination);
    source.start(part.startMs / 1000, 0, part.durationMs / 1000);
  }
  return mix.startRendering();
}

async function load(ref: AudioRef | null) {
  const seq = ++loadSeq;
  stopSource();
  buffer = null;
  if (!ref) {
    useAudio.setState({ status: 'none', file: null, peaks: null, error: null });
    return;
  }
  const file = ref.file;
  useAudio.setState({ status: 'loading', file, peaks: null, error: null });
  try {
    const decoded = await soundtrack(ref, seq);
    if (seq !== loadSeq || !decoded) return;
    buffer = decoded;
    const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) =>
      decoded.getChannelData(i),
    );
    useAudio.setState({ status: 'ready', peaks: computePeaks(channels, decoded.sampleRate) });
  } catch (e) {
    if (seq !== loadSeq) return;
    const msg = e instanceof Error ? e.message : String(e);
    useAudio.setState({
      status: 'error',
      peaks: null,
      error: /decode|EncodingError/i.test(msg)
        ? 'This audio format could not be decoded. Try an MP3 or WAV.'
        : msg,
    });
  }
}

function stopSource() {
  if (source) {
    try {
      source.stop();
    } catch {
      /* already stopped */
    }
    source.disconnect();
    source = null;
  }
}

export interface Clock {
  /** Show time now, in ms. */
  now(): number;
  stop(): void;
}

/**
 * Starts playback at a show time. Uses the audio clock when music is loaded,
 * otherwise the performance clock.
 */
export function startClock(showMs: number): Clock {
  const offsetMs = useEditor.getState().show.audio?.offsetMs ?? 0;
  if (buffer && useAudio.getState().status === 'ready') {
    const c = context();
    void c.resume();
    stopSource();
    const start = audioStartFor(showMs, offsetMs, buffer.duration * 1000);
    const t0 = c.currentTime;
    if (start) {
      const s = c.createBufferSource();
      s.buffer = buffer;
      s.connect(gain!);
      s.start(t0 + start.delaySec, start.offsetSec);
      source = s;
    }
    return { now: () => showMs + (c.currentTime - t0) * 1000, stop: stopSource };
  }
  const p0 = performance.now();
  return { now: () => showMs + (performance.now() - p0), stop: () => undefined };
}

/** Keeps the loaded music in step with the show's audio reference. Returns a stop function. */
export function startAudioWatch(): () => void {
  void load(useEditor.getState().show.audio);
  const unsub = useEditor.subscribe((s, prev) => {
    const file = s.show.audio?.file ?? null;
    if (
      file !== (prev.show.audio?.file ?? null) ||
      (s.show !== prev.show && !s.dirty && !s.past.length && !s.future.length)
    )
      void load(s.show.audio);
  });
  return () => {
    unsub();
    stopSource();
  };
}
