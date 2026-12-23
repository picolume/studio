import { z } from 'zod';
import { moveDuration, sortedSets, countsForSeconds } from './drill';
import { insertDrillSet, makeDrillSet, retimeSet } from './drillEdit';
import { newId } from './ids';
import { CUE_SLOTS, FIELD, MAX_PROP_ID, type Id, type Phrase, type Show, type Track } from './model';
import { addMoment, addPhrase, clockOf, holdHits, momentBeat, offsetOf, phraseRoles } from './music';
import {
  PlanError,
  ability,
  attempt,
  beat,
  checkNewName,
  count,
  find,
  hex,
  label,
  ref,
  type Draft,
} from './planning';
import {
  addPerformer,
  addSection,
  assignPropsInOrder,
  deleteGroup,
  deletePerformers,
  deleteSection,
  groupsFromSections,
  renamePerformer,
  setGroupMembers,
  setPropId,
  setSection,
} from './roster';
import { tempoMapOf } from './tempo';

/** What AI can suggest about people, tracks, drill, music and the show itself. */

const lit = 'Only a person can unlock a track.';
const list = z.array(ref).min(1).max(1024);
const propId = z.number().int().min(1).max(MAX_PROP_ID);
const ids = (show: Show, keys: string[]) => [...new Set(keys.map((p) => find(show.performers, p).id))];

// ------------------------------------------------------------ people

