import { expect, it } from 'vitest';
import { designerStep, effectInput, parseEffect } from './aiEffect';
import { stripScene } from './render';
import { sequenceClips } from './sequences';
import { TempoMap } from './tempo';

const pattern = (color: string, backward: boolean) => ({
  color: {
    clock: { value: 8, unit: 'counts' },
    loop: true,
    backward,
    stops: [
      { at: 0, color },
      { at: 100, color: '#000000' },
    ],
  },
});
const base = { name: 'Counterflow', design: pattern('#00ff00', false) };
const overlay = { name: 'Return', mode: 'add', design: pattern('#0000ff', true) };

it('moves the two color peaks in opposite directions on the same strip', () => {
  const effect = parseEffect(JSON.stringify({ ...base, layers: [overlay] }), 16).effect!;
  const clips = sequenceClips([designerStep(effect, 8)], '', 0);
  const tm = new TempoMap([{ startBeat: 0, bpm: 60, beatsPerMeasure: 4 }]);
  const scene = stripScene(clips, { tm, count: 16, seed: 1 }, 2000);
  expect(scene.color(4)).toEqual([0, 255, 0]);
  expect(scene.color(12)).toEqual([0, 0, 255]);
});

it('retains existing layers on omission and removes them only for an explicit empty list', () => {
  const effect = parseEffect(
    JSON.stringify({
      ...base,
      layers: [{ ...overlay, off: true, lights: [{ from: 8, to: 2 }], start: 1, length: 2 }],
    }),
    16,
  ).effect!;
  const current = JSON.parse(effectInput('Try red', 16, 8, effect)).current;
  expect(current.layers[0]).toMatchObject({ off: true, start: 1, length: 2, lights: [{ from: 8, to: 2 }] });
  expect(current.design).not.toHaveProperty('layers');
  expect(parseEffect(JSON.stringify(base), 16, effect).effect?.layers).toEqual(effect.layers);
  expect(parseEffect(JSON.stringify({ ...base, layers: [] }), 16, effect).effect?.layers).toBeUndefined();
});

it('rejects out-of-range lights, overlaps, invalid controls, nested layers and attempts to edit the show', () => {
  for (const invalid of [
    { lights: [{ from: 1, to: 17 }] },
    {
      lights: [
        { from: 1, to: 4 },
        { from: 4, to: 8 },
      ],
    },
    { amount: 150 },
    { layers: [overlay] },
    { op: 'lighting' },
  ])
    expect(() => parseEffect(JSON.stringify({ ...base, layers: [{ ...overlay, ...invalid }] }), 16)).toThrow();
  expect(() => parseEffect(JSON.stringify({ ...base, layers: Array(17).fill(overlay) }), 16)).toThrow();
});
