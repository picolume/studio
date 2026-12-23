import { AccessError, plainIssues, refs, round, some, type ListedEffect, type Sharing } from './access';
import { compileShow, exportReadiness } from './compile';
import type { Clip, Id, Show } from './model';
import { pastEnd, PlanError, planProposal, type Proposal } from './proposals';
import { sortedSets } from './drill';
import { planNewShow, startsShow } from './newShow';
import { tempoMapOf } from './tempo';

/**
 * Plans a draft from an AI app outside Studio. The app names things as studio_inspect
 * did, or by a name it gives something new in the same draft. Saved IDs and names already
 * in the project are refused, so a guess cannot find out what somebody typed.
 */
export interface DraftRequest {
  /** Chosen by the app. Asking again with the same one never makes a second draft. */
  request: string;
  /** A waiting draft that this one takes the place of. */
  replaces?: string;
  /** What the app says the change is for. Shown to a person as the app's own words. */
  explanation?: string;
  actions: unknown[];
}

const LONGEST_EXPLANATION = 600;
/** One line of ordinary characters, so text from an app cannot disguise itself. */
export const plainText = (text: string) => text.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim();

const bad = (message: string) => new AccessError('bad_request', message);
export function parseDraft(raw: Record<string, unknown>): DraftRequest {
  const { request, replaces, explanation, actions } = raw;
  if (typeof request !== 'string' || !/^[\w.:-]{1,80}$/.test(request))
    throw bad('Give request, an ID of up to 80 letters, digits or - _ . : for this draft.');
  if (replaces !== undefined && typeof replaces !== 'string') throw bad('replaces must be a draft.');
  if (
    explanation !== undefined &&
    !(typeof explanation === 'string' && plainText(explanation).length <= LONGEST_EXPLANATION)
  )
    throw bad('explanation must be up to ' + LONGEST_EXPLANATION + ' characters.');
  if (!Array.isArray(actions) || !actions.length) throw bad('Give at least one action.');
  return { request, replaces, explanation: explanation && plainText(explanation), actions };
}

const kinds = ['track', 'clip', 'group', 'person', 'prop', 'mark', 'effect'] as const;
type Kind = (typeof kinds)[number];
const looksLikeRef = /^(track|clip|group|person|prop|set|mark|tempo|phrase|moment|sequence|effect)\d+$/i;
const same = (name: string) => name.trim().toLowerCase();
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Cleans the names inside a custom effect the way every other name from an app is cleaned. */
const cleaned = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(cleaned)
    : isObject(value)
      ? Object.fromEntries(
          Object.entries(value).map(([k, v]) => [
            k,
            k === 'name' && typeof v === 'string' ? plainText(v) : cleaned(v),
          ]),
        )
      : value;
const cleanLight = (value: unknown) =>
  isObject(value) && isObject(value.design) ? { ...value, design: cleaned(value.design) } : value;