const taken = { code: 'name_taken', plain: 'Choose a new performer name.' };
const checkPerson = (show: Show, name: string, own?: Id) => {
  if (show.performers.some((p) => p.id !== own && (p.id === name || p.label.toLowerCase() === name.toLowerCase())))
    throw new PlanError('Another performer is already labeled ' + name + '.', taken);
};
const performer = ability(
  'performer',
  {
    name: label,
    section: ref.nullable().optional(),
    prop: ref.nullable().optional(),
    propId: propId.nullable().optional(),
    groups: z.array(ref).max(64).default([]),
  },
  {
    refs: { section: 'section', prop: 'prop', groups: 'group' },
    makes: 'person',
    about:
      '{"op":"performer","name":"B12","section":"‹section›","prop":"‹prop›","propId":25,"groups":["‹group›"]} adds a performer. Only name is required. propId is the number their prop answers to, and the next free one is used when you leave it out. null gives them none. Without prop they carry what the others in their section carry. Place them with arrange or a formation.',
    run(d, a) {
      const { show } = d;
      checkPerson(show, a.name);
      const sectionId = a.section ? find(show.sections, a.section).id : null;
      const peer =
        show.performers.find((p) => p.profileId && (!sectionId || p.sectionId === sectionId)) ??
        show.performers.find((p) => p.profileId);
      const profileId =
        a.prop === undefined
          ? (peer?.profileId ?? show.profiles[0]?.id ?? null)
          : a.prop === null
            ? null
            : find(show.profiles, a.prop).id;
      const person = addPerformer(show, newId('p'), { label: a.name, sectionId, profileId });
      if (a.propId === undefined)
        attempt(
          'There is no free prop ID left.',
          () => assignPropsInOrder(show, [person.id], 1),
          'budget_exceeded',
        );
      else usePropId(d, person.id, a.propId);
      for (const key of a.groups) {
        const g = find(show.groups, key);
        setGroupMembers(show, g.id, [...g.performerIds, person.id]);
      }
      d.say(
        'Add performer ' +
          person.label +
          ' · ' +
          (person.propId === null ? 'no prop ID' : 'prop ID ' + person.propId) +
          (profileId ? ' · ' + show.profiles.find((p) => p.id === profileId)!.name : ''),
      );
    },
  },
);
function usePropId(d: Draft, id: Id, value: number | null) {
  const { takenFrom } = setPropId(d.show, id, value);
  if (takenFrom !== null) d.say(takenFrom + ' loses prop ID ' + value);
}
const editPerformer = ability(
  'editPerformer',
  {
    performer: ref,
    name: label.optional(),
    propId: propId.nullable().optional(),
    section: ref.nullable().optional(),
  },
  {
    refs: { performer: 'person', section: 'section' },
    renames: 'person',
    about:
      '{"op":"editPerformer","performer":"‹person›","name":"B12","propId":7,"section":"‹section›"} changes a performer. Give only what changes. Taking a prop ID that somebody else has leaves them without one. null clears propId or section. Use giveProp for the kind of prop.',
    run(d, a) {
      const { show } = d;
      const p = find(show.performers, a.performer);
      const said = ['Change ' + p.label];
      if (a.name !== undefined) {
        checkPerson(show, a.name, p.id);
        renamePerformer(show, p.id, a.name);
        said.push('rename to ' + a.name);
      }
      if (a.section !== undefined) {
        const section = a.section === null ? null : find(show.sections, a.section);
        setSection(show, [p.id], section?.id ?? null);
        said.push(section ? 'section ' + section.name : 'no section');
      }
      if (a.propId !== undefined) said.push(a.propId === null ? 'no prop ID' : 'prop ID ' + a.propId);
      if (said.length === 1) throw new PlanError('Say what to change about the performer.');
      d.say(said.join(' · '));
      if (a.propId !== undefined) usePropId(d, p.id, a.propId);
    },
  },
);
const removePerformers = ability(
  'removePerformers',
  { performers: list },
  {
    refs: { performers: 'person' },
    about:
      '{"op":"removePerformers","performers":["‹person›"]} removes people from the show, their groups and every formation.',
    run(d, a) {
      const gone = ids(d.show, a.performers);
      const names = gone.map((id) => d.show.performers.find((p) => p.id === id)!.label);
      deletePerformers(d.show, gone);
      d.say('Remove ' + count(gone.length, 'performer') + ' · ' + names.join(', '));
    },
  },
);
const numberProps = ability(
  'numberProps',
  { performers: list.optional(), first: propId.default(1) },
  {
    refs: { performers: 'person' },
    about:
      '{"op":"numberProps","performers":["‹person›"],"first":1} gives people prop IDs in a row, in the order you list them, skipping IDs others have. Without performers it numbers everyone.',
    run(d, a) {
      const { show } = d;
      const who = a.performers ? ids(show, a.performers) : show.performers.map((p) => p.id);
      const { first, last } = attempt(
        'There are not enough free prop IDs.',
        () => assignPropsInOrder(show, who, a.first),
        'budget_exceeded',
      );
      d.say('Number ' + count(who.length, 'prop') + ' · IDs ' + first + '–' + last);
    },
  },
);
const section = ability(
  'section',
  { section: ref.optional(), name: label.optional(), color: hex.optional(), performers: list.optional() },
  {
    refs: { section: 'section', performers: 'person' },
    makes: 'section',
    about:
      '{"op":"section","name":"Cymbals","color":"#5AA9FF","performers":["‹person›"]} adds a section and moves people into it. With "section":"‹section›" it changes one, and performers join it. A section is who people are. A group is who a track lights.',
    run(d, a) {
      const { show } = d;
      const old = a.section === undefined ? null : find(show.sections, a.section);
      if (!old && !a.name) throw new PlanError('Name the section.');
      if (old && !a.name && !a.color && !a.performers)
        throw new PlanError('Say what to change about the section.');
      if (a.name)
        checkNewName(
          show.sections.filter((s) => s !== old),
          a.name,
          'section',
        );
      const was = old?.name;
      const s = old ?? addSection(show, newId('s'), a.name);
      if (a.name) s.name = a.name;
      if (a.color) s.color = a.color;
      const who = a.performers && ids(show, a.performers);
      if (who) setSection(show, who, s.id);
      d.say(
        (old
          ? 'Change section ' + was + (s.name !== was ? ' · rename to ' + s.name : '')
          : 'Add section ' + s.name) +
          (a.color ? ' · ' + a.color : '') +
          (who ? ' · ' + count(who.length, 'performer') : ''),
      );
    },
  },
);
const removeSection = ability(
  'deleteSection',
  { section: ref },
  {
    refs: { section: 'section' },
    about: '{"op":"deleteSection","section":"‹section›"} deletes a section. Its people stay, without one.',
    run(d, a) {
      const s = find(d.show.sections, a.section);
      deleteSection(d.show, s.id);
      d.say('Delete section ' + s.name);
    },
  },
);
const editGroup = ability(
  'editGroup',
  {
    group: ref,
    name: label.optional(),
    color: hex.optional(),
    performers: z.array(ref).max(1024).optional(),
    add: list.optional(),
    remove: list.optional(),
  },
  {
    refs: { group: 'group', performers: 'person', add: 'person', remove: 'person' },
    renames: 'group',
    about:
      '{"op":"editGroup","group":"‹group›","name":"Leads","add":["‹person›"],"remove":["‹person›"]} changes a group, and so who its tracks light. performers sets everyone at once. color is optional.',
    run(d, a) {
      const { show } = d;
      const g = find(show.groups, a.group);
      const said = ['Change group ' + g.name];
      if (a.performers && (a.add || a.remove)) throw new PlanError('Give performers, or add and remove.');
      if (a.name !== undefined) {
        checkNewName(
          show.groups.filter((x) => x !== g),
          a.name,
          'group',
        );
        g.name = a.name;
        said.push('rename to ' + a.name);
      }
      if (a.color) {
        g.color = a.color;
        said.push(a.color);
      }
      if (a.performers || a.add || a.remove) {
        const was = g.performerIds.length;
        const gone = new Set(ids(show, a.remove ?? []));
        setGroupMembers(
          show,
          g.id,
          a.performers
            ? ids(show, a.performers)
            : [...g.performerIds, ...ids(show, a.add ?? [])].filter((id) => !gone.has(id)),
        );
        said.push(was + ' → ' + count(g.performerIds.length, 'performer'));
      }
      if (said.length === 1) throw new PlanError('Say what to change about the group.');
      const tracks = show.tracks.filter((t) => t.groupId === g.id);
      if (tracks.length) said.push('lit by ' + tracks.map((t) => t.name).join(', '));
      d.say(said.join(' · '));
    },
  },
);
const removeGroup = ability(
  'deleteGroup',
  { group: ref },
  {
    refs: { group: 'group' },
    about:
      '{"op":"deleteGroup","group":"‹group›"} deletes a group that no track lights. Point its tracks at another group first.',
    run(d, a) {
      const g = find(d.show.groups, a.group);
      attempt('A track still lights that group. Point it at another group first with editTrack.', () =>
        deleteGroup(d.show, g.id),
      );
      d.say('Delete group ' + g.name);
    },
  },
);
const groupSections = ability(
  'groupSections',
  {},
  {
    about: '{"op":"groupSections"} makes one group for each section, or refreshes the ones with the same names.',
    run(d) {
      const { created, updated } = groupsFromSections(d.show, () => newId('g'));
      if (!created && !updated) throw new PlanError('The show has no sections.');
      d.say('Groups from sections · ' + created + ' new, ' + updated + ' refreshed');
    },
  },
);

