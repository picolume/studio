import { describe, expect, it } from 'vitest';
import { interpretReply } from './assistant';
import { showBinary } from './binary';
import { compileShow } from './compile';
import { initialFinale, planFinale } from './finale';
import { planProposal, type Proposal, type ProposalAction } from './proposals';
import { activeClip, buildFrameContext } from './render';
import { parseShow, serializeShow } from './schema';
import { openingShow, starter } from './studio';
import { tempoMapOf } from './tempo';
import { loadDocument, useEditor } from '../state/store';

const track = { op: 'track', name: 'Trio 1 finale', group: 'trio1' } as const;
const lights = {
  op: 'lighting',
  track: 'Trio 1 finale',
  start: 48,
  steps: [
    { length: 12, effect: 'chase', color: '#0077FF' },
    { length: 4, effect: 'solid', color: '#FFD700' },
  ],
  saveAs: 'Blue and gold',
} satisfies ProposalAction;
const actions = [track, lights];
const reply = (actions: unknown[]) => JSON.stringify({ message: 'Draft', actions });

// Only IDs created for the new track, clips and sequence may differ.
function normalize(proposal: Proposal) {
  const result = structuredClone(proposal);
  const { show } = result;
  const overlay = show.tracks[0]!;
  const clips = show.clips.filter((c) => c.trackId === overlay.id);
  overlay.id = 'overlay';
  clips.forEach((clip, i) => {
    clip.id = 'step' + i;
    clip.trackId = overlay.id;
  });
  show.sequences![0]!.id = 'sequence';
  return result;
}