/** Turns the app's refs into saved IDs. Anything malformed is left for the planner to refuse. */
function translate(show: Show, actions: unknown[], sharing: Sharing, effects: ListedEffect[]): unknown[] {
  const known = { ...refs(show), effect: new Map(effects.map(({ ref, item }) => [item.id, ref])) };
  const ids = Object.fromEntries(
    kinds.map((kind) => [kind, new Map([...known[kind]].map(([id, ref]) => [ref, id]))]),
  ) as Record<Kind, Map<string, Id>>;
  // What this draft has made so far, and who it lights.
  const made = {
    group: new Map<string, { name: string; people: Id[] }>(),
    track: new Map<string, { name: string; people: Id[] }>(),
    sequence: new Map<string, { name: string; people: Id[] }>(),
    effect: new Map<string, { name: string; people: Id[] }>(),
  };
  const people = (group: string): Id[] =>
    show.groups.find((g) => g.id === group)?.performerIds ?? made.group.get(same(group))?.people ?? [];

  const lookup = (kind: Kind, value: unknown, at: number): unknown => {
    if (typeof value !== 'string') return value;
    const id = ids[kind].get(value);
    if (id !== undefined) return id;
    const fresh = kind in made ? made[kind as keyof typeof made].get(same(value)) : undefined;
    if (fresh) return fresh.name;
    throw new AccessError(
      'unknown_ref',
      'Action ' +
        (at + 1) +
        (kind === 'effect' ? ' needs an ' : ' needs a ') +
        kind +
        ' ref from this revision' +
        (kind in made ? ', or the name of one made earlier in the draft.' : '.'),
      'Inspect ' +
        {
          track: 'tracks',
          clip: 'clips',
          group: 'groups',
          person: 'performers',
          prop: 'props',
          mark: 'timing',
          effect: 'myEffects',
        }[kind] +
        ' to find it. Names and saved IDs do not work here.',
    );
  };
  /** Keeps a new name apart from every other, without telling the app that it was taken. */
  const create = (kind: keyof typeof made, value: unknown, lit: Id[], at: number): unknown => {
    if (typeof value !== 'string') return value;
    const wanted = plainText(value);
    if (!wanted || wanted.length > 80) return value;
    if (looksLikeRef.test(wanted))
      throw bad('Action ' + (at + 1) + ' needs a name that does not look like a ref.');
    if (made[kind].has(same(wanted))) throw bad('Action ' + (at + 1) + ' repeats a name from this draft.');
    const existing: { id: string; name: string }[] =
      kind === 'group'
        ? show.groups
        : kind === 'track'
          ? show.tracks
          : ((kind === 'effect' ? show.library : show.sequences) ?? []);
    const taken = new Set([
      ...existing.flatMap((x) => [same(x.id), same(x.name)]),
      ...[...made[kind].values()].map((x) => same(x.name)),
    ]);
    let name = wanted;
    for (let n = 2; taken.has(same(name)); n++) name = wanted.slice(0, 80 - 1 - String(n).length) + ' ' + n;
    made[kind].set(same(wanted), { name, people: lit });
    return name;
  };
  /** Parts without a name take the ones of the prop they fit, so the app need not know them. */
  const named = (given: unknown, lit: Id[]) => {
    if (!Array.isArray(given)) return given;
    const steps = given.map(cleanLight);
    const props = show.profiles.filter((p) =>
      show.performers.some((x) => x.profileId === p.id && lit.includes(x.id)),
    );
    return steps.map((s: unknown) => {
      if (!isObject(s) || !Array.isArray(s.parts)) return s;
      const parts: unknown[] = s.parts;
      const fits = props.find(
        (p) =>
          p.design?.parts.length === parts.length &&
          p.design.parts.every((x, i) => isObject(parts[i]) && parts[i].leds === x.leds),
      )?.design?.parts;
      return {
        ...s,
        parts: parts.map((p, i) =>
          isObject(p) && p.name === undefined
            ? { ...(cleanLight(p) as object), name: fits?.[i]!.name ?? 'Part ' + (i + 1) }
            : cleanLight(p),
        ),
      };
    });
  };

  return actions.map((a, at) => {
    if (!isObject(a)) return a;
    const out = { ...a };
    switch (a.op) {
      case 'lighting':
      case 'place': {
        const lit =
          typeof a.track !== 'string'
            ? []
            : ids.track.has(a.track)
              ? people(show.tracks.find((t) => t.id === ids.track.get(a.track as string))!.groupId)
              : (made.track.get(same(a.track))?.people ?? []);
        out.track = lookup('track', a.track, at);
        if (a.op === 'lighting') {
          out.steps = named(a.steps, lit);
          if (a.saveAs !== undefined) out.saveAs = create('sequence', a.saveAs, lit, at);
        } else if (typeof a.sequence === 'string') {
          const sequence = made.sequence.get(same(a.sequence));
          if (!sequence)
            throw new AccessError(
              'unknown_ref',
              'Action ' + (at + 1) + ' needs a sequence that this draft saved earlier with saveAs.',
              'Saved sequences in the project are not shared.',
            );
          out.sequence = sequence.name;
        }
        break;
      }
      case 'newShow':
        throw bad('newShow must be the first action.');
      case 'clip':
        out.clip = lookup('clip', a.clip, at);
        if (a.track !== undefined) out.track = lookup('track', a.track, at);
        break;
      case 'editMarker':
        out.marker = lookup('mark', a.marker, at);
        if (typeof a.name === 'string') out.name = plainText(a.name);
        break;
      case 'newEffect':
        out.design = cleaned(a.design);
        out.name = create('effect', a.name, [], at);
        break;
      case 'placeEffect':
        out.effect = lookup('effect', a.effect, at);
        out.track = lookup('track', a.track, at);
        break;
      case 'relight': {
        out.clip = lookup('clip', a.clip, at);
        const clip = show.clips.find((c) => c.id === out.clip);
        out.light = cleanLight(a.light);
        const custom = isObject(out.light) && isObject(out.light.design) ? out.light.design : undefined;
        if (a.part === undefined) {
          // The app may not know the name it is about to replace, so a new design keeps it.
          if (custom && custom.name === undefined && clip?.custom) custom.name = clip.custom.name;
          break;
        }
        const part = typeof a.part === 'number' ? clip?.segments?.[a.part - 1] : undefined;
        if (!part)
          throw new AccessError(
            'unknown_ref',
            'Action ' + (at + 1) + ' needs the number of a part of that clip, counted from 1.',
            'Inspect clips to see its parts in order.',
          );
        out.part = part.name;
        if (custom && custom.name === undefined && part.custom) custom.name = part.custom.name;
        break;
      }
      case 'group': {
        if (Array.isArray(a.performers)) out.performers = a.performers.map((p) => lookup('person', p, at));
        out.name = create('group', a.name, Array.isArray(out.performers) ? (out.performers as Id[]) : [], at);
        break;
      }
      case 'track':
        out.group = lookup('group', a.group, at);
        out.name = create('track', a.name, typeof out.group === 'string' ? people(out.group) : [], at);
        break;
      case 'position':
        if (!sharing.positions)
          throw new AccessError(
            'not_shared',
            'Placing one performer needs positions, which the user has not shared.',
            'Suggest a whole formation, or ask the user to turn on Positions in Studio.',
          );
        out.performer = lookup('person', a.performer, at);
        break;
      case 'layout':
        out.profile = lookup('prop', a.profile, at);
        if (Array.isArray(a.parts))
          out.parts = a.parts.map((p: unknown) =>
            isObject(p) && typeof p.name === 'string' ? { ...p, name: plainText(p.name) } : p,
          );
        break;
      case 'formation':
      case 'marker':
        if (typeof a.name === 'string') out.name = plainText(a.name);
        break;
    }
    return out;
  });
}

