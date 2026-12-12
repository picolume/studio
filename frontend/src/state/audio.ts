import { create } from 'zustand';
import { audioStartFor, computePeaks, type Peaks } from '../core/audio';
import { getBackend } from '../platform/backend';
import { useEditor } from './store';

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

async function load(file: string | null) {
  const seq = ++loadSeq;
  stopSource();
  buffer = null;
  if (!file) {
    useAudio.setState({ status: 'none', file: null, peaks: null, error: null });
    return;
  }
  const url = getBackend().audioUrl(file);
  if (!url) {
    useAudio.setState({
      status: 'error',
      file,
      peaks: null,
      error: 'The music file is not loaded. Add it again from the Music section.',
    });
    return;
  }
  useAudio.setState({ status: 'loading', file, peaks: null, error: null });
  try {
    const res = await fetch(url);
    if (!res.ok)
      throw new Error(
        res.status === 404
          ? 'The music file is missing from this show.'
          : `Could not load the music (${res.status}).`,
      );
    const decoded = await context().decodeAudioData(await res.arrayBuffer());
    if (seq !== loadSeq) return;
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
  void load(useEditor.getState().show.audio?.file ?? null);
  const unsub = useEditor.subscribe((s, prev) => {
    const file = s.show.audio?.file ?? null;
    if (
      file !== (prev.show.audio?.file ?? null) ||
      (s.show !== prev.show && !s.dirty && !s.past.length && !s.future.length)
    )
      void load(file);
  });
  return () => {
    unsub();
    stopSource();
  };
}