// ------------------------------------------------------------ tracks

const open = (track: Track) => {
  if (track.lock)
    throw new PlanError('Unlock ' + track.name + ' first.', {
      code: 'locked_track',
      plain: 'That track is locked. ' + lit,
    });
  return track;
};
const editTrack = ability(
  'editTrack',
  {
    track: ref,
    name: label.optional(),
    group: ref.optional(),
    order: z.number().int().min(1).max(4096).optional(),
    mute: z.boolean().optional(),
    solo: z.boolean().optional(),
  },
  {
    refs: { track: 'track', group: 'group' },
    renames: 'track',
    about:
      '{"op":"editTrack","track":"‹track›","name":"Accents","group":"‹group›","order":1} renames a track, lights another group with it or moves it. order 1 is the top, which covers the tracks below. mute and solo only affect the preview.',
    run(d, a) {
      const { show } = d;
      const t = open(find(show.tracks, a.track));
      const said = ['Change track ' + t.name];
      if (a.name !== undefined) {
        checkNewName(
          show.tracks.filter((x) => x !== t),
          a.name,
          'track',
        );
        t.name = a.name;
        said.push('rename to ' + a.name);
      }
      if (a.group !== undefined) {
        const g = find(show.groups, a.group);
        t.groupId = g.id;
        said.push('light ' + g.name);
      }
      if (a.order !== undefined) {
        show.tracks.splice(show.tracks.indexOf(t), 1);
        show.tracks.splice(a.order - 1, 0, t);
        said.push('move to position ' + (show.tracks.indexOf(t) + 1) + ' of ' + show.tracks.length);
      }
      if (a.mute !== undefined) {
        t.mute = a.mute;
        said.push(a.mute ? 'mute in the preview' : 'unmute');
      }
      if (a.solo !== undefined) {
        t.solo = a.solo;
        said.push(a.solo ? 'solo in the preview' : 'no solo');
      }
      if (said.length === 1) throw new PlanError('Say what to change about the track.');
      d.say(said.join(' · '));
    },
  },
);
const deleteTrack = ability(
  'deleteTrack',
  { track: ref },
  {
    refs: { track: 'track' },
    about: '{"op":"deleteTrack","track":"‹track›"} deletes a track and every clip on it.',
    run(d, a) {
      const { show } = d;
      const t = open(find(show.tracks, a.track));
      const gone = show.clips.filter((c) => c.trackId === t.id);
      show.tracks = show.tracks.filter((x) => x !== t);
      show.clips = show.clips.filter((c) => c.trackId !== t.id);
      if (gone.length) d.touch(Math.min(...gone.map((c) => c.start)));
      d.say('Delete track ' + t.name + ' · ' + count(gone.length, 'clip'));
    },
  },
);

