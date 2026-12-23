import { describe, expect, it } from 'vitest';
import tools from '../../../internal/access/tools.json';
import { AccessError, type Sharing } from './access';
import { animations } from './animation';
import { describeDraft, parseDraft, planAppDraft } from './appDraft';
import { showBinary } from './binary';
import { compileShow } from './compile';
import type { Show } from './model';
import { productionShow } from './production.fixture';
import { routes } from './props';
import { planProposal } from './proposals';
import { afterglow, openingShow, shapes } from './studio';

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
      expect(planAppDraft(base, e.op === 'place' ? [light, e] : [e], on).changes.length).toBeGreaterThan(0);
    for (const word of [...shapes, ...animations, ...Object.keys(routes)]) expect(text).toContain(word);
    // The planner knows no operation that the app is not told about.
    const wrong = refusal(() => planAppDraft(base, [{ op: 'save' }], off));
    for (const op of wrong.message.match(/'([a-z]+)'/g) ?? [])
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
        [{ op: 'extend', length: 1 }],
      ] as unknown[][])
        try {
          out.push(JSON.stringify(describeDraft(base, planAppDraft(base, actions, off), off)));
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
