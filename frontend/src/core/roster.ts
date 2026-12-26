import type { Group, HardwareProfile, Id, Performer, Section, Show } from './model';
import { MAX_PROP_ID } from './model';

/**
 * Roster editing: performers, sections, groups and hardware profiles.
 * Every function mutates the show it is given (call inside an Immer recipe)
 * and keeps references consistent: deleting a performer also removes it from
 * groups and drill; deleting a section or profile clears it from performers.
 */

/** Mirrors the receiver firmware's LedType enum. */
export const LED_TYPES = [
  { value: 0, label: 'WS2812B' },
  { value: 1, label: 'SK6812' },
  { value: 2, label: 'SK6812 RGBW' },
  { value: 3, label: 'WS2811 (400 kHz)' },
  { value: 4, label: 'WS2813' },
  { value: 5, label: 'WS2815 (12 V)' },
] as const;

/** Mirrors the receiver firmware's ColorOrder enum. */
export const COLOR_ORDERS = ['GRB', 'RGB', 'BRG', 'RBG', 'GBR', 'BGR'] as const;

/** Firmware MAX_SAFE_LED_COUNT. */
export const MAX_LEDS = 4096;

export const SECTION_COLORS = [
  '#f2a93b',
  '#5aa9ff',
  '#ff6b6b',
  '#b98cff',
  '#3ecf8e',
  '#3ecfcf',
  '#ff8a3d',
  '#c9b8ff',
  '#e8ff3b',
  '#ff3b6b',
];

export class RosterError extends Error {}

