import { SCHEMA_VERSION, type Show, type FieldPoint } from './model';
import { paramsFor } from './effects';
import { newId } from './ids';
import { positionAt } from './drill';
import { addGroup } from './roster';
import { templateSteps } from './sequenceStart';
import { sequenceClips } from './sequences';

import { routes, profileSteps } from './props';
import { presetKeys } from './animation';

export function designerShow() {
  const show = openingShow();
  show.name = 'Prism Wings';
  const parts = [
    { name: 'Left wing', leds: 72 },
    { name: 'Center', leds: 20 },
    { name: 'Right wing', leds: 72 },
  ];
  show.profiles[0]!.design = { points: routes.Wings, parts };
  const steps = profileSteps(parts);
  steps.forEach((s, i) =>
    s.segments!.forEach((part, j) => {
      if (i === 1 && j === 2) part.params.reverse = true;
      part.keys = presetKeys(
        { ...part, length: s.length },
        i === 1 ? 'Accelerate' : i === 2 ? 'Swell' : j === 1 ? 'Fade in' : 'Color drift',
      );
    }),
  );
  show.sequences = [{ id: 'prism', name: 'Prism flight', steps }];
  show.clips = [...sequenceClips(steps, show.tracks[0]!.id, 0, 2), ...show.clips.filter((c) => c.start >= 16)];
  return show;
}

export function staffShow() {
  const show = openingShow();
  show.name = 'Staff Lights';
  const steps = templateSteps(show.profiles[0]!.ledCount, 3);
  show.sequences = [{ id: 'staff', name: 'Three-part mix', steps }];
  show.clips = [...sequenceClips(steps, show.tracks[0]!.id, 0, 2), ...show.clips.filter((c) => c.start >= 16)];
  return show;
}

export const shapes = ['Wings', 'Ripple', 'Rings', 'Chevron', 'Block', 'Helix'] as const;
export type Shape = (typeof shapes)[number];
const tau = Math.PI * 2;
// Distribute each section along a separate path. Stable indices preserve identity between sets.
export function formation(shape: Shape, section: number, sections: number, i: number, count: number): FieldPoint {
  const u = count > 1 ? i / (count - 1) : 0.5,
    a = (tau * i) / count;
  const v = sections > 1 ? section / (sections - 1) : 0.5;
  const x = 7 + 86 * u;
  switch (shape) {
    case 'Wings': {
      const side = i % 2 ? 1 : -1;
      const p = Math.floor(i / 2) / Math.max(1, Math.ceil(count / 2) - 1);
      return {
        x: 50 + side * (1.6 + p * (42 - 14 * v)),
        y: 10.5 + v * 25 + 8 * Math.sin(Math.PI * (p * 1.58 - 0.22)) + p * 4,
      };
    }
    case 'Ripple':
      return { x, y: 11 + v * 30 + 8 * Math.sin(tau * (u * 1.48 + v * 0.31)) };
    case 'Rings':
      return { x: 50 + (12 + v * 32) * Math.cos(a), y: 26 + (6 + v * 16) * Math.sin(a) };
    case 'Chevron':
      return { x, y: 5 + v * 27 + 17 * Math.abs(2 * u - 1) };
    case 'Block':
      return { x: 16 + 68 * u, y: 8 + 36 * v };
    case 'Helix':
      return { x, y: 26 + 19 * Math.sin(tau * (u + v * 0.8)) };
  }
}
export function positionsFor(show: Show, shape: Shape | 'Snapshot', beat: number) {
  const positions: Record<string, FieldPoint> = {};
  const sections = Array.from(new Set(show.performers.map((p) => p.sectionId)));
  sections.forEach((id, section) => {
    const people = show.performers.filter((p) => p.sectionId === id);
    people.forEach((p, i) => {
      positions[p.id] =
        shape === 'Snapshot'
          ? positionAt(show, p.id, beat)
          : formation(shape, section, sections.length, i, people.length);
    });
  });
  return positions;
}
export function placeSet(show: Show, beat: number, shape: Shape | 'Snapshot') {
  const existing = show.drill.find((d) => Math.abs(d.beat - beat) < 0.001);
  const positions = positionsFor(show, shape, beat);
  if (existing) {
    existing.positions = positions;
    existing.label = shape;
    return existing;
  }
  const set = { id: newId('set'), beat, label: shape, positions, moveCounts: Math.min(8, beat) };
  show.drill.push(set);
  show.drill.sort((a, b) => a.beat - b.beat);
  return set;
}
export const colors = ['#af80ff', '#38ceff', '#fe79bc', '#ffad54', '#53e6c0'];
export const defaultProps = 18;