export function planAppDraft(
  open: Show,
  actions: unknown[],
  sharing: Sharing,
  effects: ListedEffect[] = [],
): Proposal {
  if (!startsShow(actions)) return plan(open, actions, sharing, effects);
  const [first, ...rest] = actions;
  // Effects saved in the open show stay behind with it.
  const mine = effects.filter((e) => e.mine);
  try {
    return planNewShow([cleaned(first), ...rest], (show, later) => plan(show, later, sharing, mine));
  } catch (e) {
    // Nothing in a new show is private from the app that wrote it.
    throw e instanceof PlanError ? new AccessError(e.code, e.message) : e;
  }
}

function plan(show: Show, actions: unknown[], sharing: Sharing, effects: ListedEffect[]): Proposal {
  const translated = translate(show, actions, sharing, effects);
  try {
    return planProposal(
      show,
      translated,
      undefined,
      effects.map((e) => e.item),
    );
  } catch (e) {
    if (!(e instanceof PlanError)) throw e;
    const words = sharing.names ? e.message : (e.plain ?? plainIssues[e.check ?? '']);
    const next: Record<string, string> = {
      locked_track: 'Choose a track that is not locked, or suggest a new one. Only the user can unlock a track.',
      budget_exceeded: 'Use fewer steps, parts or repeats. studio_check_show gives the room that is left.',
    };
    throw new AccessError(
      e.code,
      words ?? 'Studio could not plan that change.',
      next[e.code] ?? 'Nothing was drafted. Correct it and use the same request again.',
    );
  }
}

export const describeAppDraft = (base: Show, proposal: Proposal, sharing: Sharing) =>
  proposal.newShow ? describeNewShow(proposal, sharing) : describeDraft(base, proposal, sharing);

/** What a new show would hold. The open one is not described, because none of it carries over. */
function describeNewShow({ show, readiness, changes, keeps }: Proposal, sharing: Sharing) {
  const r = refs(show);
  const { wire } = compileShow(show);
  return {
    newShow: true,
    note: 'Applying this closes the open show, which cannot be undone. A person decides whether to save it first.',
    ...(sharing.names ? { changes } : {}),
    performers: show.performers.length,
    propIds: { first: 1, last: show.performers.length },
    sections: show.sections.length,
    // Later actions in a draft that starts a show can use these refs.
    tracks: show.tracks.map((t) => ({
      ref: r.track.get(t.id),
      group: r.group.get(t.groupId),
      performers: show.groups.find((g) => g.id === t.groupId)?.performerIds.length ?? 0,
    })),
    groups: show.groups.length,
    clips: show.clips.length,
    newEffects: show.library?.length ?? 0,
    keptInMyEffects: keeps.length,
    lengthBeats: show.lengthBeats,
    durationMs: Math.round(tempoMapOf(show.tempo).beatToMs(show.lengthBeats)),
    cueTimesMs: wire.cues,
    limits: {
      events: { used: readiness.events, most: readiness.maxEvents },
      keyframes: { used: readiness.keys, most: readiness.maxKeys },
      bytes: readiness.bytes,
    },
    canExport: readiness.canExport,
    issues: some(
      readiness.issues.map((d) => ({
        severity: d.severity,
        code: d.code,
        message: sharing.names ? d.message : (plainIssues[d.code] ?? 'Open Export in Studio to read this.'),
      })),
    ),
  };
}

