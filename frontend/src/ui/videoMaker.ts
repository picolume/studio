import {
  AudioSample,
  AudioSampleSource,
  canEncodeAudio,
  canEncodeVideo,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
} from 'mediabunny';
import type { Show } from '../core/model';
import { tempoMapOf } from '../core/tempo';
import { captionAt, frameCount, musicBitrate, musicSlice, videoBitrate, type VideoPart } from '../core/video';
import type { VideoFile } from '../platform/backend';
import { render, scenery, type Camera, type Lens } from './stadium';

export interface VideoLook {
  camera: Camera;
  grid: boolean;
  labels: boolean;
  propGlow: boolean;
  caption: boolean;
}
export interface VideoJob {
  show: Show;
  part: VideoPart;
  look: VideoLook;
  width: number;
  height: number;
  fps: number;
  /** Null for a video without sound. */
  music: AudioBuffer | null;
}

/** Text and lines have fixed sizes, so every video is laid out at this size and then enlarged. */
const layout = { w: 1280, h: 720 };
type Canvas = HTMLCanvasElement | OffscreenCanvas;

/** Draws moments of a show as the field shows them, with every track the props will play. */
export function videoPainter(canvas: Canvas, show: Show, look: VideoLook) {
  const c = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
  const back = new OffscreenCanvas(canvas.width, canvas.height);
  const b = back.getContext('2d')! as unknown as CanvasRenderingContext2D;
  const scale = canvas.width / layout.w;
  const lens: Lens = { ...layout, zoom: 1, dx: 0, dy: 0, camera: look.camera, grid: look.grid };
  b.scale(scale, scale);
  scenery(b, lens);
  // Hiding and solo only change the editor. Props play every track, and so does the video.
  const every: Show = { ...show, tracks: show.tracks.map((t) => ({ ...t, mute: false, solo: false })) };
  const tm = tempoMapOf(show.tempo);
  return (ms: number) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(back, 0, 0);
    c.setTransform(scale, 0, 0, scale, 0, 0);
    render(c, lens, every, ms, look.labels, [], false, look.propGlow);
    if (!look.caption) return;
    const { section, count } = captionAt(show, tm, ms);
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.strokeStyle = '#080c18';
    c.lineWidth = 5;
    for (const [text, font, color, y] of [
      [section, '700 26px Inter Variable, sans-serif', '#fff', 44],
      [count, '500 17px Inter Variable, sans-serif', '#b9c6e8', section ? 70 : 40],
    ] as const) {
      c.font = font;
      c.fillStyle = color;
      c.strokeText(text, 28, y, layout.w - 56);
      c.fillText(text, 28, y, layout.w - 56);
    }
  };
}

// A bare number would mean a level of quality, and the file could be far larger than the window says.
const videoQuality = (width: number, height: number, fps: number) =>
  new Quality({ bitrate: videoBitrate(width, height, fps) });
const soundQuality = new Quality({ bitrate: musicBitrate });

/** Whether this computer can make the video. Browsers and some editions of Windows leave parts out. */
export async function videoSupport(width: number, height: number, fps: number) {
  if (typeof VideoEncoder === 'undefined' || typeof OffscreenCanvas === 'undefined')
    return { video: false, sound: false };
  const [video, sound] = await Promise.all([
    canEncodeVideo('avc', { width, height, quality: videoQuality(width, height, fps), frameRate: fps }),
    canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, quality: soundQuality }),
  ]);
  return { video, sound };
}

/** AAC encoders take these rates everywhere. Sound cards may run at others. */
async function commonRate(music: AudioBuffer) {
  if (music.sampleRate === 44100 || music.sampleRate === 48000) return music;
  const mix = new OfflineAudioContext(2, Math.ceil(music.duration * 48000), 48000);
  const source = mix.createBufferSource();
  source.buffer = music;
  source.connect(mix.destination);
  source.start();
  return mix.startRendering();
}

/** Lets clicks and painting through. Timers slow down in a window that is behind others, and this does not. */
const breathe = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(0);
  });

/**
 * Draws and encodes every frame in order, at its exact time, however long that takes. The file is
 * finished only when the whole video is in it. A stop or an error leaves nothing behind.
 */
export async function makeVideo(
  job: VideoJob,
  file: VideoFile,
  signal: AbortSignal,
  progress: (done: number, total: number, frame: Canvas) => void,
) {
  const { show, part, look, width, height, fps } = job;
  const canvas = new OffscreenCanvas(width, height);
  const total = frameCount(part, fps);
  let output: Output | null = null;
  try {
    const music = job.music && (await commonRate(job.music));
    const target = new WritableStream({
      write: (chunk: { data: Uint8Array<ArrayBuffer>; position: number }) =>
        file.write(chunk.position, chunk.data),
    });
    output = new Output({
      // The index goes first, so a shared video starts before all of it has arrived.
      format: new Mp4OutputFormat({ fastStart: 'reserve' }),
      target: new StreamTarget(target, { chunked: true, chunkSize: 2 ** 21 }),
    });
    output.setMetadataTags({ title: show.name });
    const video = new CanvasSource(canvas, { codec: 'avc', quality: videoQuality(width, height, fps) });
    output.addVideoTrack(video, { frameRate: fps, maximumPacketCount: total + 8 });
    let sound: AudioSampleSource | null = null;
    const rate = music?.sampleRate ?? 48000;
    const samples = Math.round((total / fps) * rate);
    if (music) {
      sound = new AudioSampleSource({ codec: 'aac', quality: soundQuality });
      output.addAudioTrack(sound, { maximumPacketCount: Math.ceil(samples / 1024) + 16 });
    }
    await output.start();
    const channels = music
      ? Array.from({ length: music.numberOfChannels }, (_, i) => music.getChannelData(i))
      : [];
    const from = Math.round(((part.startMs + (show.audio?.offsetMs ?? 0)) / 1000) * rate);
    const span = { from, to: from + samples, fade: Math.round(rate / 100) };
    let heard = 0;
    const paint = videoPainter(canvas, show, look);
    for (let i = 0; i < total; i++) {
      signal.throwIfAborted();
      // A second of music at a time keeps both tracks close together in the file.
      while (sound && heard < samples && heard / rate <= i / fps) {
        const length = Math.min(rate, samples - heard);
        const sample = new AudioSample({
          data: musicSlice(channels, from + heard, length, span),
          format: 'f32-planar',
          numberOfChannels: 2,
          sampleRate: rate,
          timestamp: heard / rate,
        });
        await sound.add(sample);
        sample.close();
        heard += length;
      }
      paint(part.startMs + (i * 1000) / fps);
      await video.add(i / fps, 1 / fps);
      progress(i + 1, total, canvas);
      if (i % 4 === 0) await breathe();
    }
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    await file.finish();
  } catch (e) {
    if (output && output.state !== 'finalized') await output.cancel().catch(() => {});
    await file.cancel().catch(() => {});
    throw e;
  }
}
