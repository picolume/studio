import { z } from 'zod';
import type { Clip, CueSlot, Group, HardwareProfile, Performer, RehearsalMark, Show, Track } from './model';
import { CUE_SLOTS, SCHEMA_VERSION } from './model';
import { EFFECTS } from './effects';
import { parseIdRange } from './ids';
import { defaultPosition } from './drill';
import { showSchema } from './schema';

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
      patch: z.record(z.string(), z.string()).catch({}),
      fieldLayout: z.record(z.string(), z.object({ x: z.number().finite(), y: z.number().finite() })).catch({}),
    })
    .catch({ profiles: [], patch: {}, fieldLayout: {} }),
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
              props: z.record(z.string(), z.unknown()).catch({}),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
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

const toBeats = (ms: number) => Math.trunc(ms) / MS_PER_BEAT;
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

export function importLegacyProject(json: string, audioNames: readonly string[] = []): LegacyImport {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('project.json is not valid JSON.');
  }
  if (!raw || typeof raw !== 'object' || !('tracks' in raw) || !Array.isArray(raw.tracks))
    throw new Error('This file has no Studio tracks.');
  const p = legacySchema.parse(raw);
  const notes: string[] = [
    `Imported with a steady tempo of ${LEGACY_BPM} BPM in 4/4. Set the real tempo map to edit in measures. Lighting retains receiver timing.`,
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
    if (Number.isInteger(n) && n >= 1 && n <= 224 && profiles.some((x) => x.id === v)) profileOf.set(n, v);
  }

  // Original Studio assigns the default profile to the entire address space,
  // even for its 18-prop starter. Keep actual groups and explicit assignments.
  const propIds = new Set<number>();
  for (const g of p.propGroups) for (const n of parseIdRange(g.ids)) propIds.add(n);
  const grouped = propIds.size > 0;
  let legacyDefaultProfileId: string | undefined;
  for (const pr of p.settings.profiles) {
    const ids = parseIdRange(pr.assignedIds);
    if (grouped && ids.length === 224) {
      legacyDefaultProfileId = pr.id;
      continue;
    }
    for (const n of ids) propIds.add(n);
  }
  if (legacyDefaultProfileId)
    notes.push(
      'The original all-address profile still applies to unused prop IDs. Roster assignments take priority.',
    );
  for (const key of [...Object.keys(p.settings.patch), ...Object.keys(p.settings.fieldLayout)]) {
    const n = Number(key);
    if (Number.isInteger(n) && n >= 1 && n <= 224) propIds.add(n);
  }
  // Original Studio compiles unassigned props with the firmware defaults.
  if ([...propIds].some((n) => !profileOf.has(n))) {
    let id = 'legacy-default';
    while (profiles.some((p) => p.id === id)) id += '-';
    profiles.push({ id, name: 'Original default', ledCount: 164, ledType: 0, colorOrder: 0, brightnessCap: 255 });
    for (const n of propIds) if (!profileOf.has(n)) profileOf.set(n, id);
    notes.push('Props without a profile use the original 164-LED default. Check the roster before upload.');
  }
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
  const parts: NonNullable<NonNullable<Show['audio']>['segments']> = [];
  let missing = 0;
  let skippedUnknown = 0;
  for (const t of p.tracks) {
    if (t.type === 'audio') {
      for (const a of t.clips) {
        const entry =
          audioNames.find((n) => n === a.props.audioSrcPath) ??
          audioNames.find((n) => a.bufferId && n.replace(/\.[^/.]+$/, '') === 'audio/' + a.bufferId);
        if (!entry || a.duration <= 0) {
          missing++;
          continue;
        }
        const volume = typeof a.props.volume === 'number' ? Math.min(1, Math.max(0, a.props.volume)) : 1;
        parts.push({ file: entry, startMs: Math.max(0, a.startTime), durationMs: a.duration, volume });
        audio ??= { file: entry, name: typeof a.props.name === 'string' ? a.props.name : 'Audio', offsetMs: 0 };
      }
      continue;
    }
    if (t.type !== 'led' || !t.groupId || !groups.some((g) => g.id === t.groupId)) {
      if (t.clips.length) notes.push('Skipped unassigned track “' + t.label + '”.');
      continue;
    }
    tracks.push({ id: t.id, name: t.label, groupId: t.groupId, mute: false, solo: false, lock: false });
    t.clips.forEach((c, i) => {
      if (!Object.hasOwn(EFFECTS, c.type) || EFFECTS[c.type]!.kind === 'design') {
        skippedUnknown++;
        return;
      }
      if (c.duration < 1 || c.startTime < 0) {
        notes.push('Skipped an invalid clip on ' + t.label + '.');
        return;
      }
      const pr = c.props;
      // Match the original binary writer's fallbacks even when the new editor
      // offers different starting colors, speed and width for new clips.
      const alternate = c.type === 'alternate' && !isHex(pr.color2);
      const params: Clip['params'] = {
        color:
          alternate && isHex(pr.colorA)
            ? pr.colorA
            : isHex(pr.color)
              ? pr.color
              : isHex(pr.colorStart)
                ? pr.colorStart
                : '#ffffff',
        color2: isHex(pr.color2) ? pr.color2 : alternate && isHex(pr.colorB) ? pr.colorB : '#000000',
        speed: typeof pr.speed === 'number' && pr.speed > 0 ? pr.speed : 1,
        width: typeof pr.width === 'number' ? pr.width : 0,
      };
      if (c.type === 'meteor' && typeof pr.tailLen === 'number' && pr.tailLen > 0) params.width = pr.tailLen;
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
  if (audio) {
    const first = Math.min(...parts.map((p) => p.startMs));
    audio.offsetMs = -first;
    audio.segments = parts.map((part) => ({ ...part, startMs: part.startMs - first }));
    if (parts.length > 1) {
      audio.name = 'Imported mix (' + parts.length + ' clips)';
      notes.push('Music clips play together as one soundtrack. Replacing it replaces the entire mix.');
    }
  }
  if (missing) notes.push('Missing or invalid music clips skipped: ' + missing + '. Check the soundtrack.');
  if (skippedUnknown)
    notes.push(
      `PicoLume Studio left out ${skippedUnknown} clip${skippedUnknown > 1 ? 's' : ''} with unsupported effects.`,
    );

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

  const lengthBeats = clips.reduce((last, c) => Math.max(last, c.start + c.length), toBeats(p.duration));
  if (lengthBeats > toBeats(p.duration))
    notes.push('Extended the timeline to retain lighting past the original end.');
  const show: Show = {
    schemaVersion: SCHEMA_VERSION,
    name: p.name,
    subtitle: 'Imported from the original Studio',
    lengthBeats,
    tempo: [{ startBeat: 0, bpm: LEGACY_BPM, beatsPerMeasure: 4 }],
    marks,
    cues,
    profiles,
    plans: [],
    ...(legacyDefaultProfileId ? { legacyDefaultProfileId } : {}),
    sections: [],
    performers,
    groups,
    drill: [],
    tracks,
    clips,
    audio,
  };
  // Original projects stored canvas pixels without a canvas size. Fit saved
  // positions into the field with one scale factor, preserving their spacing.
  const layout = p.settings.fieldLayout;
  const points = performers.flatMap((p) => (layout[p.propId!] ? [layout[p.propId!]!] : []));
  if (points.length) {
    const xs = points.map((p) => p.x),
      ys = points.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
      cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const scale = Math.min(
      84 / Math.max(1, Math.max(...xs) - Math.min(...xs)),
      40 / Math.max(1, Math.max(...ys) - Math.min(...ys)),
    );
    const positions = Object.fromEntries(
      performers.map((p, i) => {
        const pt = layout[p.propId!];
        return [
          p.id,
          pt
            ? { x: 50 + (pt.x - cx) * scale, y: 26.67 - (pt.y - cy) * scale }
            : defaultPosition(i, performers.length),
        ];
      }),
    );
    show.drill.push({ id: 'imported', label: 'Imported layout', beat: 0, moveCounts: 0, positions });
    notes.push('Saved pixel positions were fitted to the field. Check spacing in Formation.');
  }
  return { show: showSchema.parse(show) as Show, notes };
}