// Keep a single base track. Each triangle is also a target for optional overlays.
function arrangeTrios(show: Show) {
  const set = show.drill[0]!;
  set.label = 'Trios';
  show.sections[0]!.name = show.groups[0]!.name = show.tracks[0]!.name = 'All props';
  const heights = [22, 31, 38, 38, 31, 22];
  heights.forEach((y, i) => {
    const trio = show.performers.slice(i * 3, i * 3 + 3);
    const center = 15 + 14 * i;
    trio.forEach((p, j) => {
      p.label = 'P' + String(p.propId).padStart(2, '0');
      set.positions[p.id] = { x: center + (j - 1) * 1.9, y: y + (j === 1 ? -3.5 : 0) };
    });
    addGroup(
      show,
      'trio' + (i + 1),
      'Trio ' + (i + 1),
      trio.map((p) => p.id),
    );
  });
}

export function starter(name: string, count: number, sections: number, bpm: number, beats: number): Show {
  const show: Show = {
    name,
    subtitle: '',
    schemaVersion: SCHEMA_VERSION,
    lengthBeats: beats,
    tempo: [{ startBeat: 0, bpm, beatsPerMeasure: 4 }],
    profiles: [
      { id: 'std', name: 'Standard strip', ledCount: 164, brightnessCap: 255, ledType: 0, colorOrder: 0 },
    ],
    plans: [],
    sections: [],
    performers: [],
    groups: [],
    tracks: [],
    drill: [],
    clips: [],
    marks: [{ id: 'intro', label: 'Intro', beat: 0 }],
    cues: { A: 'intro', B: null, C: null, D: null },
    audio: null,
  };
  for (let j = 0; j < Math.min(sections, count); j++) {
    const id = 's' + j,
      color = colors[j % colors.length]!,
      name = 'Section ' + (j + 1);
    show.sections.push({ id, color, name });
    const performerIds: string[] = [];
    for (let i = 0; i < Math.floor(count / sections) + (j < count % sections ? 1 : 0); i++) {
      const label = String.fromCharCode(65 + j) + (i + 1);
      show.performers.push({
        id: label,
        label,
        profileId: 'std',
        sectionId: id,
        propId: show.performers.length + 1,
      });
      performerIds.push(label);
    }
    show.groups.push({ id, name, color, performerIds });
    show.tracks.push({ id, name, groupId: id, solo: false, lock: false, mute: false });
  }
  placeSet(show, 0, 'Block');
  if (count === defaultProps && sections === 1) arrangeTrios(show);
  return show;
}

export const fieldFile = 'audio/FieldLights.wav';

export function lightCheck() {
  const show = starter('18-prop light check', 18, 1, 60, 24);
  show.subtitle = 'Red, green, blue. Then one second per prop, in ID order.';
  show.profiles[0]!.brightnessCap = 64;
  const all = show.tracks[0]!;
  all.name = 'Color check';
  const solid = (trackId: string, start: number, color: string) =>
    show.clips.push({
      trackId,
      id: 'check' + start,
      start,
      length: 1,
      effect: 'solid',
      params: paramsFor('solid', { color }),
    });
  ['#ff0000', '#00ff00', '#0000ff'].forEach((color, i) => solid(all.id, i, color));
  show.performers.forEach((p, i) => {
    const id = 'prop' + p.propId,
      name = 'Prop #' + p.propId;
    show.groups.push({ id, name, performerIds: [p.id], color: '#62cdff' });
    show.tracks.push({ ...all, id, name, groupId: id });
    solid(id, 4 + i, '#ffffff');
  });
  show.marks = ['RGB', 'Props 1–6', 'Props 7–12', 'Props 13–18'].map((label, i) => ({
    label,
    id: 'm' + i,
    beat: [0, 4, 10, 16][i]!,
  }));
  show.cues = { A: 'm0', B: 'm1', C: 'm2', D: 'm3' };
  return show;
}

// Mirror the left three trios across midfield. Move each triangle as a unit.
function fieldLightsDrill(show: Show) {
  const opening = show.drill[0]!.positions;
  function move(beat: number, counts: number, label: string, left: [FieldPoint, FieldPoint, FieldPoint]) {
    const positions: Record<string, FieldPoint> = {};
    show.performers.forEach((p, i) => {
      const trio = Math.floor(i / 3);
      const center = left[Math.min(trio, 5 - trio)]!;
      const home = opening[p.id]!;
      const centerX = opening[show.performers[trio * 3 + 1]!.id]!.x;
      const backY = opening[show.performers[trio * 3]!.id]!.y;
      positions[p.id] = {
        x: (trio < 3 ? center.x : 100 - center.x) + (home.x - centerX),
        y: center.y + (home.y - backY),
      };
    });
    show.drill.push({ id: newId('set'), label, beat, moveCounts: counts, positions });
  }
  move(16, 14, 'Line', [
    { x: 14, y: 30 },
    { x: 28, y: 30 },
    { x: 42, y: 30 },
  ]);
  move(32, 14, 'Chevron', [
    { x: 17, y: 35 },
    { x: 30, y: 28 },
    { x: 43, y: 21 },
  ]);
  move(48, 12, 'Wave', [
    { x: 20, y: 29 },
    { x: 32, y: 23 },
    { x: 44, y: 29 },
  ]);
  show.drill.push({
    id: newId('set'),
    label: 'Home',
    beat: 60,
    moveCounts: 12,
    positions: structuredClone(opening),
  });
}

