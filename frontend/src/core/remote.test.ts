import { describe, expect, it } from 'vitest';
import { compileShow } from './compile';
import { productionShow } from './production.fixture';
import {
  advance,
  follow,
  idleRemote,
  leadText,
  lightingEnd,
  lookNamer,
  playScenario,
  press,
  remoteDisplay,
  scenarios,
} from './remote';

const show = productionShow({ playable: true });
const result = compileShow(show);
const { cues } = result.wire;
const end = lightingEnd(result);
const name = lookNamer(show);
const HIT = 310000;

describe('the remote', () => {
  it('jumps on every press, holds off a bounce and ignores an empty slot', () => {
    let r = press(idleRemote, 'A', 0, cues);
    expect(remoteDisplay(r)).toEqual(['CUE A PLAY', '00.0 s']);
    r = press(advance(r, 5000), 'C', 5000, cues);
    expect(remoteDisplay(r)).toEqual(['CUE C PLAY', '310.0 s']);
    expect(press(advance(r, 200), 'C', 5200, cues).clockMs).toBe(310200);
    expect(press(advance(r, 201), 'C', 5201, cues).clockMs).toBe(HIT);
    const empty = press(r, 'B', 9000, [0, null, HIT, null]);
    expect(empty).toMatchObject({ clockMs: HIT, cue: 'C', playing: true });
    // The empty press still holds off the next button.
    expect(press(empty, 'stop', 9100, cues).playing).toBe(true);
  });
  it('keeps its place through a pause and loses it on Stop', () => {
    const r = press({ ...idleRemote, playing: true, clockMs: 41260 }, 'play', 0, cues);
    expect(remoteDisplay(advance(r, 3000))).toEqual(['PAUSED', '41.2 s']);
    expect(press(r, 'play', 3000, cues)).toMatchObject({ playing: true, clockMs: 41260 });
    expect(remoteDisplay(press(r, 'stop', 3000, cues))).toEqual(['STOPPED', '00.0 s']);
  });
});

describe('operator scenarios on the 2026 show', () => {
  const list = scenarios(cues, end, 'C');
  const rows = (id: string) =>
    playScenario(
      list.find((s) => s.id === id)!,
      cues,
      end,
      name,
    );
  const hit = '19 Large hit · Solid';

  it('plays to the end without another press', () => {
    const [atHit, after] = rows('none');
    expect(atHit).toMatchObject({ looks: hit, lead: 0 });
    expect(after).toMatchObject({ looks: 'Dark', lit: false });
    expect(after!.display!.after[0]).toBe('PLAYING');
  });
  it('stays behind when a correction is missed', () => {
    const [atHit, late] = rows('missed');
    expect(atHit!.looks).toMatch(/^18 /);
    expect(late).toMatchObject({ looks: hit, lead: -2000 });
  });
  it.each(['behind', 'ahead', 'early'])('comes back together after pressing C (%s)', (id) => {
    expect(rows(id).at(-1)).toMatchObject({ looks: hit, lead: 0, at: HIT });
  });
  it('starts the cue again on a second press', () => {
    expect(rows('twice').map((r) => r.lead)).toEqual([0, -1000]);
  });
  it('recovers from the wrong cue, three seconds behind', () => {
    const [wrong, right] = rows('wrong');
    expect(wrong!.looks).toMatch(/^31 Absolute chaos/);
    expect(right).toMatchObject({ looks: hit, lead: -3000 });
  });
  it('goes dark on Stop, and Play then starts from the beginning', () => {
    const [stop, play, cue] = rows('stop');
    expect(stop).toMatchObject({ lit: false, looks: 'Dark' });
    expect(play!.looks).toMatch(/^01 /);
    expect(cue!.looks).toBe(hit);
  });
  it('lets one prop miss a correction and Stop', () => {
    const [heard, deaf, back] = rows('lost');
    expect(heard).toMatchObject({ looks: hit, lead: 0 });
    expect(deaf).toMatchObject({ lead: -2000, display: null });
    expect(deaf!.looks).toMatch(/^18 /);
    expect(back!.lead).toBe(0);
    expect(rows('lostStop').map((r) => r.lit)).toEqual([false, true, false]);
  });
  it('starts again after the show when a cue is pressed', () => {
    expect(rows('end').map((r) => r.lit)).toEqual([false, true]);
  });
  it('leaves out what cannot happen at the start or without the cue', () => {
    expect(scenarios(cues, end, 'A').map((s) => s.id)).toEqual([
      'none',
      'twice',
      'wrong',
      'stop',
      'pause',
      'lostStop',
      'end',
    ]);
    expect(scenarios([null, null, null, null], end, 'A')).toEqual([]);
  });
  it('covers every cue at any drift without a negative clock', () => {
    for (const slot of ['A', 'B', 'C', 'D'] as const)
      for (const by of [500, 8000])
        for (const s of scenarios(cues, end, slot, by))
          for (const r of playScenario(s, cues, end, name)) expect(r.showMs).toBeGreaterThanOrEqual(0);
    expect(follow({ from: 1000, lead: -5000, presses: [] }, cues).remoteAt(1000).clockMs).toBe(0);
  });
  it('describes the distance from the band', () => {
    expect([0, -2000, 1500, 164000].map(leadText)).toEqual([
      'Together',
      '2 s behind',
      '1.5 s ahead',
      '2:44 ahead',
    ]);
  });
});