export const uniqueName = (base: string, taken: Iterable<string>) => {
  const set = new Set([...taken].map((s) => s.toLowerCase()));
  if (!set.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!set.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
};

// ------------------------------------------------------------ performers

export function addPerformer(show: Show, id: Id, init: Partial<Omit<Performer, 'id'>> = {}): Performer {
  const taken = new Set(show.performers.map((p) => p.label.toUpperCase()));
  let label = init.label?.trim() || '';
  if (!label || taken.has(label.toUpperCase())) {
    const prefix = label.replace(/\d+$/, '') || 'P';
    let n = 1;
    while (taken.has(`${prefix}${n}`.toUpperCase())) n++;
    label = `${prefix}${n}`;
  }
  const p: Performer = {
    id,
    label,
    sectionId: init.sectionId ?? null,
    propId: init.propId ?? null,
    profileId: init.profileId ?? null,
  };
  show.performers.push(p);
  return p;
}

export function renamePerformer(show: Show, id: Id, label: string): void {
  const l = label.trim();
  if (!l) throw new RosterError('A performer needs a label.');
  if (show.performers.some((p) => p.id !== id && p.label.toUpperCase() === l.toUpperCase()))
    throw new RosterError(`Another performer is already labeled ${l}.`);
  const p = show.performers.find((x) => x.id === id);
  if (p) p.label = l;
}

/** Sets a prop ID. Another performer holding it loses it (swap semantics are explicit: the caller asked for this prop). */
export function setPropId(show: Show, id: Id, propId: number | null): { takenFrom: string | null } {
  if (propId != null && !(Number.isInteger(propId) && propId >= 1 && propId <= MAX_PROP_ID))
    throw new RosterError(`Prop IDs run from 1 to ${MAX_PROP_ID}.`);
  let takenFrom: string | null = null;
  if (propId != null) {
    for (const other of show.performers) {
      if (other.id !== id && other.propId === propId) {
        other.propId = null;
        takenFrom = other.label;
      }
    }
  }
  const p = show.performers.find((x) => x.id === id);
  if (p) p.propId = propId;
  return { takenFrom };
}

/**
 * Gives the performers consecutive prop IDs from `start`, in the order given,
 * skipping IDs held by performers outside the selection.
 */
export function assignPropsInOrder(
  show: Show,
  ids: readonly Id[],
  start: number,
): { first: number; last: number } {
  const selected = new Set(ids);
  const used = new Set(
    show.performers.filter((p) => !selected.has(p.id) && p.propId != null).map((p) => p.propId!),
  );
  let next = Math.max(1, Math.floor(start));
  let first = -1,
    last = -1;
  for (const id of ids) {
    while (used.has(next)) next++;
    if (next > MAX_PROP_ID)
      throw new RosterError(`Not enough free prop IDs after ${start}; IDs stop at ${MAX_PROP_ID}.`);
    const p = show.performers.find((x) => x.id === id);
    if (!p) continue;
    p.propId = next;
    if (first < 0) first = next;
    last = next;
    next++;
  }
  return { first, last };
}

export function setSection(show: Show, ids: readonly Id[], sectionId: Id | null): void {
  for (const p of show.performers) if (ids.includes(p.id)) p.sectionId = sectionId;
}

export function setProfile(show: Show, ids: readonly Id[], profileId: Id | null): void {
  for (const p of show.performers) if (ids.includes(p.id)) p.profileId = profileId;
}

export function deletePerformers(show: Show, ids: readonly Id[]): void {
  const gone = new Set(ids);
  show.performers = show.performers.filter((p) => !gone.has(p.id));
  for (const g of show.groups) g.performerIds = g.performerIds.filter((id) => !gone.has(id));
  for (const s of show.drill) for (const id of ids) delete s.positions[id];
}

// ------------------------------------------------------------ sections

export function addSection(show: Show, id: Id, name = 'New section'): Section {
  const s: Section = {
    id,
    name: uniqueName(
      name,
      show.sections.map((x) => x.name),
    ),
    color: SECTION_COLORS[show.sections.length % SECTION_COLORS.length]!,
  };
  show.sections.push(s);
  return s;
}

export function deleteSection(show: Show, id: Id): void {
  show.sections = show.sections.filter((s) => s.id !== id);
  for (const p of show.performers) if (p.sectionId === id) p.sectionId = null;
}

// ------------------------------------------------------------ groups

export function addGroup(show: Show, id: Id, name = 'New group', performerIds: Id[] = []): Group {
  const g: Group = {
    id,
    name: uniqueName(
      name,
      show.groups.map((x) => x.name),
    ),
    color: SECTION_COLORS[(show.groups.length + 3) % SECTION_COLORS.length]!,
    performerIds: [...new Set(performerIds)],
  };
  show.groups.push(g);
  return g;
}

/** Creates a group per section (or refreshes the members of one with the same name). */
export function groupsFromSections(show: Show, newId: () => Id): { created: number; updated: number } {
  let created = 0,
    updated = 0;
  for (const s of show.sections) {
    const members = show.performers.filter((p) => p.sectionId === s.id).map((p) => p.id);
    const existing = show.groups.find((g) => g.name.toLowerCase() === s.name.toLowerCase());
    if (existing) {
      existing.performerIds = members;
      existing.color = s.color;
      updated++;
    } else {
      show.groups.push({ id: newId(), name: s.name, color: s.color, performerIds: members });
      created++;
    }
  }
  return { created, updated };
}

export function setGroupMembers(show: Show, groupId: Id, performerIds: readonly Id[]): void {
  const g = show.groups.find((x) => x.id === groupId);
  const valid = new Set(show.performers.map((p) => p.id));
  if (g) g.performerIds = [...new Set(performerIds)].filter((id) => valid.has(id));
}

/** Tracks that would be left without a group. */
export function tracksUsingGroup(show: Show, groupId: Id): string[] {
  return show.tracks.filter((t) => t.groupId === groupId).map((t) => t.name);
}

export function deleteGroup(show: Show, id: Id): void {
  const users = tracksUsingGroup(show, id);
  if (users.length)
    throw new RosterError(`Tracks ${users.join(', ')} light this group. Point them at another group first.`);
  show.groups = show.groups.filter((g) => g.id !== id);
}

// ------------------------------------------------------------ hardware profiles

export function addProfile(show: Show, id: Id, init: Partial<Omit<HardwareProfile, 'id'>> = {}): HardwareProfile {
  const p: HardwareProfile = {
    id,
    ...(init.design ? { design: structuredClone(init.design) } : {}),
    ...(init.dark ? { dark: structuredClone(init.dark) } : {}),
    name: uniqueName(
      init.name ?? 'New hardware',
      show.profiles.map((x) => x.name),
    ),
    ledCount: init.ledCount ?? 60,
    ledType: init.ledType ?? 0,
    colorOrder: init.colorOrder ?? 0,
    brightnessCap: init.brightnessCap ?? 255,
  };
  show.profiles.push(p);
  return p;
}

export function updateProfile(show: Show, id: Id, patch: Partial<Omit<HardwareProfile, 'id'>>): void {
  const p = show.profiles.find((x) => x.id === id);
  if (!p) return;
  if (
    patch.ledCount != null &&
    !(Number.isInteger(patch.ledCount) && patch.ledCount >= 1 && patch.ledCount <= MAX_LEDS)
  )
    throw new RosterError(`LED count must be 1 to ${MAX_LEDS}.`);
  if (patch.brightnessCap != null && !(patch.brightnessCap >= 0 && patch.brightnessCap <= 255))
    throw new RosterError('Brightness cap must be 0 to 255.');
  if (p.design && patch.ledCount != null && patch.ledCount !== p.ledCount && !patch.design)
    throw new RosterError('Change the LED count in Prop designer to resize the named parts.');
  if (patch.ledType != null && !LED_TYPES.some((t) => t.value === patch.ledType))
    throw new RosterError('Unknown LED type.');
  if (patch.colorOrder != null && !(patch.colorOrder >= 0 && patch.colorOrder < COLOR_ORDERS.length))
    throw new RosterError('Unknown color order.');
  Object.assign(p, patch, patch.brightnessCap != null ? { brightnessCap: Math.round(patch.brightnessCap) } : {});
}

export function deleteProfile(show: Show, id: Id): void {
  if (show.legacyDefaultProfileId === id) delete show.legacyDefaultProfileId;
  show.profiles = show.profiles.filter((p) => p.id !== id);
  for (const p of show.performers) if (p.profileId === id) p.profileId = null;
}

// ------------------------------------------------------------ queries

export interface RosterIssues {
  duplicateProps: Map<number, Id[]>;
  noProp: Id[];
  noProfile: Id[];
}

export function rosterIssues(show: Show): RosterIssues {
  const byProp = new Map<number, Id[]>();
  for (const p of show.performers)
    if (p.propId != null) byProp.set(p.propId, [...(byProp.get(p.propId) ?? []), p.id]);
  return {
    duplicateProps: new Map([...byProp].filter(([, ids]) => ids.length > 1)),
    noProp: show.performers.filter((p) => p.propId == null).map((p) => p.id),
    noProfile: show.performers
      .filter((p) => p.propId != null && !show.profiles.some((pr) => pr.id === p.profileId))
      .map((p) => p.id),
  };
}

/** Natural sort for drill labels: B2 before B10. */
export function compareLabels(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