export function openingShow() {
  const show = starter('Field Lights', defaultProps, 1, 120, 64);
  show.audio = { name: 'Field Lights.wav', file: fieldFile, offsetMs: 0 };
  fieldLightsDrill(show);
  const trackId = show.tracks[0]!.id;
  show.clips = [
    { effect: 'rainbow', start: 0, length: 16, params: paramsFor('rainbow') },
    { effect: 'prism', start: 16, length: 16, params: paramsFor('prism', { direction: 'lr' }) },
    { effect: 'fieldWipe', start: 32, length: 8, params: paramsFor('fieldWipe', { direction: 'co' }) },
    { effect: 'chase', start: 40, length: 8, params: paramsFor('chase', { color: '#ffad54', speed: 1 }) },
    { effect: 'energy', start: 48, length: 16, params: paramsFor('energy') },
  ].map((clip) => ({ ...clip, id: clip.effect, trackId }));
  show.marks = ['Intro', 'Spectrum', 'Sweep', 'Finale'].map((label, i) => ({ id: 'm' + i, label, beat: i * 16 }));
  show.cues = { A: 'm0', B: 'm1', C: 'm2', D: 'm3' };
  return show;
}

export const demoFile = 'audio/Afterglow.wav';
export function afterglow() {
  const s = starter('Afterglow', 120, 5, 120, 96);
  s.audio = { name: 'Afterglow.wav', file: demoFile, offsetMs: 0 };
  s.marks = ['Prelude', 'Bloom', 'Orbit', 'Finale'].map((label, i) => ({ label, id: 'm' + i, beat: i * 24 }));
  s.cues = { A: 'm0', B: 'm1', C: 'm2', D: 'm3' };
  const names = ['Color Guard', 'Brass', 'Woodwinds', 'Battery', 'Front Ensemble'];
  names.forEach((name, i) => {
    s.groups[i]!.name = s.sections[i]!.name = s.tracks[i]!.name = name;
  });
  (['Ripple', 'Wings', 'Rings', 'Helix', 'Chevron'] as const).forEach((shape, i) => placeSet(s, i * 22, shape));
  const score: [number, string, number?][][] = [
    [
      [0, 'breathe'],
      [16, 'sparkle'],
      [24, 'chase'],
      [40, 'solid', 2],
      [48, 'fieldWipe'],
      [64, 'meteor'],
      [72, 'energy'],
      [88, 'breathe'],
    ],
    [
      [0, 'wipe'],
      [8, 'solid'],
      [24, 'energy'],
      [36, 'chase'],
      [48, 'breathe'],
      [56, 'sparkle'],
      [72, 'solid'],
      [84, 'breathe', 0],
    ],
    [
      [4, 'sparkle'],
      [12, 'breathe'],
      [24, 'solid'],
      [32, 'meteor'],
      [40, 'chase'],
      [56, 'solid'],
      [72, 'fieldWipe'],
      [88, 'breathe'],
    ],
    [
      [0, 'beatPulse'],
      [8, 'chase'],
      [20, 'flash'],
      [24, 'solid'],
      [40, 'beatPulse'],
      [48, 'scanner'],
      [64, 'wipe'],
      [72, 'chase'],
      [88, 'breathe'],
    ],
    [
      [0, 'solid'],
      [16, 'wipe'],
      [24, 'prism'],
      [36, 'energy'],
      [48, 'solid'],
      [60, 'beatPulse'],
      [72, 'breathe'],
      [88, 'breathe'],
    ],
  ];
  score.forEach((row, j) =>
    row.forEach(([start, effect, c = j], i) => {
      const params = paramsFor(effect, {
        color: colors[c]!,
        color2: ['#6040ff', '#3084ff', '#7230ff', '#ff4135', '#16dfcf'][j]!,
      });
      if (j === 0 && start === 24) Object.assign(params, { width: 0.35, speed: 1.25 });
      s.clips.push({
        id: 'c' + j + '-' + i,
        trackId: 's' + j,
        effect,
        start,
        length: (row[i + 1]?.[0] ?? 96) - start,
        params,
      });
    }),
  );
  return s;
}
