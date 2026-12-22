import type { Clip, DrillSet, FieldPoint, Group, Performer, Section, Show, Track } from './model';
import { SCHEMA_VERSION } from './model';
import { paramsFor } from './effects';

/**
 * "Night Lights": a sample 48-measure field show with 40 performers,
 * three tempos and eight drill sets. Used for first launch and in tests.
 * All names and drill are invented.
 */

const SECTIONS: (Section & { prefix: string; count: number; leds: number; profile: string })[] = [
  { id: 'brass', name: 'Brass', color: '#f2a93b', prefix: 'B', count: 16, leds: 48, profile: 'Bell ring' },
  { id: 'ww', name: 'Woodwinds', color: '#5aa9ff', prefix: 'W', count: 8, leds: 30, profile: 'Lyre strip' },
  { id: 'battery', name: 'Battery', color: '#ff6b6b', prefix: 'D', count: 8, leds: 36, profile: 'Drum hoop' },
  { id: 'guard', name: 'Color Guard', color: '#b98cff', prefix: 'G', count: 8, leds: 90, profile: 'Flag pole' },
];

function buildPerformers(): Performer[] {
  const out: Performer[] = [];
  for (const s of SECTIONS) {
    for (let k = 1; k <= s.count; k++) {
      const prop = out.length + 1;
      // Props 39 and 40 deliberately have no profile so the show check has something to report.
      out.push({
        id: `${s.prefix}${k}`,
        label: `${s.prefix}${k}`,
        sectionId: s.id,
        propId: prop,
        profileId: prop <= 38 ? `prof_${s.id}` : null,
      });
    }
  }
  return out;
}

