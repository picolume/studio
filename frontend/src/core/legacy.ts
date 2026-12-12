import { z } from 'zod';
import type { Clip, CueSlot, Group, HardwareProfile, Performer, RehearsalMark, Show, Track } from './model';
import { CUE_SLOTS, SCHEMA_VERSION } from './model';
import { EFFECTS } from './effects';
import { parseIdRange } from './ids';

/**
 * Imports a project.json from the original Studio (v0.x).
 *
 * The original Studio has no tempo, so imported shows get a constant
 * 120 BPM 4/4 tempo map (one count = 500 ms). Every clip keeps its exact time.
 * The original has no performers either: each prop ID becomes a performer
 * named after its number.
 */

export const LEGACY_BPM = 120;
const MS_PER_BEAT = 60000 / LEGACY_BPM;
const GROUP_COLORS = ['#3ecf8e', '#f2a93b', '#5aa9ff', '#ff6b6b', '#b98cff', '#3ecfcf', '#ff8a3d', '#c9b8ff'];

const num = z.coerce.number().catch(0);
const legacySchema = z.object({
  name: z.string().catch('Imported show'),
  duration: z.coerce.number().positive().catch(60000),
  settings: z
    .object({
      profiles: z
        .array(
          z.object({
            id: z.string(),
            name: z.string().catch('Profile'),
            assignedIds: z.string().catch(''),
            ledCount: z.coerce.number().int().min(1).catch(164),
            ledType: num,
            colorOrder: num,
            brightnessCap: z.coerce.number().int().min(0).max(255).catch(255),
          }),
        )
        .catch([]),
      patch: z.record(z.string()).catch({}),
    })
    .catch({ profiles: [], patch: {} }),
  propGroups: z
    .array(z.object({ id: z.string(), name: z.string().catch('Group'), ids: z.string().catch('') }))
    .catch([]),
  tracks: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        label: z.string().catch('Track'),
        groupId: z.string().nullable().catch(null),
        clips: z
          .array(
            z.object({
              id: z.string().catch(''),
              type: z.string(),
              startTime: num,
              duration: num,
              bufferId: z.string().optional(),
              props: z.record(z.unknown()).catch({}),
            }),
          )
          .catch([]),
      }),
    )
    .catch([]),
  cues: z
    .array(
      z.object({ id: z.string(), timeMs: z.number().nullable().catch(null), enabled: z.boolean().catch(false) }),
    )
    .catch([]),
});

export interface LegacyImport {
  show: Show;
  /** Plain-language notes about what changed in translation. */
  notes: string[];
}

const toBeats = (ms: number) => Math.round((ms / MS_PER_BEAT) * 1000) / 1000;
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

