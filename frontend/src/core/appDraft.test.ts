import { describe, expect, it } from 'vitest';
import tools from '../../../internal/access/tools.json';
import { AccessError, refs, type ListedEffect, type Sharing } from './access';
import { animations } from './animation';
import { describeAppDraft, describeDraft, parseDraft, planAppDraft } from './appDraft';
import { startCustom } from './customEffect';
import { showBinary } from './binary';
import { compileShow } from './compile';
import type { Show } from './model';
import { productionShow } from './production.fixture';
import { routes } from './props';
import { planProposal } from './proposals';
import { parseShow, serializeShow } from './schema';
import { afterglow, openingShow, shapes, starter } from './studio';

const off: Sharing = { names: false, positions: false, drafts: true, playback: false };
const on: Sharing = { ...off, names: true, positions: true };
const steps = [
  { length: 12, effect: 'chase', color: '#0077FF' },
  { length: 4, effect: 'solid', color: '#FFD700' },
];
// Trio 1 is the first group after the full ensemble. Found the way an app would.
const trio = (show: Show) => 'group' + (show.groups.findIndex((g) => g.id === 'trio1') + 1);
const finale = (show: Show) => [
  { op: 'track', name: 'Trio 1 finale', group: trio(show) },
  { op: 'lighting', track: 'Trio 1 finale', start: 48, steps, saveAs: 'Blue and gold' },
];
const kept: ListedEffect[] = [
  {
    ref: 'effect1',
    mine: true,
    item: {
      id: 'saved-comet',
      kind: 'effect',
      name: 'Private comet',
      note: '',
      versions: [{ leds: 60, look: { effect: 'custom', params: {}, custom: startCustom('Traveling light') } }],
    },
  },
];
const refusal = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    if (e instanceof AccessError) return e;
    throw e;
  }
  throw Error('It was accepted');
};

