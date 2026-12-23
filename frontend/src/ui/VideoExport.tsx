import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Clapperboard, Square } from 'lucide-react';
import {
  frameCount,
  musicBitrate,
  videoBitrate,
  videoName,
  videoParts,
  videoRates,
  videoSizes,
} from '../core/video';
import { getBackend } from '../platform/backend';
import { loadedMusic, useAudio } from '../state/audio';
import { setPlaying } from '../state/commands';
import { useEditor } from '../state/store';
import { startVideo, stopVideo, useVideo, watchFrames, type VideoChoices } from '../state/video';
import { tint } from './kit';
import { time, useSpace } from './session';
import type { Camera } from './stadium';
import { makeVideo, videoPainter, videoSupport, type VideoLook } from './videoMaker';
import './video.css';

const cameras: [Camera, string][] = [
  ['Stadium', 'Stadium'],
  ['Overhead', 'Overhead'],
  ['Strips', 'LED strips'],
];
const megabytes = (bytes: number) =>
  bytes < 1e9 ? Math.max(1, Math.round(bytes / 1e6)) + ' MB' : (bytes / 1e9).toFixed(1) + ' GB';
/** Seconds left, in the words somebody would use. */
export const timeLeft = (seconds: number) =>
  seconds < 8
    ? 'A few seconds left'
    : seconds < 55
      ? `About ${Math.ceil(seconds / 5) * 5} seconds left`
      : seconds < 90
        ? 'About a minute left'
        : `About ${Math.round(seconds / 60)} minutes left`;

function Check({
  on,
  change,
  off,
  children,
}: {
  on: boolean;
  change: (on: boolean) => void;
  off?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={on} disabled={off} onChange={(e) => change(e.target.checked)} />
      {children}
    </label>
  );
}