// ------------------------------------------------------------ drill

const spot = z
  .object({ performer: ref, x: z.number().min(0).max(FIELD.length), y: z.number().min(0).max(FIELD.width) })
  .strict();
const arrange = ability(
  'arrange',
  {
    beat,
    name: label.optional(),
    counts: beat.optional(),
    seconds: beat.optional(),
    positions: z.array(spot).min(1).max(1024),
  },
  {
    refs: { 'positions.performer': 'person' },
    about:
      '{"op":"arrange","beat":32,"name":"Diamond","counts":8,"positions":[{"performer":"‹person›","x":50,"y":20}]} makes a formation of your own, or changes the one at that beat. Yards, x 0 to 100 and y 0 to 53.33. Anyone you leave out stays where they were. counts or seconds is how long the move into it takes.',
    run(d, a) {
      const { show } = d;
      const old = show.drill.find((s) => Math.abs(s.beat - a.beat) < 0.01);
      const spots = a.positions.map(
        ({ performer, x, y }) => [find(show.performers, performer).id, { x, y }] as const,
      );
      if (new Set(spots.map(([id]) => id)).size !== spots.length)
        throw new PlanError('A performer has two positions.');
      if (a.counts !== undefined && a.seconds !== undefined)
        throw new PlanError('Choose counts or seconds for a transition.');
      const prior = sortedSets(show.drill)
        .filter((s) => s.beat < a.beat - 0.005)
        .at(-1);
      const room = prior ? a.beat - prior.beat : 0;
      const wanted =
        a.seconds === undefined
          ? a.counts
          : prior
            ? countsForSeconds(prior, { beat: a.beat }, tempoMapOf(show.tempo), a.seconds)
            : a.seconds;
      if (wanted && !prior) throw new PlanError('The first formation has no incoming move.');
      if (wanted !== undefined && wanted > room + 1e-9)
        throw new PlanError('The move takes more counts than there are since the previous formation.');
      if (old) {
        if (a.name) old.label = a.name;
        if (wanted !== undefined) old.moveCounts = wanted;
        Object.assign(old.positions, Object.fromEntries(spots));
      } else {
        const set = makeDrillSet(
          show,
          {
            beat: a.beat,
            label: a.name ?? 'Set ' + (show.drill.length + 1),
            moveCounts: wanted ?? Math.min(8, room),
          },
          { kind: 'Custom' },
        );
        Object.assign(set.positions, Object.fromEntries(spots));
        insertDrillSet(show, set);
      }
      const set = old ?? show.drill.find((s) => s.beat === a.beat)!;
      d.touch(prior ? set.beat - moveDuration(prior, set) : set.beat);
      d.say(
        (old ? 'Change formation ' : 'Add formation ') +
          set.label +
          ' · beat ' +
          set.beat +
          ' · place ' +
          count(spots.length, 'performer') +
          (prior ? ' · ' + +set.moveCounts.toFixed(2) + ' counts' : ''),
      );
    },
  },
);
const editSet = ability(
  'editSet',
  { set: ref, name: label.optional(), beat: beat.optional() },
  {
    refs: { set: 'set' },
    about:
      '{"op":"editSet","set":"‹set›","name":"Turn","beat":40} renames a formation or changes when people arrive. It must stay between the ones before and after it. The moves around it keep their counts when there is room.',
    run(d, a) {
      const { show } = d;
      const s = find(show.drill, a.set);
      const was = { label: s.label, beat: s.beat };
      if (a.name === undefined && a.beat === undefined)
        throw new PlanError('Give the formation a new name or beat.');
      if (a.beat !== undefined) attempt('Keep formations in order.', () => retimeSet(show.drill, s.id, a.beat!));
      if (a.name !== undefined) s.label = a.name;
      show.drill.sort((x, y) => x.beat - y.beat);
      d.touch(Math.min(was.beat, s.beat));
      d.say(
        'Formation ' +
          was.label +
          (s.label !== was.label ? ' · rename to ' + s.label : '') +
          (s.beat !== was.beat ? ' · arrive at beat ' + s.beat + ' instead of ' + was.beat : ''),
      );
    },
  },
);
const deleteSet = ability(
  'deleteSet',
  { set: ref },
  {
    refs: { set: 'set' },
    about: '{"op":"deleteSet","set":"‹set›"} deletes a formation. People move straight on to the next one.',
    run(d, a) {
      const s = find(d.show.drill, a.set);
      d.show.drill = d.show.drill.filter((x) => x !== s);
      d.touch(s.beat);
      d.say('Delete formation ' + s.label + ' · beat ' + s.beat);
    },
  },
);