describe('drafts from an outside AI app', () => {
  it('makes the same finale as the built-in route', () => {
    const base = openingShow();
    const before = structuredClone(base);
    const draft = planAppDraft(base, finale(base), off);
    const built = planProposal(base, [
      { op: 'track', name: 'Trio 1 finale', group: 'trio1' },
      { op: 'lighting', track: 'Trio 1 finale', start: 48, steps, saveAs: 'Blue and gold' },
    ]);
    expect(showBinary(compileShow(draft.show).wire)).toEqual(showBinary(compileShow(built.show).wire));
    expect(draft.changes).toEqual(built.changes);
    expect(base).toEqual(before);
    expect(describeDraft(base, draft, off)).toMatchObject({
      lighting: { newClips: 2, changedClips: { total: 0 }, performers: { total: 3 } },
      newTracks: 1,
      newSequences: 1,
      limits: { events: { before: 21, after: 23, most: 512 }, bytes: { before: 2932, after: 3036 } },
      cueTimesMs: { before: [0, 8000, 16000, 24000], after: [0, 8000, 16000, 24000] },
      canExport: { before: true, after: true },
      newIssues: { total: 0 },
    });
    // It says which lighting it hides.
    const covered = describeDraft(base, draft, off).lighting.coveredClips.first;
    expect(covered.map((ref) => base.clips[+ref.slice(4) - 1]!.effect)).toEqual(['energy']);
    expect(describeDraft(base, draft, off)).not.toHaveProperty('changes');
    expect(describeDraft(base, draft, on)).toHaveProperty('changes', draft.changes);
  });

  it('documents every operation with an example that works', () => {
    const tool = tools.find((t) => t.name === 'studio_propose')!;
    const actions = (tool.inputSchema.properties as Record<string, { description?: string; items?: unknown }>)
      .actions!;
    const ops = (actions.items as { properties: { op: { enum: string[] } } }).properties.op.enum;
    const text = actions.description!;
    const examples = text
      .split('\n')
      .filter((l) => l.startsWith('{'))
      .map((l) => {
        for (let end = l.indexOf('}'); end >= 0; end = l.indexOf('}', end + 1))
          try {
            return JSON.parse(l.slice(0, end + 1)) as { op: string; sequence?: string };
          } catch {
            // Not the whole object yet.
          }
        throw Error('No example in ' + l);
      });
    expect(examples.map((e) => e.op).sort()).toEqual([...ops].sort());
    const base = openingShow();
    const light = examples.find((e) => e.op === 'lighting')!;
    for (const e of examples)
      expect(
        planAppDraft(base, e.op === 'place' ? [light, e] : [e], on, kept).changes.length,
        e.op,
      ).toBeGreaterThan(0);
    for (const word of [...shapes, ...animations, ...Object.keys(routes)]) expect(text).toContain(word);
    // The planner knows no operation that the app is not told about.
    const wrong = refusal(() => planAppDraft(base, [{ op: 'save' }], off));
    for (const op of wrong.message.match(/'([a-zA-Z]+)'/g) ?? [])
      if (op !== "'save'") expect(ops).toContain(op.slice(1, -1));
  });

  it('takes refs, never names or saved IDs, and says the same whether or not a name exists', () => {
    const base = openingShow();
    const say = (group: string) => {
      const e = refusal(() => planAppDraft(base, [{ op: 'track', name: 'New', group }], off));
      return [e.code, e.message, e.next];
    };
    const nobody = say('Nobody has this name');
    expect(nobody[0]).toBe('unknown_ref');
    for (const group of [base.groups[1]!.id, base.groups[1]!.name, 'group99', 'person1', '__proto__'])
      expect(say(group)).toEqual(nobody);
    // A new name that is taken gets a number, and the answer does not reveal it.
    const taken = planAppDraft(base, [{ op: 'track', name: base.tracks[0]!.name, group: 'group1' }], off);
    expect(taken.show.tracks[0]!.name).toBe(base.tracks[0]!.name + ' 2');
    const free = planAppDraft(base, [{ op: 'track', name: 'Free', group: 'group1' }], off);
    expect(describeDraft(base, taken, off)).toEqual(describeDraft(base, free, off));
    for (const name of ['track1', 'Person2'])
      expect(refusal(() => planAppDraft(base, [{ op: 'track', name, group: 'group1' }], off)).code).toBe(
        'bad_request',
      );
  });

  it('follows names made earlier in the draft, even when Studio had to change them', () => {
    const base = openingShow();
    const name = base.tracks[0]!.name;
    const { show } = planAppDraft(
      base,
      [
        { op: 'group', name: base.groups[0]!.name, performers: ['person1', 'person2'] },
        { op: 'track', name, group: base.groups[0]!.name },
        { op: 'lighting', track: name.toUpperCase(), start: 0, steps: [{ length: 4, effect: 'solid' }] },
      ],
      off,
    );
    const track = show.tracks[0]!;
    expect(show.groups.find((g) => g.id === track.groupId)!.performerIds).toEqual(
      base.performers.slice(0, 2).map((p) => p.id),
    );
    expect(show.clips.filter((c) => c.trackId === track.id)).toHaveLength(1);
    // The track that already had the name is as it was.
    expect(show.clips.slice(0, base.clips.length)).toEqual(base.clips);
  });

  it('keeps every private word out of answers and refusals', () => {
    const shows = [openingShow(), productionShow({ playable: true }), afterglow()];
    for (const base of shows) {
      base.tracks.forEach((t, i) => (t.name = 'Private track ' + i));
      base.groups.forEach((g, i) => (g.name = 'Private group ' + i));
      base.performers.forEach((p, i) => (p.label = 'Private person ' + i));
      base.profiles.forEach((p, i) => {
        p.name = 'Private prop ' + i;
        p.design?.parts.forEach((x, j) => (x.name = 'Private part ' + j));
      });
      base.drill.forEach((s, i) => (s.label = 'Private set ' + i));
      base.marks.forEach((m, i) => (m.label = 'Private mark ' + i));
      base.clips.forEach((c) => c.segments?.forEach((s, j) => (s.name = 'Private part ' + j)));
      base.tracks.at(-1)!.lock = true;
      const last = 'track' + base.tracks.length;
      const lockedClip = 'clip' + (base.clips.findIndex((c) => c.trackId === base.tracks.at(-1)!.id) + 1);
      const set = [...base.drill].sort((a, b) => a.beat - b.beat)[1];
      const solid = [{ length: 4, effect: 'solid' }];
      const out: string[] = [];
      for (const actions of [
        [{ op: 'track', name: 'New', group: 'group1' }],
        [{ op: 'track', name: 'Private track 0', group: 'group1' }],
        [{ op: 'group', name: 'Private group 0', performers: ['person1'] }],
        [{ op: 'group', name: 'New', performers: ['Private person 0'] }],
        [{ op: 'relight', clip: lockedClip, light: { effect: 'solid' } }],
        [{ op: 'relight', clip: 'clip1', part: 90, light: { effect: 'solid' } }],
        [{ op: 'lighting', track: last, start: 0, steps: solid }],
        [{ op: 'lighting', track: 'track1', start: 1e4, steps: solid }],
        [{ op: 'lighting', track: 'track1', start: 0, repeats: 64, steps: Array(20).fill(solid[0]) }],
        [
          { op: 'track', name: 'New', group: 'group1' },
          {
            op: 'lighting',
            track: 'New',
            start: 0,
            steps: [
              {
                length: 4,
                parts: [
                  { leds: 1, effect: 'solid' },
                  { leds: 2, effect: 'solid' },
                ],
              },
            ],
          },
        ],
        [{ op: 'layout', profile: 'prop1', parts: [{ name: 'A', leds: 3 }] }],
        ...(set
          ? [[{ op: 'move', beat: set.beat, counts: 9999 }], [{ op: 'move', beat: set.beat, seconds: 9999 }]]
          : []),
        [{ op: 'marker', beat: 4, name: 'Turn', cue: 'A' }],
        [{ op: 'tempo', beat: 0, bpm: 90 }],
        [
          {
            op: 'lighting',
            track: 'track1',
            start: 0,
            steps: [{ length: Math.min(64, base.lengthBeats), effect: 'solid' }],
          },
          { op: 'relight', clip: 'clip1', light: { effect: 'solid' } },
        ],
        ['Private'],
        [{ op: 'placeEffect', effect: 'effect1', track: 'track1', start: 0, length: 2 }],
        [{ op: 'placeEffect', effect: 'effect1', track: last, start: 0 }],
        [{ op: 'placeEffect', effect: 'Private comet', track: 'track1', start: 0 }],
        [{ op: 'placeEffect', effect: 'effect1', track: 'track1', start: 1e4 }],
        [{ op: 'clip', clip: 'clip1', length: 1e4 }],
        [{ op: 'clip', clip: 'clip1', length: 1 }],
        [{ op: 'clip', clip: lockedClip, start: 0 }],
        [{ op: 'editMarker', marker: 'mark1', name: 'New' }],
        [{ op: 'editMarker', marker: 'Private mark 0', beat: 3 }],
        [{ op: 'shorten', length: 8 }],
        [{ op: 'newEffect', name: 'Comet', design: { color: { stops: [] } } }],
        [{ op: 'extend', length: 1 }],
      ] as unknown[][])
        try {
          out.push(JSON.stringify(describeDraft(base, planAppDraft(base, actions, off, kept), off)));
        } catch (e) {
          expect(e).toBeInstanceOf(AccessError);
          out.push((e as AccessError).message + ' ' + (e as AccessError).next);
        }
      expect(out.join('\n')).not.toMatch(/private/i);
      for (const id of [...base.clips, ...base.tracks, ...base.performers].map((x) => x.id))
        if (id.length > 6) expect(out.join('\n')).not.toContain(id);
    }
  });

  it('refuses locked tracks, positions nobody shared and impossible sizes with a reason to act on', () => {
    const base = openingShow();
    base.tracks[0]!.lock = true;
    const code = (action: object, sharing = off) => refusal(() => planAppDraft(base, [action], sharing)).code;
    const solid = { length: 0.5, effect: 'solid' };
    expect(code({ op: 'lighting', track: 'track1', start: 0, steps: [solid] })).toBe('locked_track');
    base.tracks[0]!.lock = false;
    expect(code({ op: 'lighting', track: 'track1', start: 0, repeats: 64, steps: Array(20).fill(solid) })).toBe(
      'budget_exceeded',
    );
    const move = { op: 'position', beat: 16, performer: 'person1', x: 30, y: 20 };
    expect(code(move)).toBe('not_shared');
    expect(planAppDraft(base, [move], on).changes).toHaveLength(1);
    expect(code({ op: 'relight', clip: 'clip1', light: { effect: 'nonsense' } })).toBe('bad_change');
    expect(refusal(() => planAppDraft(base, Array(97).fill(move), on)).message).toMatch(/at most 96/);
  });

  it('chooses a part by its number, and borrows part names from the prop', () => {
    const base = productionShow({ playable: true });
    const at = base.clips.findIndex((c) => c.segments && !c.segments.some((s) => s.later));
    const clip = base.clips[at]!;
    const { show } = planAppDraft(
      base,
      [{ op: 'relight', clip: 'clip' + (at + 1), part: 2, light: { effect: 'solid', color: '#123456' } }],
      off,
    );
    const next = show.clips.find((c) => c.id === clip.id)!.segments!;
    expect(next[1]!.params.color).toBe('#123456');
    expect(next.filter((_, i) => i !== 1)).toEqual(clip.segments!.filter((_, i) => i !== 1));

    const track = base.tracks.findIndex((t) => t.id === clip.trackId);
    const parts = base.profiles[0]!.design!.parts;
    const dark = (i: number) => ({ leds: parts[i]!.leds, effect: 'solid', color: '#000000' });
    const lit = planAppDraft(
      base,
      [
        {
          op: 'lighting',
          track: 'track' + (track + 1),
          start: clip.start,
          steps: [{ length: Math.min(4, clip.length), parts: parts.map((_, i) => dark(i)) }],
        },
      ],
      off,
    ).show.clips.at(-1)!;
    expect(lit.segments!.map((s) => s.name)).toEqual(parts.map((p) => p.name));
  });

  it('cleans what an app writes for a person', () => {
    const ask = { request: 'a1', actions: [{}] };
    expect(parseDraft({ ...ask, explanation: ' Gold\u202e \n\t finish\u0007 ' }).explanation).toBe('Gold finish');
    for (const wrong of [
      { ...ask, request: '' },
      { ...ask, request: 'has spaces' },
      { ...ask, request: 'x'.repeat(81) },
      { ...ask, explanation: 'x'.repeat(601) },
      { ...ask, actions: [] },
      { ...ask, actions: 'all' },
      { ...ask, replaces: 4 },
    ])
      expect(refusal(() => parseDraft(wrong)).code).toBe('bad_request');
    const { show } = planAppDraft(
      openingShow(),
      [{ op: 'track', name: 'Tidy\u202e  name', group: 'group1' }],
      off,
    );
    expect(show.tracks[0]!.name).toBe('Tidy name');
  });
});

