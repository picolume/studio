import { soundtrack } from '../core/soundtrack';
import { create } from 'zustand';
import { piecesEnd } from '../core/recordingCuts';
import { audioStartFor, computePeaks, type Peaks } from '../core/audio';
import { getBackend } from '../platform/backend';
import { useEditor } from './store';
import type { AudioRef, Recording } from '../core/model';
import type { TempoMap } from '../core/tempo';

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
  /** Which performance is loaded. */
  recording: Recording | null;
  /** Sounds every count, to check beat one and the tempo by ear. */
  clicks: boolean;
}

export const useAudio = create<AudioState>()(() => ({
  status: 'none',
  file: null,
  peaks: null,
  error: null,
  volume: 0.55,
  muted: false,
  recording: null,
  clicks: false,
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

/** The music as it was decoded, before volume. */
export const loadedMusic = () => buffer;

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

export const setClicks = (clicks: boolean) => useAudio.setState({ clicks });
let nextClick = 0;
/** Schedules counts just ahead of a show time that is playing now. */
export function clickAhead(ms: number, tm: TempoMap, lengthBeats: number) {
  if (!useAudio.getState().clicks) return;
  const c = context();
  const first = Math.ceil(tm.msToBeat(ms) - 1e-6);
  // A seek or loop starts counting again from where it lands.
  if (nextClick < first || nextClick > first + 8) nextClick = first;
  for (; nextClick < lengthBeats && tm.beatToMs(nextClick) < ms + 250; nextClick++) {
    const at = c.currentTime + Math.max(0, tm.beatToMs(nextClick) - ms) / 1000;
    const tone = c.createOscillator(),
      level = c.createGain();
    tone.frequency.value = Math.abs(tm.position(nextClick).count - 1) < 1e-6 ? 1760 : 1100;
    level.gain.setValueAtTime(0.5, at);
    level.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    tone.connect(level).connect(gain!);
    tone.start(at);
    tone.stop(at + 0.06);
  }
}
export function resetClicks() {
  nextClick = -1;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Recognizes a file by its contents, so renaming it changes nothing. */
async function fingerprint(bytes: ArrayBuffer) {
  return globalThis.crypto?.subtle
    ? hex(await crypto.subtle.digest('SHA-256', bytes))
    : 'size-' + bytes.byteLength;
}
async function decode(file: string, found: Map<string, string>) {
  const url = getBackend().audioUrl(file);
  if (!url) throw new Error('Audio unavailable. Re-import the music file.');
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not read ' + file + '. Check your music files.');
  const bytes = await res.arrayBuffer();
  found.set(file, await fingerprint(bytes));
  return context().decodeAudioData(bytes);
}

/** What each music file of the open show contains, by its name in the project. */
let prints = new Map<string, string>();
/** Recognizes the soundtrack. A mix or a cut recording needs its files and where each piece goes. */
async function recordingId(ref: AudioRef): Promise<string> {
  const files = [...new Set(ref.segments?.map((s) => s.file) ?? [ref.file])].map((f) => prints.get(f) ?? f);
  if (!ref.segments) return files[0]!;
  const pieces = ref.segments.map((s) => [s.startMs, s.durationMs, s.volume, ...(s.fromMs ? [s.fromMs] : [])]);
  return fingerprint(new TextEncoder().encode(JSON.stringify([files, pieces])).buffer as ArrayBuffer);
}
/** How the open recording will be recognized once it is cut like this, before it is loaded again. */
export async function recordingWith(ref: AudioRef): Promise<Recording | null> {
  if (!useAudio.getState().recording || !ref.segments) return null;
  return {
    id: await recordingId(ref),
    name: ref.name,
    durationMs: piecesEnd(ref.segments),
  };
}

async function load(ref: AudioRef | null) {
  const seq = ++loadSeq;
  stopSource();
  buffer = null;
  if (!ref) {
    useAudio.setState({ status: 'none', file: null, peaks: null, error: null, recording: null });
    return;
  }
  const file = ref.file;
  useAudio.setState({ status: 'loading', file, peaks: null, error: null, recording: null });
  try {
    const found = new Map<string, string>();
    const decoded = await soundtrack(
      ref,
      (file) => decode(file, found),
      () => seq !== loadSeq,
    );
    if (seq !== loadSeq || !decoded) return;
    buffer = decoded;
    const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) =>
      decoded.getChannelData(i),
    );
    const peaks = computePeaks(channels, decoded.sampleRate);
    prints = found;
    const id = await recordingId(ref);
    if (seq !== loadSeq) return;
    useAudio.setState({
      status: 'ready',
      peaks,
      recording: { id, name: ref.name, durationMs: peaks.durationMs },
    });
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

export interface PlaybackRange {
  startMs: number;
  endMs: number;
  loop: boolean;
}

/**
 * Starts playback at a show time. Uses the audio clock when music is loaded,
 * otherwise the performance clock. An optional excerpt is in show time.
 */
/** Silent keeps time without the loaded music, for a show that the music does not belong to. */
export function startClock(showMs: number, range?: PlaybackRange, silent = false): Clock {
  if (range && !(range.startMs <= showMs && showMs < range.endMs))
    throw Error('Start playback inside the selected interval.');
  const offsetMs = useEditor.getState().show.audio?.offsetMs ?? 0;
  const music = !silent && useAudio.getState().status === 'ready' ? buffer : null;
  const c = music ? context() : null;
  const time = () => (c ? c.currentTime * 1000 : performance.now());
  if (c) {
    void c.resume();
    stopSource();
  }
  const t0 = time();
  // Web Audio can repeat a complete excerpt without waiting for a paint.
  // If the excerpt includes silence beyond the file, schedule each pass separately.
  const nativeLoop =
    range?.loop && music && range.startMs + offsetMs >= 0 && range.endMs + offsetMs <= music.duration * 1000;
  let owned: AudioBufferSourceNode | null = null;
  let stopped = false;
  function stop() {
    stopped = true;
    if (source === owned) stopSource();
  }
  function schedule(ms: number, now: number) {
    if (!music || !c || stopped || source !== owned) return;
    stopSource();
    owned = null;
    const start = audioStartFor(ms, offsetMs, music.duration * 1000);
    if (!start || (range && range.endMs + offsetMs <= 0)) return;
    const s = c.createBufferSource();
    s.buffer = music;
    s.connect(gain!);
    if (nativeLoop && range) {
      s.loop = true;
      s.loopStart = (range.startMs + offsetMs) / 1000;
      s.loopEnd = (range.endMs + offsetMs) / 1000;
    }
    s.start(now + start.delaySec, start.offsetSec);
    if (range && !nativeLoop) s.stop(now + (range.endMs - ms) / 1000);
    source = owned = s;
  }
  schedule(showMs, t0 / 1000);
  let pass = 0;
  function now() {
    const sample = time();
    const ms = showMs + (sample - t0);
    if (!range || ms < range.endMs) return ms;
    if (!range.loop) return range.endMs;
    const length = range.endMs - range.startMs;
    const next = Math.floor((ms - range.startMs) / length);
    const position = range.startMs + ((ms - range.startMs) % length);
    if (!nativeLoop && next !== pass) schedule(position, sample / 1000);
    pass = next;
    return position;
  }
  return { now, stop };
}

/** Keeps the loaded music in step with the show's audio reference. Returns a stop function. */
export function startAudioWatch(): () => void {
  void load(useEditor.getState().show.audio);
  const unsub = useEditor.subscribe((s, prev) => {
    const now = s.show.audio,
      was = prev.show.audio;
    if (now?.file !== was?.file || now?.segments !== was?.segments || s.sessionId !== prev.sessionId)
      void load(now);
  });
  return () => {
    unsub();
    stopSource();
  };
}