function formation(k: number, performers: Performer[]): Record<string, FieldPoint> {
  const P: Record<string, FieldPoint> = {};
  const ids = (sec: string) => performers.filter((p) => p.sectionId === sec).map((p) => p.id);
  const B = ids('brass'),
    W = ids('ww'),
    D = ids('battery'),
    G = ids('guard'),
    ALL = performers.map((p) => p.id);
  const line = (a: string[], x1: number, y1: number, x2: number, y2: number) =>
    a.forEach((id, j) => {
      const t = a.length > 1 ? j / (a.length - 1) : 0.5;
      P[id] = { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
    });
  const arc = (a: string[], cx: number, cy: number, r: number, a1: number, a2: number, sx = 1) =>
    a.forEach((id, j) => {
      const t = a.length > 1 ? j / (a.length - 1) : 0.5;
      const an = ((a1 + (a2 - a1) * t) * Math.PI) / 180;
      P[id] = { x: cx + r * Math.cos(an) * sx, y: cy + r * Math.sin(an) };
    });
  const grid = (a: string[], cx: number, cy: number, cols: number, dx: number, dy: number) => {
    const rows = Math.ceil(a.length / cols);
    a.forEach((id, j) => {
      const c = j % cols,
        r = Math.floor(j / cols);
      P[id] = { x: cx + (c - (cols - 1) / 2) * dx, y: cy - (r - (rows - 1) / 2) * dy };
    });
  };
  switch (k) {
    case 0:
      grid(B, 50, 34, 8, 2.5, 2.5);
      grid(W, 50, 28.5, 8, 2.5, 2.5);
      grid(D, 50, 24, 8, 2.5, 2.5);
      line(G, 31, 15, 69, 15);
      break;
    case 1:
      arc(B, 50, 12, 20, 22, 158);
      arc(W, 50, 12, 13, 35, 145);
      line(D, 43, 11, 57, 11);
      grid(G.slice(0, 4), 22, 22, 2, 3, 3);
      grid(G.slice(4), 78, 22, 2, 3, 3);
      break;
    case 2:
      line(B.slice(0, 8), 28, 39, 46, 17);
      line(B.slice(8), 72, 39, 54, 17);
      line(W, 39, 44, 61, 44);
      grid(D, 50, 10, 4, 2.5, 2.5);
      line(G, 22, 6, 78, 6);
      break;
    case 3:
      arc([...B, ...W, ...D], 50, 27, 15, 90, 90 + 360 - 360 / 32, 1.25);
      arc(G, 50, 27, 5, 0, 315, 1.2);
      break;
    case 4:
      line([...G.slice(0, 4), ...B, ...W, ...D, ...G.slice(4)], 19, 14, 81, 14);
      break;
    case 5:
      ALL.forEach((id, j) => {
        const a = j * 0.5,
          r = 3 + j * 0.42;
        P[id] = { x: 50 + r * Math.cos(a) * 1.3, y: 27 + r * Math.sin(a) * 0.9 };
      });
      break;
    case 6:
      grid(B, 50, 31, 4, 3, 3);
      grid(W, 24, 30, 2, 3, 3);
      grid(D, 50, 42, 4, 2.5, 2.5);
      grid(G, 76, 22, 2, 3.5, 3.5);
      break;
    case 7: {
      line(
        ALL.filter((_, j) => j % 2 === 0),
        27,
        45,
        73,
        8,
      );
      line(
        ALL.filter((_, j) => j % 2 === 1),
        27,
        8,
        73,
        45,
      );
      break;
    }
  }
  return P;
}

export function sampleShow(): Show {
  const performers = buildPerformers();
  const groups: Group[] = [
    { id: 'all', name: 'Full Band', color: '#3ecf8e', performerIds: performers.map((p) => p.id) },
    ...SECTIONS.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      performerIds: performers.filter((p) => p.sectionId === s.id).map((p) => p.id),
    })),
  ];
  const setPlan = [
    { beat: 0, form: 0 },
    { beat: 16, form: 1 },
    { beat: 32, form: 2 },
    { beat: 64, form: 3 },
    { beat: 96, form: 7 },
    { beat: 128, form: 5 },
    { beat: 160, form: 6 },
    { beat: 184, form: 4 },
  ];
  const drill: DrillSet[] = setPlan.map((s, i) => ({
    id: `set_${i + 1}`,
    label: `Set ${i + 1}`,
    beat: s.beat,
    moveCounts: i === 0 ? 0 : Math.min(16, s.beat - setPlan[i - 1]!.beat),
    positions: formation(s.form, performers),
  }));
  const tracks: Track[] = [
    { id: 'hits', name: 'Hits', groupId: 'all', mute: false, solo: false, lock: false },
    { id: 'brass', name: 'Brass', groupId: 'brass', mute: false, solo: false, lock: false },
    { id: 'ww', name: 'Woodwinds', groupId: 'ww', mute: false, solo: false, lock: false },
    { id: 'battery', name: 'Battery', groupId: 'battery', mute: false, solo: false, lock: false },
    { id: 'guard', name: 'Guard', groupId: 'guard', mute: false, solo: false, lock: false },
    { id: 'washes', name: 'Field washes', groupId: 'all', mute: false, solo: false, lock: true },
  ];
  const C = (
    id: string,
    trackId: string,
    effect: string,
    start: number,
    length: number,
    p: Clip['params'] = {},
  ): Clip => ({ id, trackId, effect, start, length, params: paramsFor(effect, p) });
  const clips: Clip[] = [
    C('a1', 'washes', 'fieldWipe', 0, 16, { color: '#f2a93b', color2: '#13235b', direction: 'lr' }),
    C('a2', 'washes', 'solid', 16, 16, { color: '#13235b' }),
    C('a3', 'brass', 'chase', 8, 24, { color: '#f2a93b', speed: 1.5, width: 0.25 }),
    C('a4', 'battery', 'beatPulse', 0, 32, { color: '#ffffff' }),
    C('a5', 'hits', 'flash', 31, 1),
    C('b1', 'washes', 'rainbow', 32, 32, { speed: 1 }),
    C('b2', 'guard', 'sparkle', 40, 24, { color: '#c9b8ff' }),
    C('b3', 'brass', 'solid', 48, 8, { color: '#f2a93b' }),
    C('b4', 'hits', 'flash', 63, 1),
    C('c1', 'washes', 'breathe', 64, 32, { color: '#ff8a3d', speed: 0.5 }),
    C('c2', 'ww', 'wipe', 72, 16, { color: '#7fd3ff' }),
    C('c3', 'guard', 'breathe', 64, 32, { color: '#6f7cff', speed: 0.75 }),
    C('d1', 'washes', 'energy', 96, 16, { color: '#3ecfcf', color2: '#13235b', speed: 1 }),
    C('d4', 'ww', 'solid', 100, 12, { color: '#3ecfcf' }),
    C('d2', 'brass', 'fire', 112, 16),
    C('d3', 'hits', 'strobe', 126, 2, { color: '#ffffff', speed: 2 }),
    C('e1', 'washes', 'fieldWipe', 128, 16, { color: '#ff3b6b', color2: '#13235b', direction: 'rl' }),
    C('e6', 'washes', 'solid', 144, 16, { color: '#13235b' }),
    C('e2', 'brass', 'chase', 136, 16, { color: '#f2a93b', speed: 2, width: 0.3 }),
    C('e4', 'brass', 'solid', 148, 8, { color: '#ffffff' }),
    C('e3', 'battery', 'beatPulse', 128, 32, { color: '#ff3b3b' }),
    C('e5', 'guard', 'sparkle', 144, 16, { color: '#ffffff' }),
    C('f1', 'washes', 'rainbow', 160, 24, { speed: 2 }),
    C('f2', 'ww', 'chase', 160, 16, { color: '#7fd3ff', speed: 2, width: 0.2, reverse: true }),
    C('f3', 'hits', 'flash', 184, 1),
    C('f4', 'washes', 'solid', 185, 7, { color: '#ffffff' }),
  ];
  const marks = ['A', 'B', 'C', 'D', 'E', 'F'].map((l, i) => ({ id: `mark_${l}`, label: l, beat: i * 32 }));
  return {
    schemaVersion: SCHEMA_VERSION,
    name: 'Night Lights',
    subtitle: 'Sample field show',
    lengthBeats: 192,
    tempo: [
      { startBeat: 0, bpm: 144, beatsPerMeasure: 4 },
      { startBeat: 64, bpm: 92, beatsPerMeasure: 4 },
      { startBeat: 128, bpm: 168, beatsPerMeasure: 4 },
    ],
    marks,
    cues: { A: 'mark_A', B: 'mark_C', C: 'mark_E', D: null },
    profiles: SECTIONS.map((s) => ({
      id: `prof_${s.id}`,
      name: s.profile,
      ledCount: s.leds,
      ledType: 0,
      colorOrder: 0,
      brightnessCap: 255,
    })),
    plans: [],
    sections: SECTIONS.map(({ id, name, color }) => ({ id, name, color })),
    performers,
    groups,
    drill,
    tracks,
    clips,
    audio: null,
  };
}
