import { openingShow } from '../core/studio';
import { readShowFile } from '../core/openFile';
import { audioStartFor } from '../core/audio';
import { soundtrack } from '../core/soundtrack';
import { drillStateAt, sortedSets } from '../core/drill';
import { tempoMapOf } from '../core/tempo';
import { render, scenery, type Camera, type Lens } from '../ui/stadium';
import { sections, sectionAt } from './sections';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = document.querySelector('canvas')!,
  ctx = canvas.getContext('2d')!;
const field = document.createElement('canvas');
const seek = el<HTMLInputElement>('seek'),
  file = el<HTMLInputElement>('file');
const camera = el<HTMLSelectElement>('view'),
  rate = el<HTMLSelectElement>('rate');
const play = el<HTMLButtonElement>('play'),
  open = el<HTMLButtonElement>('open');
const muted = () => el('mute').ariaPressed === 'true';
const looping = () => el('loop').ariaPressed === 'true';
const time = (ms: number) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
let show = openingShow(),
  map = tempoMapOf(show.tempo),
  parts = sections(show),
  sets = sortedSets(show.drill);
let lens: Lens,
  position = 0,
  index = -1,
  frame = 0;
let audio: AudioContext | undefined, gain: GainNode | undefined, source: AudioBufferSourceNode | undefined;
let buffer: AudioBuffer | null = null;
let clock: (() => number) | undefined;

