import type { Beat, TempoSegment } from './model';

export interface MeasurePosition {
  /** 1-based measure number. */
  measure: number;
  /** 1-based count within the measure; may be fractional. */
  count: number;
  beatsPerMeasure: number;
}

interface Seg extends TempoSegment {
  endBeat: Beat;
  startMs: number;
  msPerBeat: number;
  /** 1-based measure number at startBeat. */
  startMeasure: number;
}

/**
 * Converts between beats, milliseconds and measure:count positions.
 * Built once per tempo map; immutable.
 */
export class TempoMap {
  private readonly segs: Seg[];

  constructor(segments: readonly TempoSegment[]) {
    if (segments.length === 0) throw new Error('Tempo map needs at least one segment');
    const sorted = [...segments].sort((a, b) => a.startBeat - b.startBeat);
    if (sorted[0]!.startBeat !== 0) throw new Error('Tempo map must start at beat 0');
    let ms = 0;
    let measure = 1;
    this.segs = sorted.map((s, i) => {
      if (!(s.bpm > 0)) throw new Error(`Tempo at beat ${s.startBeat} must be above 0`);
      if (!(s.beatsPerMeasure > 0)) throw new Error(`Meter at beat ${s.startBeat} must have at least 1 beat`);
      const next = sorted[i + 1];
      const endBeat = next ? next.startBeat : Infinity;
      const msPerBeat = 60000 / s.bpm;
      const seg: Seg = { ...s, endBeat, startMs: ms, msPerBeat, startMeasure: measure };
      if (next) {
        ms += (endBeat - s.startBeat) * msPerBeat;
        measure += (endBeat - s.startBeat) / s.beatsPerMeasure;
      }
      return seg;
    });
  }

  private segAtBeat(b: Beat): Seg {
    let found = this.segs[0]!;
    for (const s of this.segs) if (b >= s.startBeat) found = s;
    return found;
  }

  private segAtMs(ms: number): Seg {
    let found = this.segs[0]!;
    for (const s of this.segs) if (ms >= s.startMs) found = s;
    return found;
  }

  beatToMs(b: Beat): number {
    const s = this.segAtBeat(Math.max(0, b));
    return s.startMs + (Math.max(0, b) - s.startBeat) * s.msPerBeat;
  }

  msToBeat(ms: number): Beat {
    const s = this.segAtMs(Math.max(0, ms));
    return s.startBeat + (Math.max(0, ms) - s.startMs) / s.msPerBeat;
  }

  bpmAt(b: Beat): number {
    return this.segAtBeat(b).bpm;
  }

  msPerBeatAt(b: Beat): number {
    return this.segAtBeat(b).msPerBeat;
  }

  segments(): readonly TempoSegment[] {
    return this.segs.map(({ startBeat, bpm, beatsPerMeasure }) => ({ startBeat, bpm, beatsPerMeasure }));
  }

  position(b: Beat): MeasurePosition {
    const s = this.segAtBeat(Math.max(0, b));
    const into = (Math.max(0, b) - s.startBeat) / s.beatsPerMeasure;
    const whole = Math.floor(into + 1e-9);
    const measure = Math.floor(s.startMeasure + 1e-9) + whole;
    const count = (into - whole) * s.beatsPerMeasure + 1;
    return { measure, count, beatsPerMeasure: s.beatsPerMeasure };
  }

  /** Beat at the start of a 1-based measure, plus an optional 1-based count. */
  beatOf(measure: number, count = 1): Beat {
    let s = this.segs[0]!;
    for (const seg of this.segs) if (measure >= Math.floor(seg.startMeasure + 1e-9)) s = seg;
    return s.startBeat + (measure - Math.floor(s.startMeasure + 1e-9)) * s.beatsPerMeasure + (count - 1);
  }

  /** Beats where measures start before lengthBeats, followed by lengthBeats (the final barline). */
  measureStarts(lengthBeats: Beat): Beat[] {
    const out: Beat[] = [];
    for (const s of this.segs) {
      const end = Math.min(s.endBeat, lengthBeats);
      for (let b = s.startBeat; b < end - 1e-9; b += s.beatsPerMeasure) out.push(b);
    }
    out.push(lengthBeats);
    return out;
  }
}

export function formatPosition(p: MeasurePosition): string {
  const c = Math.abs(p.count - Math.round(p.count)) < 1e-6 ? String(Math.round(p.count)) : p.count.toFixed(1);
  return `m${p.measure} · ${c}`;
}

export function formatTime(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, '0')}`;
}

const cache = new WeakMap<readonly TempoSegment[], TempoMap>();
/** Memoized TempoMap for an (immutable) tempo array. */
export function tempoMapOf(tempo: readonly TempoSegment[]): TempoMap {
  let m = cache.get(tempo);
  if (!m) {
    m = new TempoMap(tempo);
    cache.set(tempo, m);
  }
  return m;
}
