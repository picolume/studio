import { describe, expect, it } from 'vitest';
import { describeShow } from './aiContext';
import { compileShow } from './compile';
import { compared, compareVersions, putBack, seenWith } from './handoff';
import type { Observation, Show } from './model';
import { productionShow } from './production.fixture';
import { rehearsal } from './rehearsal';
import { parseShow, serializeShow } from './schema';
import { openingShow } from './studio';

const code = 'a'.repeat(16);
const note = (o: Partial<Observation> = {}): Observation => ({
  id: 'n1',
  on: '2026-10-02',
  lighting: code,
  result: 'problem',
  note: 'Prop 7 stayed dark',
  ...o,
});
const show = () => structuredClone(productionShow({ playable: true }));
const changes = (now: Show, then: Show, a: string[] | null = ['x'], b: string[] | null = ['x']) =>
  Object.fromEntries(
    compareVersions(now, then, a, b)
      .filter((r) => !r.same)
      .map((r) => [r.what, r.detail]),
  );

describe('field notes', () => {
  it('stay in the project, in a format older builds refuse', () => {
    const s = openingShow();
    s.observations = [note({ solved: true, setup: 'Gym, props 1 to 9', by: 'Drum major' })];
    const json = serializeShow(s);
    expect(JSON.parse(json).schemaVersion).toBe(3);
    expect(parseShow(json).observations).toEqual(s.observations);
    expect(JSON.stringify(describeShow(s, 'Full show', 0, null, [], [], null))).not.toMatch(/Prop 7|Drum major/);
    delete s.observations;
    expect(JSON.parse(serializeShow(s)).schemaVersion).toBe(2);
  });
  it.each<Partial<Observation>>([
    { on: '2026-13-40' },
    { lighting: 'latest' },
    { note: '  ' },
    { result: 'good', solved: true },
  ])('refuses %j', (bad) => {
    const s = openingShow();
    s.observations = [note(bad)];
    expect(() => parseShow(JSON.stringify(s))).toThrow(/damaged/);
  });
  it('separates what was seen with this lighting from everything else', () => {
    const s = openingShow();
    s.observations = [
      note(),
      note({ id: 'n2', lighting: 'b'.repeat(16), result: 'good' }),
      note({ id: 'n3', on: '2026-10-09', solved: true }),
    ];
    const seen = seenWith(s, code);
    expect(seen.here.map((o) => o.id)).toEqual(['n3', 'n1']);
    expect(seen.other.map((o) => o.id)).toEqual(['n2']);
    expect(seen.open.map((o) => o.id)).toEqual(['n1']);
  });
  it('are told apart from programmed and simulated behavior on the run sheet', async () => {
    const s = show();
    const { hash } = await rehearsal(s, compileShow(s));
    const empty = (await rehearsal(s, compileShow(s))).sheet;
    expect(empty).toContain('Nobody has written down seeing this lighting');
    s.observations = [note({ lighting: hash, note: '<b>dark</b>' }), note({ id: 'n2' })];
    const { sheet, hash: same } = await rehearsal(s, compileShow(s));
    // A note never changes the lighting it is about.
    expect(same).toBe(hash);
    for (const text of ['Programmed', 'Simulated', 'Observed', '&lt;b&gt;dark', 'This lighting', 'Other lighting'])
      expect(sheet).toContain(text);
    expect(sheet).toContain('2 problems still open');
    expect(sheet).toContain('Remote shows 310.0&nbsp;s');
  });
});

describe('comparing with an earlier version', () => {
  it('has a row for every part of a show', () => {
    const named = new Set<string>(Object.values(compared).flat());
    const full = { ...show(), sequences: [], library: [], legacyDefaultProfileId: 'x' };
    const rest = Object.keys(full).filter((k) => !named.has(k));
    // The recording has its own row. Field notes belong to no version.
    expect(rest.sort()).toEqual(['audio', 'schemaVersion']);
  });
  it('finds nothing between a show and its own pack', () => {
    const s = show();
    expect(changes(s, parseShow(serializeShow(s)))).toEqual({});
  });
  it('names the stretch of lighting, the cue and the recording that changed', () => {
    const then = show(),
      now = structuredClone(then);
    const clip = now.clips.find((c) => c.start === 310)!;
    clip.segments![0]!.params.color = '#112233';
    now.marks.find((m) => m.id === now.cues.D)!.beat = 475;
    const found = changes(now, then);
    expect(found['Receiver lighting']).toBe('Differs between 5:10.000 and 5:15.000');
    expect(found['Remote cue times']).toBe('D is 7:55.000, was 7:54.000');
    expect(found.Timeline).toBe('clips: 1 changed');
    expect(Object.keys(found)).toHaveLength(4);
  });
  it('shows a changed recording even when the receiver file matches', () => {
    const now = openingShow(),
      then = structuredClone(now);
    expect(changes(now, then, ['new'], ['old'])).toEqual({ Recording: 'A different recording' });
    expect(changes(now, then, null, ['old']).Recording).toMatch(/^Not checked/);
    // A cut is part of the project, so going back needs no other file.
    const cut = structuredClone(then);
    cut.audio!.segments = [{ file: cut.audio!.file, startMs: 0, durationMs: 9000, volume: 1, fromMs: 500 }];
    expect(changes(cut, then)).toEqual({ Recording: 'Same file, cut differently' });
    putBack(cut, then, true);
    expect(cut.audio).toEqual(then.audio);
    now.audio!.offsetMs += 250;
    expect(changes(now, then)).toEqual({ Recording: 'Same file, starting 0:00.250 further in' });
  });
  it('says when lighting could not be compared', () => {
    const design = structuredClone(productionShow({ playable: false }));
    const lighting = (now: Show, then: Show) =>
      compareVersions(now, then, null, null).find((r) => r.what === 'Receiver lighting')!;
    // Custom looks compare like any others.
    const edited = structuredClone(design);
    expect(lighting(design, edited)).toMatchObject({ same: true });
    edited.clips.find((c) => c.start === 20)!.blend = undefined;
    expect(lighting(design, edited).detail).toMatch(/^Differs between 0:20\.000 and 0:45/);
    design.clips = [];
    const row = compareVersions(design, show(), null, null).find((r) => r.what === 'Receiver lighting')!;
    expect(row).toMatchObject({ same: null, detail: 'Not checked. The open show cannot be exported.' });
  });
  it('puts an earlier version back and keeps what people saw', () => {
    const then = openingShow(),
      now = structuredClone(then);
    then.observations = [note()];
    now.observations = [note(), note({ id: 'n2' })];
    now.clips.pop();
    now.audio!.file = 'audio/renamed.wav';
    expect(() => putBack(structuredClone(now), then, false)).toThrow(/another recording/);
    putBack(now, then, true);
    expect(now.clips).toEqual(then.clips);
    expect(now.audio).toEqual({ ...then.audio, file: 'audio/renamed.wav' });
    expect(now.observations!.map((o) => o.id)).toEqual(['n1', 'n2']);
  });
});