function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = Math.min(devicePixelRatio, 2);
  if (!w || !h) return;
  field.width = canvas.width = Math.round(w * d);
  field.height = canvas.height = Math.round(h * d);
  const bg = field.getContext('2d')!;
  bg.scale(d, d);
  ctx.scale(d, d);
  lens = { w, h, zoom: 1, dx: 0, dy: 0, grid: true, camera: camera.value as Camera };
  scenery(bg, lens);
  draw();
}
function draw() {
  if (!lens) return;
  ctx.drawImage(field, 0, 0, lens.w, lens.h);
  render(ctx, lens, show, position, el('labels').ariaPressed === 'true', [], false, true);
  seek.value = String(position);
  el('now').textContent = time(position);
  const beat = map.msToBeat(position),
    m = map.position(beat),
    state = drillStateAt(sets, beat);
  const set = sets[state.setIndex + (state.moving ? 1 : 0)];
  el('move').textContent = set ? (state.moving ? 'Moving to ' : '') + set.label : '';
  el('count').textContent = 'Bar ' + m.measure + ' · ' + Math.floor(m.count);
  const next = sectionAt(parts, position);
  if (next !== index) {
    index = next;
    const marks = el('marks');
    Array.from(marks.children).forEach((child, i) => child.setAttribute('aria-current', String(i === index)));
    const selected = marks.children[index] as HTMLElement;
    if (selected)
      marks.scrollLeft = selected.offsetLeft - marks.offsetLeft - (marks.clientWidth - selected.offsetWidth) / 2;
  }
}
function stop() {
  cancelAnimationFrame(frame);
  source?.stop();
  source?.disconnect();
  source = undefined;
  clock = undefined;
  play.textContent = 'Play';
}
function tick() {
  if (!clock) return;
  const now = clock();
  const part = parts[index] ?? parts[0]!;
  if (looping() && now >= part.end) {
    jump(part.start);
    return;
  }
  position = Math.min(now, Number(seek.max));
  draw();
  if (position >= Number(seek.max)) stop();
  else frame = requestAnimationFrame(tick);
}
function start() {
  if (position >= Number(seek.max)) position = 0;
  const speed = Number(rate.value),
    from = position;
  if (audio && buffer && gain) {
    const c = audio;
    void c.resume().catch(() => {
      stop();
      el('status').textContent = 'Audio playback was blocked. Press Play again.';
    });
    const t0 = c.currentTime;
    const startAt = audioStartFor(from, show.audio?.offsetMs ?? 0, buffer.duration * 1000);
    if (startAt) {
      source = c.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = speed;
      source.connect(gain);
      source.start(t0 + startAt.delaySec / speed, startAt.offsetSec);
    }
    clock = () => from + (c.currentTime - t0) * 1000 * speed;
  } else {
    const t0 = performance.now();
    clock = () => from + (performance.now() - t0) * speed;
  }
  play.textContent = 'Pause';
  draw();
  frame = requestAnimationFrame(tick);
}
function jump(ms: number) {
  const running = !!clock;
  stop();
  position = ms;
  draw();
  if (running && position < Number(seek.max)) start();
}
async function load(f?: File) {
  stop();
  play.disabled = open.disabled = true;
  el('status').textContent = 'Loading show…';
  try {
    const data = f ? await readShowFile(f) : null;
    if (data?.kind === 'legacy') throw Error('Open this project in Studio first and save the converted copy.');
    const next = data?.show ?? openingShow();
    const tracks = next.tracks.map((t) => ({ ...t, solo: false, mute: false }));
    const warnings: string[] = [];
    let decoded: AudioBuffer | null = null;
    if (next.audio) {
      try {
        if (!audio) {
          audio = new AudioContext();
          gain = audio.createGain();
          gain.gain.value = muted() ? 0 : 0.55;
          gain.connect(audio.destination);
        }
        decoded = await soundtrack(next.audio, async (name) => {
          const bytes = data
            ? await data.files.get(name)?.arrayBuffer()
            : Uint8Array.from(atob(el('score').textContent!), (c) => c.charCodeAt(0)).buffer;
          if (!bytes) throw Error('Music is missing.');
          return audio!.decodeAudioData(bytes);
        });
      } catch {
        warnings.push('Music unavailable. Playing the field preview silently.');
      }
    }
    show = { ...next, tracks };
    buffer = decoded;
    position = 0;
    index = -1;
    map = tempoMapOf(show.tempo);
    parts = sections(show);
    sets = sortedSets(show.drill);
    seek.max = String(map.beatToMs(show.lengthBeats));
    el('total').textContent = ' / ' + time(Number(seek.max));
    el('show').textContent = show.name;
    el('detail').textContent =
      show.performers.length +
      ' performers · ' +
      (data?.packed ? 'Lighting verified' : data ? 'Project preview' : 'Rehearsal player') +
      (buffer ? ' · Music ready' : '');
    el('loop').ariaPressed = 'false';
    el('marks').replaceChildren(
      ...parts.map((p) => {
        const b = document.createElement('button'),
          title = document.createElement('span'),
          at = document.createElement('small');
        b.className = 'cue';
        b.title = title.textContent = p.name;
        at.textContent = time(p.start);
        b.append(title, at);
        b.onclick = () => jump(p.start);
        return b;
      }),
    );
    el('status').textContent = warnings.join(' ');
    resize();
  } catch (e) {
    el('status').textContent = e instanceof Error ? e.message : String(e);
  } finally {
    play.disabled = open.disabled = false;
  }
}
play.onclick = () => (clock ? stop() : start());
rate.onchange = () => jump(position);
camera.onchange = resize;
seek.oninput = () => jump(Number(seek.value));
for (const id of ['loop', 'labels', 'mute']) {
  const b = el(id);
  b.onclick = () => {
    b.ariaPressed = String(b.ariaPressed !== 'true');
    if (gain) gain.gain.value = muted() ? 0 : 0.55;
    draw();
  };
}
open.onclick = () => file.click();
file.onchange = () => {
  const f = file.files?.[0];
  file.value = '';
  if (f) void load(f);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});
window.addEventListener('pagehide', stop);
document.addEventListener('keydown', (e) => {
  if (
    e.code === 'Space' &&
    !e.repeat &&
    !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement)
  ) {
    e.preventDefault();
    play.click();
  }
});
new ResizeObserver(resize).observe(canvas);
void load();
