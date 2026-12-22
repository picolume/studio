import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { describeShow } from './aiContext';
import { compileShow, exportReadiness } from './compile';
import { productionShow, SCENES } from './production.fixture';
import { clipLooks, fieldReach, isBlackout, openPoints, passagesOf, reviewShow } from './review';
import { rehearsal } from './rehearsal';
import { parseShow, serializeShow } from './schema';
import { openingShow } from './studio';
import type { Clip, Show } from './model';

const look = (show: Show) => reviewShow(show, compileShow(show));

describe('the 2026 production', () => {
  const show = parseShow(serializeShow(productionShow({ playable: true })));
  const review = look(show);
  it('accounts for every scene and the ending', () => {
    const scenes = review.passages.filter((p) => p.passage.phrase?.startsWith('phrase'));
    expect(scenes).toHaveLength(33);
    expect(scenes.map((p) => p.startMs)).toEqual(SCENES.map(([s]) => s * 1000));
    expect(review.passages.map((p) => p.passage.label).slice(-2)).toEqual(['After the music', 'Not in a phrase']);
    // Every scene hands over to the next with nothing missing between them.
    review.passages.slice(1).forEach((p, i) => expect(p.startMs).toBeCloseTo(review.passages[i]!.endMs, 6));
    for (const p of review.passages.slice(0, -1)) expect(p.unlit).toEqual([]);
    const { musicMs, lightsMs, showMs } = review.ending;
    expect([musicMs, Math.round(lightsMs), showMs]).toEqual([490773, 1090773, 1091000]);
    // Only the unused end of the last second is dark without a blackout.
    expect(review.passages.at(-1)!.unlit).toHaveLength(1);
  });
  it('finds the three sync points inside their scenes', () => {
    const at = review.passages.flatMap((p) => p.cues.map((c) => [c.slot, c.ms, p.passage.label.slice(0, 2)]));
    expect(at).toEqual([
      ['A', 0, '01'],
      ['B', 198000, '12'],
      ['C', 310000, '19'],
      ['D', 474000, '31'],
    ]);
  });
  it('names every scene that needs a substitute', () => {
    const own = look(parseShow(serializeShow(productionShow())));
    // Every scene but the blackouts, the hit and the glow has custom effects in the Studio version.
    const custom = own.passages.filter((p) => p.blocked.some((c) => c.segments!.some((s) => s.custom)));
    const swapped = review.passages.filter((p) => p.passage.differs);
    for (const p of custom) expect(swapped.map((s) => s.passage.label)).toContain(p.passage.label);
    expect(review.passages.every((p) => !p.blocked.length)).toBe(true);
    // The hit is the one scene receivers play exactly, along with nothing else.
    expect(
      review.passages.filter((p) => p.passage.phrase && !p.passage.differs).map((p) => p.passage.label),
    ).toEqual(['19 Large hit']);
    expect(openPoints(review.passages[0]!)).toMatchObject({ differs: true, unlit: false, blocked: false });
  });
  it('tells a blackout from a passage nobody lit', () => {
    const dark = review.passages[5]!;
    expect(clipLooks(dark.shows[0]!.stretches[0]!.clip!)).toBe('Blackout');
    expect(dark.unlit).toEqual([]);
    const gap = look(produce(show, (d) => void d.clips.splice(5, 1)));
    expect(gap.passages[5]!.unlit).toMatchObject([{ startMs: 78000, endMs: 84000, seat: { name: 'All props' } }]);
  });
  it('fits the receivers and prints a sheet that carries the review', async () => {
    const result = compileShow(show);
    expect(exportReadiness(result)).toMatchObject({ canExport: true, events: 267 });
    const { sheet } = await rehearsal(show, result);
    expect(sheet).toContain('33 of 34 phrases differ from the design');
    expect(sheet).toContain('Lights stop at 18:10.773 and the music ends at 8:10.773');
    expect(sheet).toContain('carry on for 10:00.000 after the music');
    expect(sheet).toContain('Remote C at 5:10.000');
    for (const [, name] of SCENES) expect(sheet).toContain(name);
    const agreed = produce(show, (d) => {
      for (const p of d.music!.phrases) if (p.differs) p.agreed = true;
      d.music!.phrases[0]!.brief = '<img src=x onerror=alert(1)>';
    });
    const next = (await rehearsal(agreed, compileShow(agreed))).sheet;
    expect(next).not.toContain('Difference to agree');
    expect(next).not.toContain('<img');
  });
  it('keeps the notes in the project, and an agreement only with a difference', () => {
    expect(show.music!.phrases[0]).toMatchObject({ brief: 'Only the gold eye, breathing.' });
    // What people wrote does not go to the assistant.
    const sent = JSON.stringify(describeShow(show, 'Full show', 0, null, [], [], null));
    expect(sent).toContain('Opening golden eye');
    expect(sent).not.toContain('Only the gold eye');
    const bad = JSON.parse(serializeShow(show));
    delete bad.music.phrases[0].differs;
    bad.music.phrases[0].agreed = true;
    expect(() => parseShow(JSON.stringify(bad))).toThrow('agreed difference');
  });
});

