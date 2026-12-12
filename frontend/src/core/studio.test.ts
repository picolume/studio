import { describe, it, expect } from 'vitest';
import { afterglow, openingShow, starter, shapes, placeSet, lightCheck } from './studio';
import { compileShow } from './compile';
import { showBinary } from './binary';
import { compose, phrases } from './phrases';
import { parseShow, serializeShow } from './schema';
import { positionAt } from './drill';
import { tempoMapOf } from './tempo';
import { buildFrameContext, performerLeds } from './render';
import { projection } from '../ui/stadium';
import { beginGesture, edit, loadDocument, redo, undo, useEditor } from '../state/store';
import { produce } from 'immer';

describe('PicoLume Studio', () => {
  it('checks RGB, pauses, then lights only one prop each second in physical ID order', () => {
    const show = lightCheck();
    const { wire, diagnostics } = compileShow(show);
    expect(diagnostics).toEqual([]);
    expect(wire.events).toHaveLength(21);
    expect(wire.cues).toEqual([0, 4000, 10000, 16000]);
    expect(parseShow(serializeShow(show))).toEqual(show);
    const events = wire.events.sort((a, b) => a.startMs - b.startMs);
    expect(events.slice(0, 3).map((e) => e.color)).toEqual(['#ff0000', '#00ff00', '#0000ff']);
    events
      .slice(3)
      .forEach((e, i) => expect(e).toMatchObject({ props: [i + 1], startMs: (4 + i) * 1000, durationMs: 1000 }));
  });
  it('opens on an editable rainbow with one track and six independent trios', () => {
    const { show, playheadMs, selection, dirty } = useEditor.getState();
    expect(playheadMs).toBe(0);
    expect(dirty).toBe(false);
    expect(show.performers.map((p) => p.propId)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(show.sections).toHaveLength(1);
    expect(show.tracks).toHaveLength(1);
    expect(show.clips.find((c) => selection.clipIds.includes(c.id))?.effect).toBe('rainbow');
    const [all, ...trios] = show.groups;
    expect(all!.id).toBe(show.tracks[0]!.groupId);
    expect(trios).toHaveLength(6);
    expect(trios.every((g) => g.performerIds.length === 3)).toBe(true);
    expect(trios.flatMap((g) => g.performerIds)).toEqual(all!.performerIds);
    const result = compileShow(show);
    expect(result.diagnostics).toEqual([]);
    expect(result.wire.events[0]!.props).toEqual(show.performers.map((p) => p.propId));
    expect(showBinary(result.wire).length).toBe(result.byteSize);
    expect(parseShow(serializeShow(show))).toEqual(show);
  });
  it('moves the trios in time with the music and returns to the opening positions', () => {
    const s = openingShow();
    const tm = tempoMapOf(s.tempo);
    expect(s.drill.map((set) => tm.beatToMs(set.beat))).toEqual([0, 8000, 16000, 24000, 30000]);
    expect(s.drill.at(-1)!.positions).toEqual(s.drill[0]!.positions);
    for (const set of s.drill.slice(1)) {
      const points = s.performers.map((p) => positionAt(s, p.id, set.beat));
      for (const [i, p] of points.entries()) {
        const from = positionAt(s, s.performers[i]!.id, set.beat - set.moveCounts);
        expect(Math.hypot(p.x - from.x, p.y - from.y) / set.moveCounts).toBeLessThan(1);
        if (i > 0) expect(p.x - points[i - 1]!.x).toBeGreaterThan(1.8);
      }
    }
    expect(positionAt(s, 'A1', 9).y).toBeCloseTo(26);
  });
  it('uses the same prop layout for blank shows without inserting effects or music', () => {
    const blank = starter('Practice', 18, 1, 96, 128);
    expect(blank.clips).toEqual([]);
    expect(blank.audio).toBeNull();
    expect(blank.drill).toHaveLength(1);
    const positions = Object.values(blank.drill[0]!.positions);
    expect(new Set(positions.map((p) => p.x)).size).toBe(18);
    expect(blank.drill[0]!.label).toBe('Trios');
    expect(starter('Custom', 18, 3, 120, 96).tracks).toHaveLength(3);
  });
  it('retains the full-band 48-second demo', () => {
    const s = afterglow(),
      r = compileShow(s);
    expect(r.diagnostics.map((d) => d.code)).toEqual(['firmware-id']);
    expect(s.performers.length).toBe(120);
    expect(s.drill.length).toBe(5);
    expect(r.wire.cues).toEqual([0, 12000, 24000, 36000]);
    expect(showBinary(r.wire).length).toBe(r.byteSize);
    expect(parseShow(serializeShow(s))).toEqual(s);
  });
  it('turns one gesture with many previews into one undoable move', () => {
    const s = afterglow();
    loadDocument(s, null, 'sample');
    const gesture = beginGesture();
    for (let i = 1; i < 10; i++)
      gesture.preview((d) => {
        d.clips[0]!.start = i;
      });
    gesture.commit('Drag', (d) => {
      d.clips[0]!.start = 10;
    });
    expect(useEditor.getState().past).toHaveLength(1);
    expect(undo()).toBe('Drag');
    expect(useEditor.getState().show).toEqual(s);
    redo();
    expect(useEditor.getState().show.clips[0]!.start).toBe(10);
    edit('Add set', (d) => {
      placeSet(d, 18, 'Snapshot');
    });
    expect(useEditor.getState().show.drill).toHaveLength(6);
  });
  it('keeps snapshots continuous across an interpolated move', () => {
    const s = afterglow();
    const pos = positionAt(s, 'A1', 19);
    const result = produce(s, (d) => {
      placeSet(d, 19, 'Snapshot');
    });
    expect(positionAt(result, 'A1', 19)).toEqual(pos);
  });
  it('fits every generated formation inside the field', () => {
    for (const n of [1, 5, 31, 120, 224]) {
      const s = starter('test', n, Math.min(n, 5), 120, 96);
      expect(s.performers).toHaveLength(n);
      for (const shape of shapes) {
        const positions = Object.values(placeSet(s, 0, shape).positions);
        expect(positions.length).toBe(n);
        expect(positions.every(({ x, y }) => x >= 0 && x <= 100 && y >= 0 && y <= 53.33)).toBe(true);
      }
    }
  });
  it('inverts both cameras at arbitrary zoom and pan', () => {
    for (const camera of ['Overhead', 'Stadium'] as const) {
      const { project, invert } = projection({ w: 800, h: 420, dx: 72, dy: -10, zoom: 1.5, grid: true, camera });
      const { x, y } = project({ x: 63, y: 32 });
      expect(invert(x, y).x).toBeCloseTo(63);
      expect(invert(x, y).y).toBeCloseTo(32);
    }
  });
  for (const phrase of phrases)
    it('composes ' + phrase + ' without touching locked tracks or surrounding counts', () => {
      const s = afterglow();
      s.tracks[0]!.lock = true;
      const result = produce(s, (d) => {
        compose(d, 2, 8, phrase, 'Ember');
      });
      expect(result.clips.filter((c) => c.trackId === 's0')).toEqual(s.clips.filter((c) => c.trackId === 's0'));
      expect(result.clips.filter((c) => c.trackId === 's4').map((c) => [c.start, c.length])).toContainEqual([
        10, 6,
      ]);
      expect(compileShow(result).diagnostics.map((d) => d.code)).toEqual(['firmware-id']);
      expect(parseShow(serializeShow(result))).toEqual(result);
    });
  it('paints Prism using the start formation, even as performers move', () => {
    const s = starter('Test', 40, 1, 120, 96);
    placeSet(s, 8, 'Rings');
    s.clips.push({
      id: 'test',
      trackId: 's0',
      effect: 'prism',
      start: 0,
      length: 8,
      params: { direction: 'lr', color: '#ff0000', color2: '#0000ff' },
    });
    const events = compileShow(s).wire.events;
    expect(events).toHaveLength(8);
    for (const ms of [0, 2100, 3999]) {
      const frame = buildFrameContext(s, tempoMapOf(s.tempo), ms);
      for (const e of events)
        for (const prop of e.props) {
          const rgb = performerLeds(frame, prop - 1, 1)![0]!;
          expect('#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')).toBe(e.color);
        }
    }
  });
  it('keeps pulse color and blackout in sync at non-120 BPM', () => {
    const s = starter('Pulse', 1, 1, 80, 8);
    s.clips.push({
      id: 'p',
      trackId: 's0',
      effect: 'beatPulse',
      start: 0,
      length: 8,
      params: { color: '#ff0000' },
    });
    const color = (ms: number) => performerLeds(buildFrameContext(s, tempoMapOf(s.tempo), ms), 0, 1)![0]!;
    expect(color(20)).toEqual([255, 0, 0]);
    expect(color(500)).toEqual([0, 0, 0]);
    expect(color(755)[0]).toBeCloseTo(255 * 0.55);
    expect(compileShow(s).wire.events[2]!.startMs).toBe(750);
  });
  it('rejects oversized exports', () => {
    const s = starter('Long', 2, 1, 120, 300);
    s.clips.push({ id: 'p', trackId: 's0', effect: 'beatPulse', start: 0, length: 300, params: {} });
    expect(() => showBinary(compileShow(s).wire)).toThrow(/limit/);
  });
});