describe('abilities an app would otherwise work around', () => {
  const comet = {
    color: {
      stops: [
        { at: 0, color: '#FFFFFF' },
        { at: 100, color: '#0044FF' },
      ],
      along: 'head',
    },
    motion: { clock: { value: 2, unit: 'seconds' }, head: 3, trail: 24, fade: 'slow', tail: 0, rest: 0 },
    brightness: { high: 200 },
  };
  const code = (base: Show, ...actions: object[]) => refusal(() => planAppDraft(base, actions, off, kept));

  it('starts a show with sequential prop IDs, and builds on it in the same draft', () => {
    const open = openingShow();
    const draft = planAppDraft(
      open,
      [
        { op: 'newShow', name: 'Fall\u202e show', performers: 25, sections: 3, bpm: 100, seconds: 90 },
        { op: 'marker', beat: 40, name: 'Drop', cue: 'B' },
        { op: 'lighting', track: 'track2', start: 0, steps },
        { op: 'relight', clip: 'clip1', light: { effect: 'solid' } },
      ].slice(0, 3),
      off,
    );
    expect(draft.newShow).toBe(true);
    const { show } = draft;
    expect(show).toMatchObject({ name: 'Fall show', lengthBeats: 150, tempo: [{ startBeat: 0, bpm: 100 }] });
    expect(show.performers.map((p) => p.propId)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(show.sections).toHaveLength(3);
    expect(show.tracks.map((t) => show.groups.find((g) => g.id === t.groupId)!.performerIds.length)).toEqual([
      9, 8, 8,
    ]);
    expect(show.clips.map((c) => c.trackId)).toEqual([show.tracks[1]!.id, show.tracks[1]!.id]);
    expect(show.cues.B).toBe(show.marks.find((m) => m.label === 'Drop')!.id);
    expect(parseShow(serializeShow(show))).toEqual(show);
    expect(draft.changes[0]).toBe('New show “Fall show” · 150 beats at 100 BPM · 1:30');
    expect(describeAppDraft(open, draft, off)).toMatchObject({
      newShow: true,
      performers: 25,
      propIds: { first: 1, last: 25 },
      sections: 3,
      durationMs: 90000,
      canExport: true,
    });
    // On its own it is what New show makes.
    expect(planAppDraft(open, [{ op: 'newShow', name: 'A', performers: 18, beats: 64 }], off).show).toEqual({
      ...starter('A', 18, 1, 120, 64),
      drill: [expect.objectContaining({ label: 'Trios', beat: 0 })],
    });
    for (const wrong of [
      { performers: 0, beats: 4 },
      { performers: 225, beats: 4 },
      { performers: 2, sections: 3, beats: 4 },
      { performers: 2 },
      { performers: 2, beats: 4, seconds: 4 },
      { performers: 2, beats: 4, bpm: 401 },
      { performers: 2, beats: 4, file: 'C:/x' },
    ])
      expect(code(open, { op: 'newShow', name: 'A', ...wrong }).code).toBe('bad_request');
    expect(
      code(open, { op: 'extend', length: 200 }, { op: 'newShow', name: 'A', performers: 2, beats: 4 }).message,
    ).toMatch(/first action/);
    // Refs from the open show mean nothing in the new one.
    expect(
      code(open, { op: 'newShow', name: 'A', performers: 2, beats: 4 }, { op: 'clip', clip: 'clip1', start: 1 })
        .code,
    ).toBe('unknown_ref');
  });

  it('makes a custom effect with every control, saves it and places it by name', () => {
    const base = openingShow();
    const draft = planAppDraft(
      base,
      [
        { op: 'newEffect', name: 'Comet', design: comet, keep: true },
        { op: 'placeEffect', effect: 'comet', track: 'track1', start: 4, length: 6 },
      ],
      off,
    );
    const [item] = draft.show.library!;
    expect(draft.keeps).toEqual([item!.id]);
    const clip = draft.show.clips.at(-1)!;
    expect(clip).toMatchObject({ start: 4, length: 6, effect: 'custom', saved: { id: item!.id, version: 1 } });
    expect(clip.custom).toEqual({
      name: 'Comet',
      color: {
        stops: [
          { at: 0, color: '#FFFFFF', name: '' },
          { at: 100, color: '#0044FF', name: '' },
        ],
        along: 'head',
        softness: 100,
        size: null,
        loop: false,
        clock: null,
        backward: false,
      },
      motion: {
        clock: { value: 2, unit: 'seconds' },
        reverse: false,
        head: 3,
        trail: 24,
        fade: 'slow',
        peak: 255,
        tail: 0,
        rest: 0,
        closed: false,
      },
      brightness: { high: 200, low: 200, clock: null },
    });
    expect(parseShow(serializeShow(draft.show))).toEqual(draft.show);
    expect(describeDraft(base, draft, off)).toMatchObject({
      newEffects: 1,
      keptInMyEffects: 1,
      canExport: { after: true },
    });
    // Mistakes name the control.
    const design = (over: object) =>
      code(base, { op: 'newEffect', name: 'X', design: { ...comet, ...over } }).message;
    expect(design({ color: { stops: [{ at: 0, color: 'red' }] } })).toMatch(
      /design\.color\.stops\.0\.color.*#RRGGBB/,
    );
    expect(design({ motion: { ...comet.motion, trail: -1 } })).toMatch(/design\.motion\.trail/);
    expect(design({ glow: 3 })).toMatch(/glow/);
    expect(
      code(base, {
        op: 'lighting',
        track: 'track1',
        start: 0,
        steps: [{ length: 4, effect: 'custom', design: { color: { stops: [{ at: 0, color: 'red' }] } } }],
      }).message,
    ).toMatch(/steps\.0\.design\.color\.stops\.0\.color/);
  });

  it('puts a design on steps, parts and clips that are already there', () => {
    const base = openingShow();
    const lit = planAppDraft(
      base,
      [
        {
          op: 'lighting',
          track: 'track1',
          start: 0,
          steps: [
            { length: 4, effect: 'custom', design: comet },
            {
              length: 4,
              parts: [
                { leds: 82, effect: 'custom', design: comet },
                { leds: 82, effect: 'solid' },
              ],
            },
          ],
        },
      ],
      off,
    ).show;
    const [whole, split] = lit.clips.slice(-2);
    expect(whole!.custom!.motion!.trail).toBe(24);
    expect(split!.segments!.map((s) => !!s.custom)).toEqual([true, false]);
    // Reading, changing and sending back keeps the name the app was not told.
    whole!.custom!.name = 'Private';
    const ref = refs(lit).clip.get(whole!.id)!;
    const next = planAppDraft(
      lit,
      [
        {
          op: 'relight',
          clip: ref,
          light: { effect: 'custom', design: { ...comet, motion: { ...comet.motion, trail: 5 } } },
        },
      ],
      off,
    ).show.clips.find((c) => c.id === whole!.id)!;
    expect(next).toEqual({
      ...whole,
      custom: { ...whole!.custom!, motion: { ...whole!.custom!.motion!, trail: 5 } },
    });
  });

  it('places a kept effect by its ref, fitted to the props and copied into the show once', () => {
    const base = openingShow();
    const place = (start: number, more = {}) => ({
      op: 'placeEffect',
      effect: 'effect1',
      track: 'track1',
      start,
      ...more,
    });
    const { show } = planAppDraft(base, [place(0, { length: 2, repeats: 2 }), place(8)], off, kept);
    const added = show.clips.filter((c) => c.custom);
    expect(added.map((c) => [c.start, c.length])).toEqual([
      [0, 2],
      [2, 2],
      [8, 16],
    ]);
    expect(show.library).toHaveLength(1);
    expect(added.every((c) => c.saved!.id === 'saved-comet' && c.saved!.fit.leds === 164)).toBe(true);
    // Names and saved IDs do not find it.
    for (const effect of ['saved-comet', 'Private comet', 'effect9'])
      expect(code(base, { op: 'placeEffect', effect, track: 'track1', start: 0 }).code).toBe('unknown_ref');
    // Without a length it stops with the show.
    expect(planAppDraft(base, [place(60)], off, kept).show.clips.at(-1)).toMatchObject({ start: 60, length: 4 });
    expect(code(base, place(60, { length: 5 })).message).toMatch(/past the end/);
  });

  it('moves and resizes a clip without touching anything it plays', () => {
    const base = productionShow({ playable: true });
    const at = base.clips.findIndex((c) => c.segments?.some((s) => s.custom || s.later));
    const clip = base.clips[at < 0 ? 0 : at]!;
    const ref = refs(base).clip.get(clip.id)!;
    const run = (more: object) => planAppDraft(base, [{ op: 'clip', clip: ref, ...more }], off).show;
    const place = { start: clip.start + 0.5, length: clip.length / 2 };
    const show = run(place);
    expect(show.clips.find((c) => c.id === clip.id)).toEqual({ ...clip, ...place });
    expect(show.clips.filter((c) => c.id !== clip.id)).toEqual(base.clips.filter((c) => c.id !== clip.id));
    expect(run({ length: clip.length / 4 }).clips.find((c) => c.id === clip.id)!.start).toBe(clip.start);
    const opening = openingShow();
    const only = (more: object) => code(opening, { op: 'clip', clip: 'clip1', ...more });
    expect(only({}).message).toMatch(/new start, length or track/);
    expect(only({ start: 63.9 }).message).toMatch(/after the show ends/);
    expect(only({ length: 0.1 }).code).toBe('bad_change');
    opening.tracks.forEach((t) => (t.lock = true));
    expect(only({ start: 1 }).code).toBe('locked_track');
  });

  it('moves a clip to another track, and says when it overlaps', () => {
    const base = openingShow();
    const draft = planAppDraft(
      base,
      [
        { op: 'track', name: 'Accent', group: 'group1' },
        { op: 'clip', clip: 'clip1', track: 'Accent' },
      ],
      off,
    );
    expect(draft.show.clips[0]).toEqual({ ...base.clips[0], trackId: draft.show.tracks[0]!.id });
    const over = planAppDraft(base, [{ op: 'clip', clip: 'clip2', start: base.clips[1]!.start - 1 }], off);
    expect(describeDraft(base, over, off).newIssues.first.map((d) => d.code)).toContain('overlap');
  });

  it('shortens a show, keeps what no longer fits and counts it', () => {
    const base = openingShow();
    const draft = planAppDraft(base, [{ op: 'shorten', length: 40 }], off);
    expect(draft.show).toEqual({ ...base, lengthBeats: 40 });
    expect(describeDraft(base, draft, off)).toMatchObject({
      lengthBeats: { before: 64, after: 40 },
      afterTheEnd: {
        clips: base.clips.filter((c) => c.start >= 40).length,
        marks: base.marks.filter((m) => m.beat >= 40).length,
      },
    });
    expect(draft.changes.length).toBeGreaterThan(1);
    // Making it longer again brings everything back.
    expect(planAppDraft(draft.show, [{ op: 'extend', length: 64 }], off).show).toEqual(base);
    expect(code(base, { op: 'shorten', length: 64 }).message).toMatch(/must shorten/);
    // Split strips after the end once stopped Studio, by hand as well.
    const production = productionShow({ playable: true });
    const short = planAppDraft(production, [{ op: 'shorten', length: 8 }], off).show;
    expect(short.clips.some((c) => c.segments && c.start >= 8)).toBe(true);
    expect(() => compileShow(short)).not.toThrow();
  });

  it('renames and moves a marker that keeps its cue', () => {
    const base = openingShow();
    const at = base.marks.findIndex((m) => m.id === base.cues.B);
    const marker = 'mark' + (at + 1);
    const draft = planAppDraft(base, [{ op: 'editMarker', marker, name: 'Drop', beat: 20 }], off);
    expect(draft.show.marks[at]).toEqual({ id: base.marks[at]!.id, label: 'Drop', beat: 20 });
    expect(draft.show.cues).toEqual(base.cues);
    expect(draft.changes[0]).toMatch(/rename to Drop · move from beat 16 to 20 · keeps cue B/);
    expect(describeDraft(base, draft, off)).toMatchObject({
      changedMarks: { total: 1, first: [marker] },
      cueTimesMs: { after: [0, 10000, 16000, 24000] },
    });
    // Two can trade places, but not end up together.
    const [a, b] = base.marks;
    const swap = [
      { op: 'editMarker', marker: 'mark1', beat: b!.beat },
      { op: 'editMarker', marker: 'mark2', beat: a!.beat },
    ];
    expect(
      planAppDraft(base, swap, off)
        .show.marks.slice(0, 2)
        .map((m) => m.beat),
    ).toEqual([b!.beat, a!.beat]);
    expect(code(base, swap[0]!).message).toMatch(/Two markers/);
    expect(code(base, { op: 'editMarker', marker: 'mark1', beat: 64 }).message).toMatch(/before the end/);
    expect(code(base, { op: 'editMarker', marker: 'mark1' }).message).toMatch(/name or beat/);
  });
});