// ------------------------------------------------------------ markers, tempo and music

const deleteMarker = ability(
  'deleteMarker',
  { marker: ref },
  {
    refs: { marker: 'mark' },
    about: '{"op":"deleteMarker","marker":"‹mark›"} deletes a marker. A remote cue that used it is cleared.',
    run(d, a) {
      const { show } = d;
      const m = find(show.marks, a.marker);
      const cues = CUE_SLOTS.filter((slot) => show.cues[slot] === m.id);
      for (const slot of cues) show.cues[slot] = null;
      show.marks = show.marks.filter((x) => x !== m);
      d.say(
        'Delete marker ' + m.label + (cues.length ? ' · cue ' + cues.join(', ') + ' then starts nothing' : ''),
      );
    },
  },
);
const cue = ability(
  'cue',
  { cue: z.enum(CUE_SLOTS), marker: ref.nullable() },
  {
    refs: { marker: 'mark' },
    about: '{"op":"cue","cue":"B","marker":"‹mark›"} points a remote button at a marker. "marker":null clears it.',
    run(d, a) {
      const m = a.marker === null ? null : find(d.show.marks, a.marker);
      d.show.cues[a.cue] = m?.id ?? null;
      d.say(
        m ? 'Cue ' + a.cue + ' starts at ' + m.label + ' · beat ' + m.beat : 'Cue ' + a.cue + ' starts nothing',
      );
    },
  },
);
const deleteTempo = ability(
  'deleteTempo',
  { beat },
  {
    about:
      '{"op":"deleteTempo","beat":32} deletes the tempo change at that beat, so the one before it carries on. The tempo at beat 0 stays.',
    run(d, a) {
      const { show } = d;
      if (a.beat === 0) throw new PlanError('A show always has a tempo at beat 0. Change it with tempo.');
      if (!show.tempo.some((t) => t.startBeat === a.beat))
        throw new PlanError('There is no tempo change at beat ' + a.beat + '.', { code: 'unknown_ref' });
      const before = clockOf(show);
      show.tempo = show.tempo.filter((t) => t.startBeat !== a.beat);
      d.say('Delete the tempo change at beat ' + a.beat);
      const problems = holdHits(show, before);
      if (show.music?.moments.some((m) => m.keeps === 'time'))
        d.say('Keep fixed hits and the lights on them at their recording time', ...problems);
    },
  },
);
const short = label.max(60);
const role = z.enum(phraseRoles as unknown as [string, ...string[]]);
const checkPhrase = (show: Show, p: Pick<Phrase, 'start' | 'end'>) => {
  if (p.end <= p.start) throw new PlanError('A phrase has to end after it starts.');
  if (p.end > show.lengthBeats) throw new PlanError('A phrase has to end inside the show.');
};
const phrase = ability(
  'phrase',
  {
    phrase: ref.optional(),
    name: short.optional(),
    from: beat.optional(),
    to: beat.optional(),
    role: role.nullable().optional(),
  },
  {
    refs: { phrase: 'phrase' },
    makes: 'phrase',
    about:
      '{"op":"phrase","name":"Verse 1","from":16,"to":48,"role":"Build"} marks a passage of the music. role is optional: ' +
      phraseRoles.join(', ') +
      '. With "phrase":"‹phrase›" it changes one, and you give only what changes.',
    run(d, a) {
      const { show } = d;
      const old = a.phrase === undefined ? null : find(show.music?.phrases ?? [], a.phrase);
      if (!old) {
        if (!a.name || a.from === undefined || a.to === undefined)
          throw new PlanError('Give a phrase a name, from and to.');
        checkPhrase(show, { start: a.from, end: a.to });
        attempt(
          'The show has no room for another phrase.',
          () =>
            addPhrase(show, null, {
              id: newId('phrase'),
              label: a.name!,
              start: a.from!,
              end: a.to!,
              ...(a.role && { role: a.role }),
            }),
          'budget_exceeded',
        );
        d.say('Mark phrase ' + a.name + ' · beats ' + a.from + '–' + a.to + (a.role ? ' · ' + a.role : ''));
        return;
      }
      if (a.name === undefined && a.from === undefined && a.to === undefined && a.role === undefined)
        throw new PlanError('Say what to change about the phrase.');
      const was = old.label;
      if (a.name !== undefined) old.label = a.name;
      if (a.from !== undefined) old.start = a.from;
      if (a.to !== undefined) old.end = a.to;
      if (a.role) old.role = a.role;
      else if (a.role === null) delete old.role;
      checkPhrase(show, old);
      show.music!.phrases.sort((x, y) => x.start - y.start);
      d.say(
        'Change phrase ' +
          was +
          (old.label !== was ? ' · rename to ' + old.label : '') +
          ' · beats ' +
          old.start +
          '–' +
          old.end +
          (old.role ? ' · ' + old.role : ''),
      );
    },
  },
);
const deletePhrase = ability(
  'deletePhrase',
  { phrase: ref },
  {
    refs: { phrase: 'phrase' },
    about: '{"op":"deletePhrase","phrase":"‹phrase›"} deletes a phrase. The music and lights stay.',
    run(d, a) {
      const p = find(d.show.music?.phrases ?? [], a.phrase);
      d.show.music!.phrases = d.show.music!.phrases.filter((x) => x !== p);
      d.say('Delete phrase ' + p.label);
    },
  },
);
const momentKind = z.enum(['hit', 'start', 'release', 'end']);
const moment = ability(
  'moment',
  {
    moment: ref.optional(),
    name: short.optional(),
    kind: momentKind.optional(),
    beat: beat.optional(),
    seconds: beat.optional(),
    keeps: z.enum(['time', 'count']).optional(),
  },
  {
    refs: { moment: 'moment' },
    makes: 'moment',
    about:
      '{"op":"moment","name":"Big hit","kind":"hit","beat":64} marks one point in the music that has to be right. kind is hit, start, release or end [hit]. Give a beat, or "seconds" into the recording. keeps time holds its place in the recording when the tempo changes, and count follows the beat [time with seconds, count with beat]. With "moment":"‹moment›" it changes one. You cannot hear the music, so say that the user should listen to it.',
    run(d, a) {
      const { show } = d;
      if (a.beat !== undefined && a.seconds !== undefined) throw new PlanError('Give a moment a beat or seconds.');
      const old = a.moment === undefined ? null : find(show.music?.moments ?? [], a.moment);
      const timed = a.beat !== undefined || a.seconds !== undefined;
      if (!old && (!a.name || !timed)) throw new PlanError('Give a moment a name, and a beat or seconds.');
      if (old && !timed && !a.name && !a.kind && !a.keeps)
        throw new PlanError('Say what to change about the moment.');
      const tm = tempoMapOf(show.tempo);
      const keeps = a.keeps ?? old?.keeps ?? (a.seconds === undefined ? 'count' : 'time');
      const at =
        timed || (a.keeps && a.keeps !== old?.keeps)
          ? (() => {
              const b =
                a.beat ??
                (a.seconds === undefined
                  ? momentBeat(show, old!)
                  : tm.msToBeat(Math.max(0, a.seconds * 1000 - offsetOf(show))));
              const ms = a.seconds === undefined ? tm.beatToMs(b) + offsetOf(show) : a.seconds * 1000;
              if (keeps === 'time' && ms < 0)
                throw new PlanError('That moment comes before the recording starts.');
              return keeps === 'time' ? Math.round(ms) : +b.toFixed(6);
            })()
          : old!.at;
      const was = old?.label;
      if (old) {
        Object.assign(old, { keeps, at, ...(a.name && { label: a.name }), ...(a.kind && { kind: a.kind }) });
        // Nobody has listened to where it is now.
        if (timed) delete old.recording;
      } else
        attempt(
          'The show has no room for another moment.',
          () => addMoment(show, null, { id: newId('moment'), label: a.name!, kind: a.kind ?? 'hit', keeps, at }),
          'budget_exceeded',
        );
      const now = old ?? show.music!.moments.at(-1)!;
      d.say(
        (old
          ? 'Change moment ' + was + (now.label !== was ? ' · rename to ' + now.label : '')
          : 'Mark moment ' + now.label) +
          ' · ' +
          now.kind +
          ' · beat ' +
          +momentBeat(show, now).toFixed(3) +
          ' · keeps its ' +
          now.keeps +
          (timed && show.audio ? ' · listen to check it' : ''),
      );
    },
  },
);
const deleteMoment = ability(
  'deleteMoment',
  { moment: ref },
  {
    refs: { moment: 'moment' },
    about: '{"op":"deleteMoment","moment":"‹moment›"} deletes a moment. The music and lights stay.',
    run(d, a) {
      const m = find(d.show.music?.moments ?? [], a.moment);
      d.show.music!.moments = d.show.music!.moments.filter((x) => x !== m);
      d.say('Delete moment ' + m.label);
    },
  },
);
const rename = ability(
  'rename',
  { name: label },
  {
    about: '{"op":"rename","name":"Fall show"} renames the show.',
    run(d, a) {
      d.say('Rename the show from “' + d.show.name + '” to “' + a.name + '”');
      d.show.name = a.name;
    },
  },
);

export const showAbilities = [
  performer,
  editPerformer,
  removePerformers,
  numberProps,
  section,
  removeSection,
  editGroup,
  removeGroup,
  groupSections,
  editTrack,
  deleteTrack,
  arrange,
  editSet,
  deleteSet,
  deleteMarker,
  cue,
  deleteTempo,
  phrase,
  deletePhrase,
  moment,
  deleteMoment,
  rename,
];