describe('another design', () => {
  const show = parseShow(serializeShow(openingShow()));
  const wipe = show.clips.find((c) => c.effect === 'fieldWipe')!;
  it('divides a show without phrases at its marks', () => {
    expect(passagesOf(show).map((p) => [p.label, p.start])).toEqual(
      [...show.marks].sort((a, b) => a.beat - b.beat).map((m) => [m.label, m.beat]),
    );
    const bare = produce(show, (d) => {
      d.marks = [];
      d.cues = { A: null, B: null, C: null, D: null };
    });
    expect(passagesOf(bare)).toMatchObject([
      { label: 'Whole show', start: 0, end: show.lengthBeats, phrase: null },
    ]);
  });
  it('lists what lies between phrases', () => {
    const phrased = produce(show, (d) => {
      d.music = {
        moments: [],
        rejected: [],
        phrases: [
          { id: 'b', label: 'Second', start: 20, end: 30 },
          { id: 'a', label: 'First', start: 4, end: 16 },
        ],
      };
    });
    expect(passagesOf(phrased).map((p) => [p.label, p.start, p.end])).toEqual([
      ['Not in a phrase', 0, 4],
      ['First', 4, 16],
      ['Not in a phrase', 16, 20],
      ['Second', 20, 30],
      ['Not in a phrase', 30, show.lengthBeats],
    ]);
  });
  it('says when a field effect reaches each prop, and who it misses', () => {
    expect(wipe).toBeDefined();
    const reach = fieldReach(show, wipe)!;
    const reached = reach.arrivals.flatMap((a) => a.performers);
    const group = show.groups.find((g) => g.id === show.tracks.find((t) => t.id === wipe.trackId)!.groupId)!;
    expect(new Set(reached)).toEqual(new Set(group.performerIds));
    // The receivers get the same times.
    const { events } = compileShow(produce(show, (d) => void (d.clips = [wipe]))).wire;
    for (const { ms, performers } of reach.arrivals) {
      const prop = show.performers.find((p) => p.id === performers[0])!.propId!;
      const front = events.find((e) => e.props.includes(prop) && e.color === wipe.params.color)!;
      expect(front.startMs).toBe(Math.round(ms));
    }
    const first = reach.arrivals[0]!.performers[0]!;
    const missed = fieldReach(
      produce(show, (d) => {
        d.performers.find((p) => p.id === first)!.propId = null;
        for (const set of d.drill) delete set.positions[reached.at(-1)!];
      }),
      wipe,
    )!;
    expect(missed.noProp).toEqual([first]);
    expect(missed.unplaced).toEqual([reached.at(-1)]);
    expect(missed.arrivals.flatMap((a) => a.performers)).not.toContain(first);
  });
  it('names the props an overlay takes from a field effect, and for how long', () => {
    const [group] = show.groups;
    const overlaid = produce(show, (d) => {
      d.groups.push({
        id: 'few',
        name: 'Front pair',
        color: '#ffffff',
        performerIds: group!.performerIds.slice(0, 2),
      });
      d.tracks.unshift({ id: 'top', name: 'Accent', groupId: 'few', mute: false, solo: false, lock: false });
      d.clips.push({ ...solid('accent', '#ff0000'), trackId: 'top', start: wipe.start, length: wipe.length });
    });
    const reach = fieldReach(overlaid, wipe)!;
    expect(reach.hidden.map((h) => [h.performer, h.by.id])).toEqual(
      group!.performerIds.slice(0, 2).map((id) => [id, 'accent']),
    );
    const { passages } = look(overlaid);
    const under = passages.flatMap((p) => p.hidden).filter((h) => h.clip.id === wipe.id);
    expect(under.length).toBeGreaterThan(0);
    expect(under.every((h) => h.by.id === 'accent' && h.seat.name === 'Front pair')).toBe(true);
    const covered = under.reduce((n, h) => n + h.endMs - h.startMs, 0);
    const whole = fieldReach(overlaid, wipe)!;
    expect(covered).toBeCloseTo(whole.endMs - whole.startMs, 3);
    // A black overlay is still an overlay. Nobody forgot these props.
    const black = produce(overlaid, (d) => void (d.clips.at(-1)!.params.color = '#000000'));
    expect(isBlackout(black.clips.at(-1)!)).toBe(true);
    expect(
      look(black)
        .passages.flatMap((p) => p.unlit)
        .filter((u) => u.seat.name === 'Front pair'),
    ).toEqual(
      look(overlaid)
        .passages.flatMap((p) => p.unlit)
        .filter((u) => u.seat.name === 'Front pair'),
    );
  });
  it('checks each formation when it arrives', () => {
    const [a, b, c] = show.performers;
    const crowded = produce(show, (d) => {
      const set = d.drill.at(-1)!;
      set.positions[b!.id] = { ...set.positions[a!.id]!, x: set.positions[a!.id]!.x + 0.4 };
      delete set.positions[c!.id];
    });
    const checks = look(crowded).passages.flatMap((p) => p.formations);
    expect(checks).toHaveLength(show.drill.length);
    const last = checks.find((f) => f.set.id === show.drill.at(-1)!.id)!;
    expect(last.missing).toEqual([c!.id]);
    expect(last.close[0]).toMatchObject({ performers: [a!.id, b!.id] });
    expect(last.close[0]!.yards).toBeCloseTo(0.4, 6);
    expect(last.longest!.yards).toBeGreaterThan(0);
  });
  it('lists people nothing can light', () => {
    const opening = openingShow();
    const lost = produce(opening, (d) => {
      d.performers[0]!.propId = null;
      for (const g of d.groups) g.performerIds = g.performerIds.filter((id) => id !== d.performers[1]!.id);
    });
    const review = look(lost);
    expect(review.noProp).toEqual([opening.performers[0]!.id]);
    expect(review.noTrack).toEqual([opening.performers[1]!.id]);
  });
});
function solid(id: string, color: string): Clip {
  return { id, trackId: '', start: 0, length: 1, effect: 'solid', params: { color } };
}