export function importLegacyProject(json: string, audioNames: readonly string[] = []): LegacyImport {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('project.json is not valid JSON.');
  }
  const p = legacySchema.parse(raw);
  const notes: string[] = [
    `Imported with a steady tempo of ${LEGACY_BPM} BPM in 4/4. Set the real tempo map to edit in measures; clip times are unchanged.`,
  ];

  // Profiles, and which profile each prop uses (assignedIds in order, then patch overrides).
  const profiles: HardwareProfile[] = p.settings.profiles.map((pr) => ({
    id: pr.id,
    name: pr.name,
    ledCount: pr.ledCount,
    ledType: pr.ledType,
    colorOrder: pr.colorOrder,
    brightnessCap: pr.brightnessCap,
  }));
  const profileOf = new Map<number, string>();
  for (const pr of p.settings.profiles) for (const n of parseIdRange(pr.assignedIds)) profileOf.set(n, pr.id);
  for (const [k, v] of Object.entries(p.settings.patch)) {
    const n = Number(k);
    if (Number.isInteger(n) && profiles.some((x) => x.id === v)) profileOf.set(n, v);
  }

  // Performers: every prop that appears in a group or a profile.
  const propIds = new Set<number>(profileOf.keys());
  for (const g of p.propGroups) for (const n of parseIdRange(g.ids)) propIds.add(n);
  const performers: Performer[] = [...propIds]
    .sort((a, b) => a - b)
    .map((n) => ({
      id: `prop_${n}`,
      label: `#${n}`,
      sectionId: null,
      propId: n,
      profileId: profileOf.get(n) ?? null,
    }));

  const groups: Group[] = p.propGroups.map((g, i) => ({
    id: g.id,
    name: g.name,
    color: GROUP_COLORS[i % GROUP_COLORS.length]!,
    performerIds: parseIdRange(g.ids).map((n) => `prop_${n}`),
  }));

  const tracks: Track[] = [];
  const clips: Clip[] = [];
  let audio: Show['audio'] = null;
  let skippedUnknown = 0;
  for (const t of p.tracks) {
    if (t.type === 'audio') {
      const a = t.clips[0];
      if (a && !audio) {
        const entry = audioNames.find((n) => a.bufferId && n.includes(a.bufferId)) ?? '';
        audio = {
          file: entry,
          name: typeof a.props.name === 'string' ? a.props.name : 'Audio',
          offsetMs: a.startTime ? -a.startTime : 0,
        };
      }
      continue;
    }
    if (t.type !== 'led' || !t.groupId || !groups.some((g) => g.id === t.groupId)) continue;
    tracks.push({ id: t.id, name: t.label, groupId: t.groupId, mute: false, solo: false, lock: false });
    t.clips.forEach((c, i) => {
      if (!EFFECTS[c.type]) {
        skippedUnknown++;
        return;
      }
      if (!(c.duration > 0)) return;
      const pr = c.props;
      const params: Clip['params'] = {};
      const color = isHex(pr.color)
        ? pr.color
        : isHex(pr.colorA)
          ? pr.colorA
          : isHex(pr.colorStart)
            ? pr.colorStart
            : undefined;
      const color2 = isHex(pr.color2) ? pr.color2 : isHex(pr.colorB) ? pr.colorB : undefined;
      if (color) params.color = color;
      if (color2) params.color2 = color2;
      if (typeof pr.speed === 'number') params.speed = pr.speed;
      if (typeof pr.width === 'number') params.width = pr.width;
      if (typeof pr.reverse === 'boolean') params.reverse = pr.reverse;
      clips.push({
        id: c.id || `${t.id}_c${i}`,
        trackId: t.id,
        effect: c.type,
        start: toBeats(c.startTime),
        length: toBeats(c.duration),
        params: { ...EFFECTS[c.type]!.defaults, ...params },
      });
    });
  }
  if (p.tracks.filter((t) => t.type === 'audio').reduce((n, t) => n + t.clips.length, 0) > 1)
    notes.push(
      'PicoLume Studio imported only the first music clip. Mix additional audio into a single soundtrack before importing.',
    );
  if (skippedUnknown)
    notes.push(
      `PicoLume Studio left out ${skippedUnknown} clip${skippedUnknown > 1 ? 's' : ''} with unsupported effects.`,
    );
  if (tracks.length > 1) {
    notes.push(
      'Where tracks overlap, the higher track wins. In the original Studio a higher track also blacked out lower tracks during its gaps; now lower tracks show through. Check layered sections.',
    );
  }
  if (audio && !audio.file)
    notes.push('The audio file could not be matched inside the project and needs to be added again.');

  const marks: RehearsalMark[] = [];
  const cues = { A: null, B: null, C: null, D: null } as Record<CueSlot, string | null>;
  for (const c of p.cues) {
    if (!c.enabled || c.timeMs == null || !(CUE_SLOTS as readonly string[]).includes(c.id)) continue;
    const slot = c.id as CueSlot;
    const id = `mark_cue_${slot}`;
    marks.push({ id, label: `Cue ${slot}`, beat: toBeats(c.timeMs) });
    cues[slot] = id;
  }
  marks.sort((a, b) => a.beat - b.beat);

  const show: Show = {
    schemaVersion: SCHEMA_VERSION,
    name: p.name,
    subtitle: 'Imported from the original Studio',
    lengthBeats: toBeats(p.duration),
    tempo: [{ startBeat: 0, bpm: LEGACY_BPM, beatsPerMeasure: 4 }],
    marks,
    cues,
    profiles,
    sections: [],
    performers,
    groups,
    drill: [],
    tracks,
    clips,
    audio,
  };
  return { show, notes };
}