export function VideoExport() {
  const show = useEditor((s) => s.committedShow);
  const loop = useEditor((s) => s.loop);
  const { choices, making, error, saved } = useVideo();
  const status = useAudio((s) => s.status);
  const space = useSpace.getState();
  const look: VideoLook = choices.look ?? {
    camera: space.camera,
    grid: space.grid,
    labels: space.labels,
    propGlow: space.propGlow,
    caption: false,
  };
  const choose = (change: Partial<VideoChoices>) =>
    useVideo.setState({ choices: { ...choices, ...change }, saved: '' });
  const see = (change: Partial<VideoLook>) => choose({ look: { ...look, ...change } });
  const parts = useMemo(() => videoParts(show, loop), [show, loop]);
  const [partId, setPart] = useState('show');
  const part = parts.find((p) => p.id === partId) ?? parts[0]!;
  const size = videoSizes.find((s) => s.name === choices.size)!;
  const { fps } = choices;
  const [at, scrub] = useState(() => useEditor.getState().playheadMs);
  const ms = Math.max(part.startMs, Math.min(part.endMs - 1, at));

  useEffect(() => setPlaying(false), []);
  const [able, setAble] = useState<{ video: boolean; sound: boolean } | null>(null);
  useEffect(() => {
    let current = true;
    setAble(null);
    videoSupport(size.width, size.height, fps)
      .catch(() => ({ video: false, sound: false }))
      .then((a) => current && setAble(a));
    return () => {
      current = false;
    };
  }, [size, fps]);

  const canvas = useRef<HTMLCanvasElement>(null);
  const { camera, grid, labels, propGlow, caption } = look;
  const paint = useRef<(ms: number) => void>(undefined);
  const latest = useRef(ms);
  latest.current = ms;
  useEffect(() => {
    if (making || typeof OffscreenCanvas === 'undefined') return;
    let current = true;
    paint.current = videoPainter(canvas.current!, show, { camera, grid, labels, propGlow, caption });
    paint.current(latest.current);
    // Text drawn before its typeface arrives would stay in the wrong one.
    void document.fonts?.load('700 26px "Inter Variable"').then(() => current && paint.current?.(latest.current));
    return () => {
      current = false;
    };
  }, [show, camera, grid, labels, propGlow, caption, !making]);
  useEffect(() => {
    if (!making) paint.current?.(ms);
  }, [ms]);
  useEffect(
    () =>
      watchFrames((frame) => {
        const cv = canvas.current,
          c = cv?.getContext('2d', { alpha: false });
        if (!c) return;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.drawImage(frame, 0, 0, cv!.width, cv!.height);
      }),
    [],
  );

  const seconds = frameCount(part, fps) / fps;
  const hasMusic = !!show.audio;
  const soundReady = hasMusic && status === 'ready' && able?.sound !== false;
  const withMusic = choices.music && soundReady;
  const bytes = (seconds * (videoBitrate(size.width, size.height, fps) + (withMusic ? musicBitrate : 0))) / 8;
  const waiting = hasMusic && choices.music && status === 'loading';
  function make() {
    const job = {
      show,
      part,
      look,
      width: size.width,
      height: size.height,
      fps,
      music: withMusic ? loadedMusic() : null,
    };
    void startVideo(job, () => getBackend().createVideo(videoName(show.name, part)), makeVideo);
  }
  const share = making ? making.done / making.total : 0;
  const spent = making ? (performance.now() - making.since) / 1000 : 0;

  return (
    <div className="videoExport">
      <div>
        <canvas ref={canvas} width={1280} height={720} role="img" aria-label="Picture from the video" />
        {!making && (
          <label className="videoMoment">
            <input
              type="range"
              aria-label="Moment to preview"
              min={part.startMs}
              max={part.endMs - 1}
              step="any"
              value={ms}
              style={tint(((ms - part.startMs) / (part.endMs - part.startMs)) * 100 + '%')}
              onChange={(e) => scrub(+e.target.value)}
            />
            <span className="num">{time(ms)}</span>
          </label>
        )}
        {making && (
          <div className="videoProgress">
            <progress max={1} value={share} aria-label="Video progress" />
            <div className="between">
              <span>
                <b>{Math.floor(share * 100)}%</b>
                {spent > 1.5 && share > 0.01 ? ' · ' + timeLeft((spent / share) * (1 - share)) : ''}
              </span>
              <button onClick={stopVideo}>
                <Square />
                Stop
              </button>
            </div>
            <p>Making {making.name}. Keep Studio open until it is done.</p>
          </div>
        )}
        {saved && !making && (
          <p className="ready inline" role="status">
            <CheckCircle2 />
            Saved {saved}
          </p>
        )}
        {error && (
          <p className="warning" role="alert">
            The video was not saved. {error}
          </p>
        )}
      </div>
      <fieldset disabled={!!making}>
        <label>
          Part of the show
          <select value={part.id} onChange={(e) => setPart(e.target.value)}>
            {parts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {time(p.endMs - p.startMs).slice(0, 5)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Camera
          <select value={camera} onChange={(e) => see({ camera: e.target.value as Camera })}>
            {cameras.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="two">
          <label>
            Size
            <select value={size.name} onChange={(e) => choose({ size: e.target.value as typeof size.name })}>
              {videoSizes.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Motion
            <select value={fps} onChange={(e) => choose({ fps: +e.target.value })}>
              {videoRates.map((r) => (
                <option key={r} value={r}>
                  {r === 30 ? 'Normal' : 'Smooth'}, {r} fps
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="videoChecks">
          <Check on={withMusic || waiting} off={!soundReady && !waiting} change={(music) => choose({ music })}>
            Music
          </Check>
          <Check on={caption} change={(caption) => see({ caption })}>
            Section and count
          </Check>
          <Check on={labels || camera === 'Strips'} off={camera === 'Strips'} change={(labels) => see({ labels })}>
            Performer labels
          </Check>
          <Check on={grid} off={camera === 'Strips'} change={(grid) => see({ grid })}>
            Field markings
          </Check>
          <Check on={propGlow} off={camera === 'Strips'} change={(propGlow) => see({ propGlow })}>
            Prop glow
          </Check>
        </div>
        {hasMusic && status === 'error' && (
          <p className="warning">The music could not be loaded, so the video will have no sound.</p>
        )}
        {hasMusic && able?.video && !able.sound && (
          <p className="warning">
            This computer cannot add music to a video. Try Studio for Windows, Chrome or Edge.
          </p>
        )}
        {able && !able.video ? (
          <p className="warning" role="alert">
            {size.name === '720p'
              ? 'This browser cannot make videos. Use Studio for Windows, Chrome or Edge.'
              : 'This computer cannot make a video this large. Choose a smaller size.'}
          </p>
        ) : (
          <p>
            An MP4 of up to {megabytes(bytes)}.{' '}
            {hasMusic ? 'Get permission before you post music that is not yours.' : ''}
          </p>
        )}
        <button className="primary" disabled={!able?.video || waiting || !!making} onClick={make}>
          <Clapperboard />
          {waiting ? 'Loading music…' : able ? 'Save video' : 'Getting ready…'}
        </button>
      </fieldset>
    </div>
  );
}