/** What a draft would do, from comparing both shows. No text from the project unless names are shared. */
export function describeDraft(base: Show, proposal: Proposal, sharing: Sharing) {
  const next = proposal.show;
  const r = refs(base);
  const [before, after] = [compileShow(base), compileShow(next)];
  const [was, is] = [exportReadiness(before), exportReadiness(after)];
  const old = new Map(base.clips.map((c) => [c.id, c]));
  const now = new Map(next.clips.map((c) => [c.id, c]));
  const text = JSON.stringify;
  const added = next.clips.filter((c) => !old.has(c.id));
  const removed = base.clips.filter((c) => !now.has(c.id));
  const changed = base.clips.filter((c) => now.has(c.id) && text(now.get(c.id)) !== text(c));
  const lit = (show: Show, clip: Clip) => {
    const group = show.tracks.find((t) => t.id === clip.trackId)?.groupId;
    return show.groups.find((g) => g.id === group)?.performerIds ?? [];
  };
  const fresh = [...added, ...changed.map((c) => now.get(c.id)!)];
  const people = new Set([...fresh.flatMap((c) => lit(next, c)), ...removed.flatMap((c) => lit(base, c))]);
  const order = new Map(next.tracks.map((t, i) => [t.id, i]));
  // Clips that stay in the show but no longer show on some props.
  const covered = base.clips.filter(
    (c) =>
      now.has(c.id) &&
      fresh.some(
        (f) =>
          order.get(f.trackId)! < order.get(c.trackId)! &&
          f.start < c.start + c.length &&
          c.start < f.start + f.length &&
          lit(next, f).some((p) => lit(next, c).includes(p)),
      ),
  );
  const clips = (all: Clip[]) => some(all.map((c) => r.clip.get(c.id)!));
  const problems = new Set(was.issues.map((d) => text(d)));
  const sets = (show: Show) => sortedSets(show.drill).map((s) => text(s));
  const drill = new Set(sets(base));
  const marks = new Map(next.marks.map((m) => [m.id, m]));
  const library = (show: Show) => (show.library ?? []).length;
  const { cut: _, ...late } = pastEnd(next);
  return {
    ...(sharing.names ? { changes: proposal.changes } : {}),
    lighting: {
      newClips: added.length,
      changedClips: clips(changed),
      removedClips: clips(removed),
      coveredClips: clips(covered),
      performers: some(base.performers.flatMap((p) => (people.has(p.id) ? [r.person.get(p.id)!] : []))),
    },
    newTracks: next.tracks.length - base.tracks.length,
    newGroups: next.groups.length - base.groups.length,
    newSequences: (next.sequences?.length ?? 0) - (base.sequences?.length ?? 0),
    newEffects: library(next) - library(base),
    keptInMyEffects: proposal.keeps.length,
    drillSetsAddedOrChanged: sets(next).filter((s) => !drill.has(s)).length,
    propsChanged: next.profiles.filter((p, i) => text(p) !== text(base.profiles[i])).length,
    marksOrCuesChanged: text([base.marks, base.cues]) !== text([next.marks, next.cues]),
    changedMarks: some(base.marks.filter((m) => text(marks.get(m.id)) !== text(m)).map((m) => r.mark.get(m.id)!)),
    tempoChanged: text(base.tempo) !== text(next.tempo),
    ...(base.lengthBeats !== next.lengthBeats
      ? { lengthBeats: { before: base.lengthBeats, after: next.lengthBeats }, afterTheEnd: late }
      : {}),
    cueTimesMs: { before: before.wire.cues, after: after.wire.cues },
    startBeat: round(proposal.start),
    limits: {
      events: { before: was.events, after: is.events, most: is.maxEvents },
      keyframes: { before: was.keys, after: is.keys, most: is.maxKeys },
      bytes: { before: was.bytes, after: is.bytes },
    },
    canExport: { before: was.canExport, after: is.canExport },
    newIssues: some(
      is.issues
        .filter((d) => !problems.has(text(d)))
        .map((d) => ({
          severity: d.severity,
          code: d.code,
          message: sharing.names ? d.message : (plainIssues[d.code] ?? 'Open Export in Studio to read this.'),
        })),
    ),
  };
}
