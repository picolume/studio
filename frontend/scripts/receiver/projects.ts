// Test-only v5 projects. No design or reference effect is registered in Studio.
import { presetKeys } from '../../src/core/animation';
import { paramsFor } from '../../src/core/effects';
import type { Clip, Show, StripSegment } from '../../src/core/model';
import { starter } from '../../src/core/studio';

function project() {
  const show = starter('2026 compatibility study', 18, 1, 60, 1090.773);
  show.profiles[0]!.brightnessCap = 200;
  show.marks = [0, 198, 310, 474].map((beat, i) => ({ id: 'm' + i, beat, label: 'Cue ' + (i + 1) }));
  show.cues = { A: 'm0', B: 'm1', C: 'm2', D: 'm3' };
  return show;
}

function solid(name: string, leds: number, color = '#000000'): StripSegment {
  return { name, leds, effect: 'solid', params: { color } };
}

function step(id: string, start: number, end: number, segments: StripSegment[]): Clip {
  return { id, trackId: 's0', start, length: end - start, effect: 'segments', params: {}, segments };
}

export function hit() {
  const show = project();
  const palette = ['#5AFF00', '#7800DC', '#BE37FF', '#FFFFFF', '#00FF28'];
  show.clips = [
    step('hit', 310, 315, [
      solid('Up', 33, '#00FF00'),
      solid('Return', 17, '#00FF00'),
      solid('Back', 27),
      ...[5, 7, 7, 7, 7, 7, 7, 7, 7, 1].map((n, i) => solid('Band ' + (i + 1), n, palette[i % 5]!)),
      solid('Routing', 5),
      solid('Eye', 20, '#7800DC'),
    ]),
  ];
  return show;
}

function meteor(name: string, leds: number, speed: number, width: number, reverse = false): StripSegment {
  const color = name === 'Shield' ? '#FFFFFF' : '#00FF00';
  return { name, leds, effect: 'meteor', params: paramsFor('meteor', { color, speed, width, reverse }) };
}

// Deliberately simple native substitutes. Speeds are multiples of 1/50 Hz.
function motion(leg: number, shield: number, eye: number): StripSegment[] {
  return [
    leg ? meteor('Up', 33, leg, 0.22) : solid('Up', 33, '#00C800'),
    leg ? meteor('Return', 17, leg, 0.24, true) : solid('Return', 17, '#00C800'),
    solid('Back', 27),
    meteor('Shield', 62, shield, 0.17),
    solid('Routing', 5),
    { name: 'Eye', leds: 20, effect: 'breathe', params: { color: '#7800DC', speed: eye } },
  ];
}

export function minute({ accent, overlap }: { accent?: 'seven' | 'whole'; overlap?: boolean } = {}) {
  const show = hit();
  // Keep the outgoing hit active for the entire entry blend in the overlap probe.
  if (overlap) show.clips[0]!.length++;
  show.clips.push(
    step('climb', 275, 278.4, motion(0.3, 0.14, 0.9)),
    step('settle', 278.4, 285, motion(0, 0.14, 0.9)),
    step('fast', 285, 310, motion(0.86, 0.46, 2.5)),
    step('resume', 315, 335, motion(0, 0.24, 1.34)),
  );
  if (accent) {
    show.tracks.unshift({ ...show.tracks[0]!, id: 'accent', name: 'Practice accent' });
    const top = step('gold', 320, 320.3, [solid('Before', 82), solid('Gold', 7, '#FF8200'), solid('After', 75)]);
    top.trackId = 'accent';
    if (accent === 'whole') {
      delete top.segments;
      top.effect = 'solid';
      top.params = { color: '#FF8200' };
    }
    show.clips.push(top);
  }
  return show;
}

// Reserve six explicit ranges for each other scene and the post-show hold.
// These are budget placeholders, never a rendering of the rest of the season.
export function reservedScenes(start: number, end: number) {
  const edges = [
    0, 20, 45, 55, 70, 78, 84, 100, 120, 155, 170, 195, 203, 220, 245, 265, 275, 285, 310, 315, 335, 340, 345, 352,
    370, 385, 410, 440, 450, 465, 474, 483, 484, 490.773, 1090.773,
  ];
  return edges
    .slice(0, -1)
    .flatMap((t, i) => (t >= start && t < end ? [] : [step('reserve' + i, t, edges[i + 1]!, blank())]));
}

export function fullBudget(expand = false) {
  const show = minute({ accent: 'seven' });
  show.clips.push(...reservedScenes(275, 335));
  if (expand) {
    show.clips = show.clips.filter((clip) => clip.id !== 'resume');
    // Lower bound only. One six-range placement per step still omits the palette.
    for (let ms = 0; ms < 20000; ms += 70) {
      show.clips.push(step('tick' + ms, 315 + ms / 1000, 315 + Math.min(ms + 70, 20000) / 1000, blank()));
    }
  }
  return show;
}

function blank() {
  return [33, 17, 27, 62, 5, 20].map((n, i) => solid('Range ' + (i + 1), n));
}

export function colorDrift(): Show {
  const show = boundary(1, 0);
  const clip = show.clips[0]!;
  clip.keys = presetKeys(clip, 'Color drift');
  return show;
}

export function boundary(events: number, keys: number): Show {
  const show = project();
  // All clips are valid in isolation. Put one extra key in the last wire event.
  for (let i = 0; i < events; i++) {
    const clip: Clip = {
      id: 'c' + i,
      trackId: 's0',
      start: i,
      length: 1,
      effect: 'solid',
      params: { color: '#123456' },
    };
    if (keys) clip.keys = presetKeys(clip, i === 0 && keys > 2 * events ? 'Swell' : 'Steady');
    show.clips.push(clip);
  }
  return show;
}
