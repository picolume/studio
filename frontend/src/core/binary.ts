import type { WireShow } from './compile';
import { MAX_KEYS, KEY_BYTES, keySpeed, keyWidth } from './animation';
import { curves } from './model';
import { RECEIVER_MAX_EVENTS, HEADER_BYTES, EVENT_BYTES, CUE_BYTES, RECEIVER_FORMAT, keyCount } from './compile';

export const maxLightingBytes =
  HEADER_BYTES + EVENT_BYTES * RECEIVER_MAX_EVENTS + MAX_KEYS * KEY_BYTES + CUE_BYTES;

// Compare raw bytes, including padding and profile defaults. A matching event
// count or a matching duration alone cannot identify a show.
export function lightingDifferences(wire: WireShow, file: Uint8Array): string[] {
  if (file.length < HEADER_BYTES || file.length > maxLightingBytes)
    throw Error('Unexpected lighting file size. Choose a complete Studio show.bin.');
  const data = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const version = data.getUint16(4, true);
  if (data.getUint32(0, true) !== 0x5049434f || version !== RECEIVER_FORMAT)
    throw Error('Choose a v5 show.bin. Re-export older shows from their .lum projects.');
  const count = data.getUint16(6, true);
  const keys = data.getUint16(8, true);
  if (keys > MAX_KEYS) throw Error('Invalid keyframe count');
  const end = HEADER_BYTES + count * EVENT_BYTES + keys * KEY_BYTES;
  if (count > RECEIVER_MAX_EVENTS || (file.length !== end && file.length !== end + CUE_BYTES))
    throw Error('The lighting file is incomplete or has an invalid event count.');
  const expected = showBinary(wire);
  const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
  const differences: string[] = [];

  if (!same(expected.subarray(8, 16), file.subarray(8, 16))) differences.push('header');
  if (!same(expected.subarray(16, HEADER_BYTES), file.subarray(16, HEADER_BYTES)))
    differences.push('prop settings');
  const expectedEnd = HEADER_BYTES + wire.events.length * EVENT_BYTES + keyCount(wire.events) * KEY_BYTES;
  if (!same(expected.subarray(HEADER_BYTES, expectedEnd), file.subarray(HEADER_BYTES, end)))
    differences.push(
      count === wire.events.length
        ? 'lighting events'
        : `event count (${count} in file, ${wire.events.length} in Studio)`,
    );
  if (!same(expected.subarray(expectedEnd), file.subarray(end))) differences.push('remote cues');
  return differences;
}

// The last four bytes specify the LED range. Zero means whole strip.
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
  const version = RECEIVER_FORMAT;
  const keys = keyCount(events);
  if (keys > MAX_KEYS) throw Error('Receiver keyframe limit exceeded');
  const data = new Uint8Array(
    HEADER_BYTES + events.length * EVENT_BYTES + keys * KEY_BYTES + (hasCues ? CUE_BYTES : 0),
  );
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
  word(4, version);
  word(6, events.length);
  word(8, keys);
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
  let remaining = 0;
  let previous = '';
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
    if (e.range) {
      const { offset, count } = e.range;
      const key = JSON.stringify([e.props, e.startMs, e.durationMs]);
      const leds = dv.getUint16(16 + prop(e.props[0]!) * 8, true);
      if (!remaining) {
        remaining = leds;
        previous = key;
      }
      if (
        e.effect === 'off' ||
        key !== previous ||
        leds > 4096 ||
        e.props.some((id) => dv.getUint16(16 + prop(id) * 8, true) !== leds) ||
        offset !== leds - remaining ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > remaining
      )
        throw Error('Invalid segment group');
      word(i + 48, offset);
      word(i + 50, count);
      remaining -= count;
    } else if (remaining) throw Error('Incomplete segment group');
    i += EVENT_BYTES;
  }
  if (remaining) throw Error('Incomplete segment group');
  // V5 appends the keyframes in event order before the optional cue trailer.
  events.forEach((e, index) => {
    if (!e.keys) return;
    if (e.keys.length > 16 || e.keys[0]?.at !== 0 || e.keys.at(-1)?.at !== 100)
      throw Error('Invalid keyframe span');
    let previous = -1;
    for (const k of e.keys) {
      const rgb = color(k.color);
      const curve = curves.indexOf(k.curve);
      if (
        !Number.isInteger(k.at) ||
        k.at <= previous ||
        curve < 0 ||
        !Number.isInteger(k.brightness) ||
        k.brightness < 0 ||
        k.brightness > 100 ||
        !(k.speed >= 0.05 && k.speed <= 5 && k.width >= 0.05 && k.width <= 1)
      )
        throw Error('Invalid animation key');
      previous = k.at;
      word(i, index);
      data.set(
        [k.at, k.brightness, rgb >> 16, (rgb >> 8) & 255, rgb & 255, keySpeed(k), keyWidth(k), curve],
        i + 2,
      );
      i += KEY_BYTES;
    }
  });
  if (hasCues) {
    data.set([67, 85, 69, 49], i);
    word(i + 4, 1);
    word(i + 6, 4);
    cues.forEach((c, j) => long(i + 8 + 4 * j, c ?? 0xffffffff));
  }
  return data;
}
