// Isolated format experiment. Nothing in the editor or export path imports this writer.
import { z } from 'zod';
import { hit, reservedScenes } from './projects';

const uint = (max: number) => z.number().int().min(0).max(max);
const ms = uint(0xffffffff);
const byte = uint(255);
const kinds = ['solid', 'pulse', 'climb', 'chase', 'protect'] as const;
const layer = z
  .object({
    kind: z.enum(kinds),
    start: ms,
    end: ms,
    fade: ms.default(0),
    period: ms.default(0),
    ramp: ms.default(0),
    offset: uint(4095),
    count: uint(4096).positive(),
    heights: uint(4096).default(0),
    reverse: z.boolean().default(false),
    low: byte.default(0),
    high: byte.default(255),
    trail: byte.default(0),
    loss: byte.default(0),
    band: byte.default(0),
    colors: z.array(uint(0xffffff)).max(5),
  })
  .strict()
  .refine((l) => {
    if (l.end <= l.start || l.fade > l.end - l.start || l.low > l.high) return false;
    const n = l.colors.length;
    switch (l.kind) {
      case 'protect':
        return !n && !l.fade;
      case 'solid':
        return n === 1;
      case 'pulse':
        return l.period > 0 && n === (l.ramp ? 2 : 1);
      case 'climb':
        return n === 1 && l.period > 0 && l.heights > 1 && l.count > 1;
      case 'chase':
        return n > 0 && l.period > 0 && l.band > 0;
    }
  }, 'Invalid layer timing, palette or path');

export const layerProgram = z
  .object({
    leds: uint(4096).positive(),
    cap: byte,
    props: uint(20).positive(),
    cues: z.tuple([ms, ms, ms, ms]),
    layers: z.array(layer).min(1).max(512),
  })
  .strict()
  .refine((p) => p.layers.every((l) => l.offset + l.count <= p.leds), 'Layer outside strip');
export type Program = z.output<typeof layerProgram>;
type Layer = z.input<typeof layer>;

export function layeredBinary(input: unknown) {
  const program = layerProgram.parse(input);
  const bytes = new Uint8Array(32 + 56 * program.layers.length);
  const data = new DataView(bytes.buffer);
  const word = (i: number, n: number) => data.setUint16(i, n, true);
  const long = (i: number, n: number) => data.setUint32(i, n, true);
  long(0, 0x5049434f);
  word(4, 6);
  word(6, program.layers.length);
  word(8, program.leds);
  bytes.set([program.cap, program.props, 56, 0, 76, 49], 10);
  program.cues.forEach((t, j) => long(16 + j * 4, t));
  program.layers.forEach((l, j) => {
    const i = 32 + j * 56;
    [l.start, l.end, l.fade, l.period, l.ramp].forEach((t, k) => long(i + 4 * k, t));
    word(i + 20, l.offset);
    word(i + 22, l.count);
    word(i + 24, l.heights);
    bytes.set(
      [kinds.indexOf(l.kind) + 1, Number(l.reverse), l.low, l.high, l.trail, l.loss, l.band, l.colors.length],
      i + 26,
    );
    l.colors.forEach((c, k) => long(i + 36 + 4 * k, c));
  });
  return bytes;
}

// Wire addresses are zero-based. Overlapping intervals keep the outgoing
// clocks running until the last millisecond of each incoming fade.
export function layeredMinute(accent: 'none' | 'seven' | 'whole' = 'none'): Program {
  const purple = 0x7800dc,
    gold = 0xff8200;
  const eye = { kind: 'pulse', offset: 144, count: 20, low: 45, high: 240 } as const;
  const shield = {
    kind: 'chase' as const,
    offset: 77,
    count: 62,
    band: 7,
    trail: 9,
    loss: 22,
    low: 12,
    colors: [0x00ff28, 0x5aff00, purple, 0xbe37ff, 0xffffff],
  };
  function climb(start: number, end: number, fade: number, period: number): Layer[] {
    const path = {
      kind: 'climb' as const,
      start,
      end,
      fade,
      period,
      heights: 33,
      trail: 6,
      loss: 35,
      colors: [0x00ff00],
    };
    return [
      { ...path, offset: 0, count: 33 },
      { ...path, offset: 33, count: 17, reverse: true },
    ];
  }
  const build = { start: 275000, end: 285500, fade: 3000 };
  const fast = { start: 285000, end: 310000, fade: 500 };
  const resume = { start: 315000, end: 338000, fade: 1000 };
  const layers: Layer[] = [
    { ...eye, start: 265000, end: 278000, period: 4000, colors: [gold] },
    ...climb(build.start, 278400, build.fade, 3400),
    { kind: 'solid', start: 278400, end: build.end, offset: 0, count: 50, colors: [0x00c800] },
    { ...eye, ...build, period: 2200, ramp: 6000, colors: [gold, purple] },
    { ...shield, ...build, period: 110 },
    ...climb(fast.start, fast.end, fast.fade, 1155),
    { ...eye, ...fast, period: 800, colors: [purple] },
    { ...shield, ...fast, period: 35 },
  ];
  let offset = 0;
  for (const part of hit().clips[0]!.segments!) {
    layers.push({
      kind: 'solid',
      start: 310000,
      end: 316000,
      offset,
      count: part.leds,
      colors: [parseInt(String(part.params.color).slice(1), 16)],
    });
    offset += part.leds;
  }
  layers.push(
    { ...eye, ...resume, period: 1500, colors: [purple] },
    { ...shield, ...resume, period: 70 },
    { kind: 'solid', ...resume, offset: 0, count: 50, colors: [0x00c800] },
    { kind: 'solid', start: 335000, end: 340000, fade: 3000, offset: 0, count: 144, colors: [0] },
    { ...eye, start: 335000, end: 340000, fade: 3000, period: 3800, colors: [gold] },
    { kind: 'protect', start: 0, end: 1090773, offset: 50, count: 27, colors: [] },
    { kind: 'protect', start: 0, end: 1090773, offset: 139, count: 5, colors: [] },
  );
  if (accent !== 'none')
    layers.push({
      kind: 'solid',
      start: 320000,
      end: 320300,
      offset: accent === 'seven' ? 82 : 0,
      count: accent === 'seven' ? 7 : 164,
      colors: [gold],
    });
  return layerProgram.parse({ leds: 164, props: 18, cap: 200, cues: [0, 198000, 310000, 474000], layers });
}

export function layeredBudget(): Program {
  const program = layeredMinute('seven');
  // This path includes the two neighboring eye scenes needed for the fades.
  const layers: Layer[] = [...program.layers];
  for (const clip of reservedScenes(265, 340)) {
    let offset = 0;
    for (const segment of clip.segments!) {
      layers.push({
        kind: 'solid',
        start: Math.round(clip.start * 1000),
        end: Math.round((clip.start + clip.length) * 1000),
        offset,
        count: segment.leds,
        colors: [0],
      });
      offset += segment.leds;
    }
  }
  return layerProgram.parse({ ...program, layers });
}