describe('shared proposal planning', () => {
  it('produces the same complete Field Lights draft manually, from actions and from a provider reply', () => {
    const base = openingShow();
    loadDocument(base, null, 'sample');
    const editor = useEditor.getState();
    const before = structuredClone(editor);
    const manual = planFinale(base, 'D', initialFinale(base));
    const structured = planProposal(base, actions);
    const chat = interpretReply(base, '```json\n' + reply(actions) + '\n```').proposal!;
    expect(normalize(manual)).toEqual(normalize(structured));
    expect(normalize(chat)).toEqual(normalize(structured));
    expect(manual).toMatchObject({
      start: 48,
      warnings: [],
      readiness: { canExport: true, events: 23, bytes: 3036 },
    });
    expect(manual.show.tracks).toEqual([
      expect.objectContaining({ name: track.name, groupId: 'trio1' }),
      ...base.tracks,
    ]);
    expect(manual.show.clips.slice(0, base.clips.length)).toEqual(base.clips);
    expect(manual.show.sequences).toMatchObject([
      {
        name: lights.saveAs,
        steps: [
          { effect: 'chase', length: 12 },
          { effect: 'solid', length: 4 },
        ],
      },
    ]);
    expect(parseShow(serializeShow(manual.show))).toEqual(manual.show);
    const { wire } = compileShow(manual.show);
    expect(wire.cues).toEqual([0, 8000, 16000, 24000]);
    expect(wire.events.slice(2)).toEqual(compileShow(base).wire.events);
    expect(showBinary(wire)).toEqual(showBinary(compileShow(chat.show).wire));
    expect(showBinary(wire).byteLength).toBe(3036);
    expect(useEditor.getState()).toBe(editor);
    expect(editor).toEqual(before);
  });

  it('matches preview and receiver priority for every prop at both edges and at the color change', () => {
    const base = openingShow();
    const { show } = planFinale(base, 'D', initialFinale(base));
    const { wire } = compileShow(show);
    const tm = tempoMapOf(show.tempo);
    for (const ms of [23999, 24000, 29999, 30000, 31999, 32000]) {
      const frame = buildFrameContext(show, tm, ms);
      for (const p of show.performers) {
        const clip = activeClip(frame, p.id);
        const event = wire.events.find(
          (e) => e.props.includes(p.propId!) && ms >= e.startMs && ms < e.startMs + e.durationMs,
        );
        if (ms === 32000) {
          expect(clip).toBeNull();
          expect(event).toBeUndefined();
        } else if (ms < 24000 || p.propId! > 3) {
          const unchanged = ms < 24000 ? 'chase' : 'energy';
          expect(clip?.id).toBe(unchanged);
          expect(event?.effect).toBe(unchanged);
        } else {
          const step = lights.steps[ms < 30000 ? 0 : 1]!;
          expect(clip).toMatchObject({ effect: step.effect, params: { color: step.color } });
          expect(event).toMatchObject({ props: [1, 2, 3], effect: step.effect, color: step.color });
        }
      }
    }
  });

  it('uses the current cue, group ID, timing and colors even without a save', () => {
    const base = openingShow();
    base.marks[3]!.beat = 52;
    const options = {
      ...initialFinale(base),
      groupId: 'trio2',
      trackName: 'Second',
      chaseColor: '#ffffff',
      chaseCounts: 8,
    };
    const proposal = planFinale(base, 'D', options);
    expect(proposal.start).toBe(52);
    expect(compileShow(proposal.show).wire.events[1]).toMatchObject({
      props: [4, 5, 6],
      startMs: 26000,
      durationMs: 4000,
      color: '#ffffff',
    });
    expect(() => planFinale(base, 'D', { ...options, groupId: 'Trio 2' })).toThrow(/group/);
    base.cues.D = null;
    expect(() => planFinale(base, 'D', options)).toThrow(/cue/);
  });

  it('rejects invalid batches on both paths without leaking the first action or disturbing the previous draft', () => {
    const base = openingShow();
    base.tracks[0]!.lock = true;
    base.groups[2]!.name = 'TRIO 1';
    const before = structuredClone(base);
    const prior = planProposal(base, actions);
    const snapshot = structuredClone(prior);
    for (const [invalid, message] of [
      [[{ ...track, group: 'Trio 1' }, lights], /ambiguous/],
      [[{ ...track, name: base.tracks[0]!.id }, lights], /track name/],
      [[track, { ...lights, track: 'All props' }], /unlocked/],
      [[track, { ...lights, start: 49 }], /past the end/],
      [[track, { ...lights, start: -1 }], /actions.1/],
      [[track, { op: 'marker', name: 'End', beat: 64 }], /before the end/],
      [[track, { op: 'position', beat: 65, performer: 'P01', x: 2, y: 1 }], /outside/],
      [[track, { op: 'upload' }], /actions.1/],
      [[track, { ...lights, extra: true }], /actions.1/],
    ] as const) {
      expect(() => planProposal(base, invalid)).toThrow(message);
      expect(() => interpretReply(base, reply([...invalid]))).toThrow(message);
      expect(base).toEqual(before);
      expect(prior).toEqual(snapshot);
    }
  });

  it('accepts 96 requested actions and rejects 97 before processing a batch', () => {
    const base = openingShow();
    const batch = Array.from({ length: 96 }, (_, i) => ({ op: 'marker', name: 'M' + i, beat: i / 2 }));
    expect(planProposal(base, batch).actions).toHaveLength(96);
    expect(interpretReply(base, reply(batch)).proposal?.changes).toHaveLength(96);
    const tooMany = [...batch, track];
    expect(() => planProposal(base, tooMany)).toThrow(/96/);
    expect(() => interpretReply(base, reply(tooMany))).toThrow(/96/);
    expect(base.marks).toHaveLength(4);
  });

  it('limits New Drill Set to the requested beat and preserves editor timing without changing input', () => {
    const base = openingShow();
    const timing = { beat: 72, label: 'Arrival', moveCounts: 4 };
    const positions = [{ op: 'position', beat: 72, performer: 'P01', x: 14, y: 18 }];
    const before = structuredClone(positions);
    const draft = planProposal(base, positions, timing);
    expect(draft.show.drill.at(-1)).toMatchObject(timing);
    expect(draft.show.lengthBeats).toBe(72);
    expect(positions).toEqual(before);
    for (const other of [track, { ...positions[0], beat: 70 }, { op: 'formation', shape: 'Rings', beat: 72 }]) {
      expect(() => planProposal(base, [...positions, other], timing)).toThrow(/one formation/);
    }
    expect(base.lengthBeats).toBe(64);
  });

  it('keeps advice outside planning and still allows incomplete shows to be edited', () => {
    const base = starter('Empty', 18, 1, 120, 64);
    expect(interpretReply(base, reply([]))).toEqual({ message: 'Draft' });
    expect(interpretReply(base, '{"message":"Advice"}')).toEqual({ message: 'Advice' });
    expect(() => interpretReply(base, '{"message":')).toThrow(/incomplete/);
    expect(() => planProposal(base, [])).toThrow();
    const result = planProposal(base, [{ op: 'marker', beat: 4, name: 'Verse' }]);
    expect(result.readiness).toMatchObject({ canExport: false, events: 0 });
    expect(result.readiness.issues[0]?.code).toBe('no-events');
    base.performers[1]!.propId = 1;
    expect(() => planProposal(base, [{ op: 'marker', beat: 4, name: 'Verse' }])).toThrow(/assigned/);
    expect(base.marks).toHaveLength(1);
  });
});
