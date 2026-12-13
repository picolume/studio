import { describe, expect, it } from 'vitest';
import { edit, loadDocument, undo, useEditor } from '../state/store';
import { interpretReply } from './assistant';
import { countsForSeconds, transitionTiming } from './drill';
import {
  insertionInfo,
  insertDrillSet,
  makeDrillSet,
  retimeSet,
  shiftPositions,
  suggestedArrival,
} from './drillEdit';
import { parseShow, serializeShow } from './schema';
import { openingShow, positionsFor } from './studio';
import { tempoMapOf } from './tempo';

const timing = { beat: 8, label: 'Echo', moveCounts: 4 };
describe('New Drill Set', () => {
  it('keeps grouped performers together at field boundaries without changing the source', () => {
    const positions = { a: { x: 10, y: 20 }, b: { x: 13, y: 23 }, c: { x: 99, y: 0 } };
    expect(shiftPositions(positions, ['a', 'b'], { x: 100, y: -80 })).toEqual({
      a: { x: 97, y: 0 },
      b: { x: 100, y: 3 },
    });
    expect(shiftPositions(positions, ['a', 'b'], { x: -12, y: 45 })).toEqual({
      a: { x: 0, y: 50.33 },
      b: { x: 3, y: 53.33 },
    });
    expect(shiftPositions(positions, ['b'], { x: -0.1, y: 0.1 })).toEqual({ b: { x: 12.9, y: 23.1 } });
    expect(positions.a).toEqual({ x: 10, y: 20 });
  });
  it('suggests an open beat and rejects collisions and impossible timing', () => {
    const s = openingShow();
    expect(suggestedArrival(s, 0)).toBe(8);
    expect(suggestedArrival(s, 11)).toBe(11);
    expect(suggestedArrival(s, 60)).toBe(64);
    expect(insertionInfo(s, 8).shortened).toBe(true);
    for (const beat of [0, 16, 16.005, -1, 100001, NaN]) {
      expect(() => makeDrillSet(s, { ...timing, beat }, { kind: 'Previous' })).toThrow();
    }
    expect(() => makeDrillSet(s, { ...timing, moveCounts: 9 }, { kind: 'Previous' })).toThrow();
  });
  it('keeps previous, duplicate, custom snapshot and preset independent of the source', () => {
    const s = openingShow();
    const prior = makeDrillSet(s, timing, { kind: 'Previous' });
    expect(prior.positions).toEqual(s.drill[0]!.positions);
    const copy = makeDrillSet(s, timing, { kind: 'Duplicate', id: s.drill[3]!.id });
    expect(copy.positions).toEqual(s.drill[3]!.positions);
    const id = s.performers[0]!.id;
    expect(copy.positions[id]).not.toBe(s.drill[3]!.positions[id]);
    const snap = makeDrillSet(s, timing, { kind: 'Custom' });
    expect(snap.positions).toEqual(positionsFor(s, 'Snapshot', 8));
    expect(snap.positions).not.toEqual(prior.positions);
    expect(makeDrillSet(s, timing, { kind: 'Preset', shape: 'Wings' }).positions).toEqual(
      positionsFor(s, 'Wings', 8),
    );
  });
  it('fits the next move, round trips a project, and undoes the insertion in one edit', () => {
    const s = openingShow();
    const set = makeDrillSet(s, timing, { kind: 'Previous' });
    loadDocument(s, null, 'sample');
    edit('Add drill set', (d) => insertDrillSet(d, set));
    const after = useEditor.getState().show;
    expect(after.drill.map((s) => s.beat)).toEqual([0, 8, 16, 32, 48, 60]);
    expect(after.drill[2]?.moveCounts).toBe(8);
    expect(after.clips).toEqual(s.clips);
    expect(parseShow(serializeShow(after))).toEqual(after);
    expect(undo()).toBe('Add drill set');
    expect(useEditor.getState().show).toEqual(s);
  });
  it('supports an empty drill, instant changes, and a longer show', () => {
    const s = openingShow();
    s.drill = [];
    insertDrillSet(s, makeDrillSet(s, { ...timing, beat: 0, moveCounts: 0 }, { kind: 'Custom' }));
    insertDrillSet(s, makeDrillSet(s, { ...timing, beat: 80, moveCounts: 0 }, { kind: 'Previous' }));
    expect(s.lengthBeats).toBe(80);
    expect(s.drill[1]?.moveCounts).toBe(0);
  });
  it('maps seconds over tempo changes and retimes without crossing adjacent sets', () => {
    const s = openingShow();
    s.tempo.push({ startBeat: 6, bpm: 60, beatsPerMeasure: 4 });
    const tm = tempoMapOf(s.tempo);
    const first = s.drill[0]!;
    const set = makeDrillSet(
      s,
      { ...timing, moveCounts: countsForSeconds(first, timing, tm, 3) },
      { kind: 'Previous' },
    );
    expect(transitionTiming(first, set, tm)).toMatchObject({ start: 4, seconds: 3, counts: 4 });
    insertDrillSet(s, set);
    retimeSet(s.drill, set.id, 12);
    expect(s.drill[2]!.moveCounts).toBe(4);
    retimeSet(s.drill, set.id, 2);
    expect(set.moveCounts).toBe(2);
    expect(() => retimeSet(s.drill, set.id, 0)).toThrow();
    expect(() => retimeSet(s.drill, set.id, 16)).toThrow();
    expect(set.beat).toBe(2);
  });
  it('restricts assistant edits to the requested set and keeps its chosen timing', () => {
    const s = openingShow();
    const proposal = (...actions: unknown[]) =>
      interpretReply(s, JSON.stringify({ message: 'Draft', actions }), timing).proposal!;
    const formation = { op: 'formation', shape: 'Rings', name: 'Other', beat: 8, counts: 8 };
    const p = proposal(formation);
    expect(p.show.drill[1]).toMatchObject(timing);
    expect(p.show.drill[2]?.moveCounts).toBe(8);
    expect(s.drill[1]?.moveCounts).toBe(14);
    expect(
      proposal({ op: 'position', beat: 8, performer: 'P01', x: 22, y: 13 }).show.drill[1]?.positions[
        s.performers[0]!.id
      ],
    ).toEqual({ x: 22, y: 13 });
    expect(() => proposal({ ...formation, beat: 16 })).toThrow();
    expect(() => proposal(formation, { op: 'marker', beat: 8, name: 'Other' })).toThrow();
  });
});
