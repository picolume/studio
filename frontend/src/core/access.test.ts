import { describe, expect, it } from 'vitest';
import tools from '../../../internal/access/tools.json';
import {
  AccessError,
  accessTopics,
  answerAccess,
  PAGE,
  plainIssues,
  savedEffects,
  type AccessSnapshot,
  type Sharing,
} from './access';
import compilerSource from './compile.ts?raw';
import { compileShow } from './compile';
import { startCustom } from './customEffect';
import { effectDesign } from './effectDesign';
import type { Show } from './model';
import type { Reusable } from './myEffects';
import { productionShow } from './production.fixture';
import { activeClip, buildFrameContext } from './render';
import { afterglow, openingShow, starter } from './studio';
import { tempoMapOf } from './tempo';

const closed: Sharing = { names: false, positions: false, drafts: false, playback: false };
const open: Sharing = { names: true, positions: true, drafts: false, playback: false };
const snap = (show: Show, mine: Reusable[] = []): AccessSnapshot => ({
  document: 'show_1',
  revision: 4,
  dirty: true,
  dragging: false,
  show,
  result: compileShow(show),
  context: { playheadMs: 1000, selection: { trackId: null, clipIds: [] } },
  effects: savedEffects(show, mine, (id) => 'effect' + (order.indexOf(id) + 1 || order.push(id))),
});
const order: string[] = [];
const saved = (id: string, name: string, custom = startCustom('Soft ribbon')): Reusable => ({
  id,
  kind: 'effect',
  name,
  note: 'Private note',
  versions: [{ leds: 164, look: { effect: 'custom', params: {}, custom: { ...custom, name } } }],
});
const pin = { document: 'show_1', revision: 4 };
// Read as the app would, from the JSON it receives.
const ask = (show: AccessSnapshot, tool: string, args: object, sharing = closed) =>
  JSON.parse(JSON.stringify(answerAccess(tool, args, sharing, show)));
function all(show: AccessSnapshot, args: object, sharing = closed) {
  const items: Record<string, never>[] = [];
  let cursor: string | undefined;
  let total = 0;
  do {
    const page = ask(show, 'studio_inspect', { ...pin, ...args, ...(cursor ? { cursor } : {}) }, sharing);
    expect(page.first).toBe(page.total ? items.length + 1 : 0);
    items.push(...page.items);
    expect(page.last).toBe(items.length);
    total = page.total;
    cursor = page.nextCursor;
  } while (cursor);
  expect(items).toHaveLength(total);
  return items as unknown as { ref: string; [key: string]: unknown }[];
}
const refusal = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    if (e instanceof AccessError) return e;
    throw e;
  }
  throw Error('It answered');
};

