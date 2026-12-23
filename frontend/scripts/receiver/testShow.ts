import { startCustom } from '../../src/core/customEffect';
import { chase, own, seconds, solid, type Look } from '../../src/core/minute.fixture';
import type { Clip, LightLayer, Show } from '../../src/core/model';
import { designerShow, starter } from '../../src/core/studio';

const EACH = 8;
const cross = (length: number) => ({ kind: 'cross' as const, length: seconds(length), hold: false });
const layer = (
  id: string,
  from: number,
  to: number,
  mode: LightLayer['mode'],
  look: Look,
  amount = 100,
): LightLayer => ({
  id,
  name: id,
  lights: from ? [{ from, to }] : [],
  mode,
  amount,
  at: 0,
  for: null,
  unit: 'seconds',
  ...look,
});
const ribbon = own(startCustom('Soft ribbon'));
const traveling = own(startCustom('Traveling light'));
const pulse = own(startCustom('Slow pulse', '#ffffff'));
const part = (name: string, leds: number, look: Look) => ({ name, leds, ...look });

/** What to look for on the strip, in order. Every scene lasts eight seconds. */
const scenes: [string, Partial<Clip>][] = [
  [
    'Steady blue. The first five lights are red.',
    { ...own(startCustom('Steady', '#0040ff')), layers: [layer('Start', 1, 5, 'replace', solid('#ff0000'))] },
  ],
  ['A light-blue head travels from the first light with a fading trail.', traveling],
  ['A green, purple and white ribbon goes around with a wrapping trail.', ribbon],
  ['Hard-edged color bands move one way under a head moving the other way.', chase(0.07)],
  ['The whole strip drifts from blue to purple.', own(startCustom('Color change'))],
  ['A white crest rises up the prop.', own(startCustom('Rising light', '#7800dc'))],
  ['Orange breathes slowly and never goes fully dark.', own(startCustom('Slow pulse', '#ff8200'))],
  ['Orange crossfades to blue over four seconds.', { ...solid('#0000ff'), blend: cross(4) }],
  [
    'Blue fades out to black, then green fades in, over four seconds.',
    { ...solid('#00ff00'), blend: { ...cross(4), kind: 'black' } },
  ],
  [
    'Four stretches over a ribbon: replaced by red, mixed with blue, pulsing brightness, added green.',
    {
      ...ribbon,
      layers: [
        layer('Replace', 1, 40, 'replace', solid('#ff0000')),
        layer('Mix', 41, 80, 'mix', solid('#0000ff'), 50),
        layer('Scale', 81, 120, 'scale', pulse),
        layer('Add', 121, 164, 'add', solid('#006000')),
      ],
    },
  ],
  [
    'Three parts run by themselves: a fast head, a slow head and a pulse.',
    {
      effect: 'segments',
      params: {},
      segments: [
        part(
          'First',
          50,
          own({
            ...startCustom('Traveling light', '#00ff00'),
            motion: { ...startCustom().motion!, clock: seconds(1) },
          }),
        ),
        part(
          'Second',
          50,
          own({
            ...startCustom('Traveling light', '#be37ff'),
            motion: { ...startCustom().motion!, clock: seconds(4), reverse: true },
          }),
        ),
        part('Third', 64, own(startCustom('Slow pulse', '#ff8200'))),
      ],
    },
  ],
  [
    'The built-in rainbow with a white traveling light added over it.',
    {
      effect: 'rainbow',
      params: { speed: 1 },
      layers: [
        layer('Over', 0, 0, 'replace', solid('#101010')),
        layer('Head', 1, 164, 'add', own(startCustom('Traveling light', '#ffffff'))),
      ],
    },
  ],
  [
    'A heavy test: sixteen layers over the whole strip. Read the frame rate on the display.',
    {
      ...ribbon,
      layers: Array.from({ length: 16 }, (_, i) =>
        layer('Layer ' + (i + 1), 0, 0, 'mix', i % 2 ? traveling : ribbon, 20),
      ),
      blend: cross(8),
    },
  ],
];
// The rainbow stays visible, dimmed by the layer over it.
Object.assign(scenes[11]![1].layers![0]!, { mode: 'scale', ...own(startCustom('Steady', '#ffffff')) });

export const testScenes = scenes.map(([look], i) => ({ at: i * EACH, look }));
/** Lights to look at on one real prop, for receiver IDs 1 to 20. The last four lights always stay dark. */
export function testShow(): Show {
  const show = starter('Receiver 0.4.0 test', 20, 1, 60, scenes.length * EACH);
  const { design } = designerShow().profiles[0]!;
  // Bright enough to judge, and easy on a small power supply.
  Object.assign(show.profiles[0]!, { ledCount: 164, brightnessCap: 80, design, dark: [{ from: 161, to: 164 }] });
  show.clips = scenes.map(([, step], i) => ({
    effect: 'solid',
    params: {},
    ...step,
    id: 'scene' + i,
    trackId: show.tracks[0]!.id,
    start: i * EACH,
    length: EACH,
  }));
  show.marks = [0, 3, 7, 10].map((n, i) => ({ id: 'm' + i, beat: n * EACH, label: 'Cue ' + 'ABCD'[i] }));
  show.cues = { A: 'm0', B: 'm1', C: 'm2', D: 'm3' };
  return show;
}
