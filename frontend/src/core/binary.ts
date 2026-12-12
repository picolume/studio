import type { WireShow } from './compile';
import { RECEIVER_MAX_EVENTS, HEADER_BYTES, EVENT_BYTES, CUE_BYTES } from './compile';

export const maxLightingBytes = HEADER_BYTES + EVENT_BYTES * RECEIVER_MAX_EVENTS + CUE_BYTES;

// Compare raw bytes, including padding and profile defaults. A matching event
// count or a matching duration alone cannot identify a show.
export function lightingDifferences(wire: WireShow, file: Uint8Array): string[] {
  if (file.length < HEADER_BYTES || file.length > maxLightingBytes)
    throw Error('Unexpected lighting file size. Choose a complete Studio show.bin.');
  const data = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (data.getUint32(0, true) !== 0x5049434f || data.getUint16(4, true) !== 3)
    throw Error('Choose a PicoLume v3 show.bin.');
  const count = data.getUint16(6, true);
  const end = HEADER_BYTES + count * EVENT_BYTES;
  if (count > RECEIVER_MAX_EVENTS || (file.length !== end && file.length !== end + CUE_BYTES))
    throw Error('The lighting file is incomplete or has an invalid event count.');
  const expected = showBinary(wire);
  const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
  const differences: string[] = [];
  if (!same(expected.subarray(8, 16), file.subarray(8, 16))) differences.push('header');
  if (!same(expected.subarray(16, HEADER_BYTES), file.subarray(16, HEADER_BYTES)))
    differences.push('prop settings');
  const expectedEnd = HEADER_BYTES + wire.events.length * EVENT_BYTES;
  if (!same(expected.subarray(HEADER_BYTES, expectedEnd), file.subarray(HEADER_BYTES, end)))
    differences.push(
      count === wire.events.length
        ? 'lighting events'
        : `event count (${count} in file, ${wire.events.length} in Studio)`,
    );
  if (!same(expected.subarray(expectedEnd), file.subarray(end))) differences.push('remote cues');
  return differences;
}

// Little endian v3 layout. Keep byte-for-byte parity with internal/showbin.
const codes: Record<string, number> = {
  off: 0,
  solid: 1,
  flash: 2,
  strobe: 3,
  rainbow: 4,
  rainbowHold: 5,
  chase: 6,
  wipe: 9,
  scanner: 10,
  meteor: 11,
  fire: 12,
  heartbeat: 13,
  glitch: 14,
  energy: 15,
  sparkle: 16,
  breathe: 17,
  alternate: 18,
};
export function showBinary({ events, profiles, cues }: WireShow) {
  if (events.length > RECEIVER_MAX_EVENTS) throw Error('Receiver event limit exceeded');
  const hasCues = cues.some((c) => c != null);
  const data = new Uint8Array(HEADER_BYTES + events.length * EVENT_BYTES + (hasCues ? CUE_BYTES : 0));
  const dv = new DataView(data.buffer);
  const word = (at: number, value: number) => dv.setUint16(at, value, true);
  const long = (at: number, value: number) => dv.setUint32(at, value, true);
  const byte = (v: number) => Math.max(0, Math.min(255, v));
  const prop = (n: number) => {
    if (!Number.isInteger(n) || n < 1 || n > 224) throw Error('Invalid prop ID');
    return n - 1;
  };
  const color = (hex: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Invalid color');
    return parseInt(hex.slice(1), 16);
  };
  long(0, 0x5049434f);
  word(4, 3);
  word(6, events.length);
  for (let i = 16; i < HEADER_BYTES; i += 8) {
    word(i, 164);
    data[i + 4] = 255;
  }
  for (const p of profiles)
    for (const id of p.props) {
      const i = 16 + prop(id) * 8;
      word(i, p.ledCount);
      data.set([p.ledType, p.colorOrder, p.brightnessCap], i + 2);
    }
  let i = HEADER_BYTES;
  for (const e of events) {
    const code = codes[e.effect];
    if (typeof code !== 'number' || !e.durationMs || !e.props.length || e.startMs + e.durationMs > 0xffffffff)
      throw Error('Invalid event');
    long(i, e.startMs);
    long(i + 4, e.durationMs);
    data.set([code, byte((e.speed > 0 ? e.speed : 1) * 50), byte(e.width * 255), Number(e.reverse)], i + 8);
    long(i + 12, color(e.color));
    long(i + 16, color(e.color2));
    for (const id of e.props) {
      const bit = prop(id),
        address = i + 20 + (bit >> 3);
      data[address] = data[address]! | (1 << (bit % 8));
    }
    i += EVENT_BYTES;
  }
  if (hasCues) {
    data.set([67, 85, 69, 49], i);
    word(i + 4, 1);
    word(i + 6, 4);
    cues.forEach((c, j) => long(i + 8 + 4 * j, c ?? 0xffffffff));
  }
  return data;
}