describe('reads for an outside AI app', () => {
  it('offers the topics Studio answers', () => {
    const inspect = tools.find((t) => t.name === 'studio_inspect')!;
    expect(inspect.inputSchema.properties.topic!.enum).toEqual(accessTopics);
    // Nothing is called read-only unless it is, and nothing offers to apply, save or send.
    expect(tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name)).toEqual([
      'studio_overview',
      'studio_inspect',
      'studio_check_show',
      'studio_look',
      'studio_draft_status',
    ]);
    expect(tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name)).toEqual([
      'studio_propose',
      'studio_preview',
      'studio_design_effect',
    ]);
  });

  it('briefs Field Lights', () => {
    const show = snap(openingShow());
    const o = ask(show, 'studio_overview', {});
    expect(o).toMatchObject({
      ...pin,
      durationMs: 32000,
      counts: { performers: 18, props: 18 },
      canExport: true,
      unsavedChanges: true,
    });
    expect(o.cues.map((c: { timeMs: number }) => c.timeMs)).toEqual([0, 8000, 16000, 24000]);
    expect(o.cues[3].lighting).toEqual([{ name: 'Energy', props: 18 }]);
    expect(o.name).toBeUndefined();
    const check = ask(show, 'studio_check_show', pin);
    expect(check).toMatchObject({
      canExport: true,
      limits: { events: { used: 21, most: 512 } },
      issues: { total: 0 },
    });
    expect(ask(show, 'studio_overview', {}, open).cues[3].name).toBe(
      show.show.marks.find((m) => m.id === show.show.cues.D)!.label,
    );
  });

  it('reports a cue as the props will show it, even while a track is muted', () => {
    const show = openingShow();
    show.tracks.forEach((t) => (t.mute = true));
    const o = ask(snap(show), 'studio_overview', {});
    expect(o.cues[3].lighting).toEqual([{ name: 'Energy', props: 18 }]);
  });

  // Every word in the show becomes private text, IDs included. Only fixed choices stay.
  it('keeps every word somebody typed out of answers and refusals', () => {
    const fixed = new Set(
      'effect kind unit mode color color2 direction keeps curve along fade result on lighting lap sizes follows from'.split(
        ' ',
      ),
    );
    const mark = (v: unknown, key = ''): unknown => {
      if (typeof v === 'string') return fixed.has(key) ? v : 'Private ' + v;
      if (Array.isArray(v)) return v.map((x) => mark(x, key));
      if (v && typeof v === 'object')
        return Object.fromEntries(
          Object.entries(v).map(([k, x]) => [key === 'positions' ? 'Private ' + k : k, mark(x, k)]),
        );
      return v;
    };
    for (const make of [
      () => productionShow(),
      () => productionShow({ playable: true }),
      openingShow,
      afterglow,
    ]) {
      const show = mark(make()) as Show;
      show.performers[1]!.propId = show.performers[0]!.propId; // a message that quotes two people
      show.performers[2]!.profileId = null;
      show.clips[0]!.effect = 'Private effect';
      show.observations = [
        { id: 'x', on: '2026-10-02', lighting: 'a'.repeat(16), result: 'problem', note: 'Private note' },
      ];
      const kept = mark([saved('mine', 'Kept'), saved('other', 'Other')]) as Reusable[];
      show.library = [mark(saved('in-show', 'In show')) as Reusable];
      const own = { ...startCustom('Soft ribbon'), name: 'Private ribbon' };
      own.color.stops.forEach((c) => (c.name = 'Private color'));
      const { params: _, ...clip } = show.clips[1]!;
      show.clips[1] = { ...clip, segments: undefined, keys: undefined, effect: 'custom', params: {}, custom: own };
      const s = snap(show, kept);
      const out: string[] = [];
      const keep = (run: () => unknown) => {
        try {
          out.push(JSON.stringify(run()));
        } catch (e) {
          expect(e).toBeInstanceOf(AccessError);
          out.push((e as AccessError).message + (e as AccessError).next);
        }
      };
      keep(() => ask(s, 'studio_overview', {}));
      keep(() => ask(s, 'studio_check_show', pin));
      for (const topic of accessTopics) {
        keep(() => all(s, { topic, ...(topic === 'lit' ? { beat: 20 } : {}) }));
        keep(() => ask(s, 'studio_inspect', { ...pin, topic, refs: [show.clips[0]!.id] }));
      }
      keep(() => ask(s, show.name, {}));
      keep(() => ask(s, 'studio_inspect', { ...pin, topic: show.name }));
      expect(out.join('\n')).not.toMatch(/private/i);
      expect(out.length).toBe(2 + 2 * accessTopics.length + 2);
      // The same reads do contain names once somebody shares them, but never notes.
      const named = JSON.stringify([
        ask(s, 'studio_overview', {}, open),
        all(s, { topic: 'performers' }, open),
        all(s, { topic: 'timing' }, open),
        all(s, { topic: 'myEffects' }, open),
        all(s, { topic: 'customEffects' }, open),
        ask(s, 'studio_check_show', pin, open),
      ]);
      expect(named).toContain('Private ');
      for (const name of ['Private Kept', 'Private In show', 'Private ribbon', 'Private color'])
        expect(named).toContain(name);
      for (const secret of [
        'Private note',
        show.audio?.file,
        show.audio?.name,
        show.subtitle,
        ...(show.music?.phrases ?? []).flatMap((p) => [p.brief, p.differs]),
      ])
        if (secret && secret.length > 10) expect(named).not.toContain(secret);
    }
  });

  it('gives the whole of every custom effect, in the form an app sends back', () => {
    const show = openingShow();
    const base = show.clips[0]!;
    const light = (custom: ReturnType<typeof startCustom>) => ({ effect: 'custom', params: {}, custom });
    const ribbon = startCustom('Soft ribbon'),
      pulse = startCustom('Slow pulse'),
      rise = startCustom('Rising light');
    show.library = [saved('ribbon', 'Ribbon', ribbon)];
    show.clips = [
      {
        ...base,
        keys: undefined,
        ...light(ribbon),
        saved: { id: 'ribbon', version: 1, fit: { leds: 164, lap: 'time', sizes: 'keep' } },
      },
      {
        id: 'split',
        trackId: base.trackId,
        start: 20,
        length: 8,
        effect: 'segments',
        params: {},
        segments: [
          { name: 'A', leds: 82, effect: 'solid', params: { color: '#ffffff' } },
          { name: 'B', leds: 82, ...light(pulse), later: [{ at: { value: 2, unit: 'counts' }, ...light(rise) }] },
        ],
        layers: [
          {
            id: 'l',
            name: 'Top',
            lights: [{ from: 1, to: 9 }],
            mode: 'add',
            amount: 40,
            at: 1,
            for: 2,
            unit: 'counts',
            ...light(ribbon),
          },
        ],
      },
      { ...base, id: 'plain', start: 40 },
    ];
    const s = snap(show);
    const items = all(s, { topic: 'customEffects' }) as unknown as {
      ref: string;
      designs: Record<string, unknown>[];
    }[];
    expect(items.map((x) => x.ref)).toEqual(['clip1', 'clip2']);
    expect(items[0]!.designs[0]).toMatchObject({ savedEffect: all(s, { topic: 'myEffects' })[0]!.ref });
    expect(items[1]!.designs).toMatchObject([
      { part: 2, leds: 82 },
      { part: 2, laterLook: 1, startsAfter: { value: 2, unit: 'counts' } },
      { layer: 1, lights: [{ from: 1, to: 9 }], mode: 'add', amountPercent: 40, lasts: { value: 2 } },
    ]);
    const back = items.flatMap((x) => x.designs).map((d) => effectDesign.parse(d.design));
    const unnamed = (e: typeof ribbon) => ({
      ...e,
      name: 'Custom effect',
      color: { ...e.color, stops: e.color.stops.map((c) => ({ ...c, name: '' })) },
    });
    expect(back).toEqual([ribbon, pulse, rise, ribbon].map(unnamed));
    // With names shared nothing at all is lost.
    const full = all(s, { topic: 'customEffects', refs: ['clip1'] }, open) as unknown as typeof items;
    expect(effectDesign.parse(full[0]!.designs[0]!.design)).toEqual(ribbon);
    expect(all(s, { topic: 'customEffects', from: 18, to: 30 }).map((x) => x.ref)).toEqual(['clip2']);
  });

  it('lists saved effects once each, and says when it cannot', () => {
    const show = openingShow();
    show.library = [saved('both', 'Both'), saved('show', 'Show only')];
    const s = snap(show, [saved('both', 'Both'), saved('mine', 'Mine only')]);
    const list = all(s, { topic: 'myEffects' }, open);
    expect(list.map((x) => [x.name, x.savedIn])).toEqual([
      ['Both', 'My effects on this computer'],
      ['Mine only', 'My effects on this computer'],
      ['Show only', 'this show'],
    ]);
    expect(new Set(list.map((x) => x.ref)).size).toBe(3);
    expect(
      refusal(() => ask({ ...s, effects: null }, 'studio_inspect', { ...pin, topic: 'myEffects' })).code,
    ).toBe('not_ready');
  });

  it('keeps a page of large effects small enough to send, without losing one', () => {
    const big = startCustom('Soft ribbon');
    big.color.stops = Array.from({ length: 16 }, (_, i) => ({
      at: i * 6,
      color: '#123456',
      name: 'x'.repeat(32),
    }));
    const mine = Array.from({ length: 500 }, (_, i) => saved('e' + i, 'Effect ' + i, big));
    const s = snap(openingShow(), mine);
    expect(all(s, { topic: 'myEffects' }, open)).toHaveLength(500);
    const parts = mine.slice(0, 40).map((m): Reusable => ({
      ...m,
      kind: 'layered',
      versions: [
        {
          leds: 64,
          step: {
            effect: 'segments',
            params: {},
            length: 4,
            segments: Array.from({ length: 64 }, (_, i) => ({
              name: 'P' + i,
              leds: 1,
              effect: 'custom',
              params: {},
              custom: big,
            })),
          },
        },
      ],
    }));
    const page = ask(snap(openingShow(), parts), 'studio_inspect', { ...pin, topic: 'myEffects' }, open);
    expect(JSON.stringify(page).length).toBeLessThan(1_000_000);
    expect(all(snap(openingShow(), parts), { topic: 'myEffects' }, open)).toHaveLength(40);
  });

  it('shares positions and distances only when asked to', () => {
    const show = snap(openingShow());
    const sets = all(show, { topic: 'drill' });
    expect(JSON.stringify(sets)).not.toMatch(/yards|"x"/);
    const args = { ...pin, topic: 'positions', refs: [sets[1]!.ref] };
    expect(refusal(() => ask(show, 'studio_inspect', args)).code).toBe('not_shared');
    expect(ask(show, 'studio_inspect', args, open).items[0]).toHaveProperty('x');
    expect(all(show, { topic: 'drill' }, open)[1]!.longestMoves).toHaveLength(5);
    show.show.drill[1]!.positions = {};
    expect(all(show, { topic: 'drill' })[1]!.withoutPosition).toBe(18);
  });

  it('says that names and positions are the choice of the user', () => {
    const show = snap(openingShow());
    const hidden = ask(show, 'studio_overview', {}).notShared.join('\n');
    expect(hidden).toMatch(/names and labels\. The user can turn on Names/);
    expect(hidden).toMatch(/positions and distances\. The user can turn on Positions/);
    expect(ask(show, 'studio_overview', {}, open).notShared.join('\n')).not.toMatch(/turn on/);
    const people = { ...pin, topic: 'performers' };
    expect(ask(show, 'studio_inspect', people).names).toMatch(/Not shared\. The user can turn on Names/);
    expect(ask(show, 'studio_inspect', people, open)).not.toHaveProperty('names');
    const args = { ...pin, topic: 'positions', refs: ['set1'] };
    expect(refusal(() => ask(show, 'studio_inspect', args)).next).toMatch(/turn on Positions/);
  });

  it('says whether the user allows suggestions', () => {
    const say = (sharing: Sharing) => ask(snap(openingShow()), 'studio_overview', {}, sharing).suggestions;
    expect(say(closed)).toMatchObject({ allowed: false, previews: false });
    expect(say(closed).note).toMatch(/turn on Suggest changes/);
    expect(say({ ...closed, drafts: true })).toMatchObject({ allowed: true, previews: false });
    expect(say({ ...closed, drafts: true }).note).toMatch(/Only a person can apply/);
    expect(say({ ...closed, drafts: true, playback: true }).previews).toBe(true);
  });

  it('pages through 120 people without losing one', () => {
    const show = snap(afterglow());
    const people = all(show, { topic: 'performers' });
    expect(new Set(people.map((p) => p.ref)).size).toBe(120);
    expect(ask(show, 'studio_inspect', { ...pin, topic: 'performers' }).items).toHaveLength(PAGE);
    expect(all(show, { topic: 'lit', beat: 10 })).toHaveLength(120);
    const issue = ask(show, 'studio_check_show', pin).issues.first.find(
      (d: { code: string }) => d.code === 'firmware-id',
    );
    expect(issue.performers).toMatchObject({ total: 100 });
    expect(issue.performers.first).toHaveLength(PAGE);
    const first = ask(show, 'studio_inspect', { ...pin, topic: 'performers' });
    for (const args of [
      { topic: 'lit', beat: 10, cursor: first.nextCursor },
      { topic: 'performers', cursor: '50.zzz' },
      { topic: 'performers', cursor: '-1' },
    ])
      expect(refusal(() => ask(show, 'studio_inspect', { ...pin, ...args })).code).toBe('bad_cursor');
    // A page read with names cannot continue without them.
    expect(
      refusal(() => ask(show, 'studio_inspect', { ...pin, topic: 'performers', cursor: first.nextCursor }, open))
        .code,
    ).toBe('bad_cursor');
  });

  it('explains dark props and agrees with the preview', () => {
    for (const show of [productionShow({ playable: true }), openingShow(), afterglow()]) {
      const clean = { ...show, tracks: show.tracks.map((t) => ({ ...t, mute: false, solo: false })) };
      const s = snap(show);
      const tm = tempoMapOf(show.tempo);
      for (let beat = 0; beat <= show.lengthBeats; beat += show.lengthBeats / 40) {
        const frame = buildFrameContext(clean, tm, tm.beatToMs(beat));
        const lit = all(s, { topic: 'lit', beat });
        show.performers.forEach((p, i) => {
          const clip = activeClip(frame, p.id);
          expect(lit[i]!.clip).toBe(
            clip ? 'clip' + (show.clips.findIndex((c) => c.id === clip.id) + 1) : undefined,
          );
          if (!clip) expect(lit[i]!.dark).toBeTruthy();
        });
      }
    }
    const show = openingShow();
    show.performers[0]!.propId = null;
    show.performers[1]!.profileId = null;
    show.performers[3]!.propId = show.performers[2]!.propId;
    show.groups.forEach((g) => (g.performerIds = g.performerIds.filter((id) => id !== show.performers[4]!.id)));
    const lit = all(snap(show), { topic: 'lit', beat: 1 });
    expect(lit[0]!.dark).toMatch(/prop ID/);
    expect(lit[1]!.dark).toMatch(/profile/);
    expect(lit[2]!.conflict && lit[3]!.conflict).toBeTruthy();
    expect(lit[4]!.dark).toMatch(/No track/);
    expect(all(snap({ ...show, clips: [] }), { topic: 'lit', beat: 1 })[5]!.dark).toMatch(/No clip/);
  });

  it('limits a range to what plays in it, including the start and not the end', () => {
    const show = snap(openingShow());
    const clips = all(show, { topic: 'clips', from: 16, to: 32 });
    expect(clips.length).toBeGreaterThan(0);
    for (const c of clips)
      expect((c.startBeat as number) < 32 && (c.startBeat as number) + (c.lengthBeats as number) > 16).toBe(true);
    expect(all(show, { topic: 'timing', from: 16, to: 32 }).map((x) => x.cue)).toEqual(['B']);
    const [one] = clips;
    expect(all(show, { topic: 'clips', refs: [one!.ref] })).toEqual([one]);
  });

  it('refuses old revisions, other documents and unknown input', () => {
    const show = snap(openingShow());
    const code = (tool: string, args: object) => refusal(() => ask(show, tool, args)).code;
    expect(code('studio_check_show', { ...pin, revision: 3 })).toBe('stale_revision');
    expect(code('studio_inspect', { ...pin, document: 'show_2', topic: 'clips' })).toBe('stale_revision');
    expect(code('studio_check_show', {})).toBe('bad_request');
    expect(code('studio_inspect', { ...pin, topic: 'clips', refs: ['clip99'] })).toBe('unknown_ref');
    for (const args of [
      { topic: 'everything' },
      { topic: 'clips', from: -1 },
      { topic: 'clips', from: '1' },
      { topic: 'clips', beat: 3 },
      { topic: 'tracks', from: 3 },
      { topic: 'lit' },
      { topic: 'clips', refs: 'clip1' },
      { topic: 'clips', path: 'C:/' },
      { topic: 'clips', cursor: 5 },
    ])
      expect(code('studio_inspect', { ...pin, ...args })).toBe('bad_request');
    for (const tool of ['studio_apply', '__proto__', 'studio_save']) expect(code(tool, pin)).toBe('bad_request');
    expect(refusal(() => answerAccess('studio_overview', [], closed, show)).code).toBe('bad_request');
  });

  it('has plain words for every check, and never calls an empty show ready', () => {
    const codes = [...compilerSource.matchAll(/code: '([a-z-]+)'/g)].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(15);
    for (const code of codes) expect(plainIssues).toHaveProperty(code);
    const empty = ask(snap(starter('Empty', 18, 1, 120, 64)), 'studio_check_show', pin);
    expect(empty.canExport).toBe(false);
    expect(empty.issues.first[0].message).toBe(plainIssues['no-events']);
    expect(empty.unlit.first[0]).toMatchObject({ startMs: 0, performers: 18 });
    expect(empty.notChecked[0]).toMatch(/receiver/);
  });
});
