import { describe, expect, it } from 'vitest';
import type { RoutePoint } from './model';
import {
  fillCanvas,
  fitStroke,
  onCubic,
  routeCurves,
  routeDesign,
  routeKnots,
  splines,
  traceRoute,
  type Knot,
} from './smooth';

const smooth = (...points: [number, number][]): Knot[] => points.map(([x, y]) => ({ x, y, smooth: true }));
/** An S as two three-quarter circles that meet in the middle. */
const letterS = (t: number): RoutePoint => {
  const upper = t < 0.5;
  const a = ((upper ? -540 * t : 540 * (t - 0.5) - 90) * Math.PI) / 180;
  return { x: 240 + 60 * Math.cos(a), y: (upper ? 100 : 220) + 60 * Math.sin(a) };
};
const gap = (p: RoutePoint, line: RoutePoint[]) => Math.min(...line.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));

describe('smooth lines', () => {
  it('makes a round circle from four points', () => {
    const curves = splines(smooth([100, 0], [0, 100], [-100, 0], [0, -100]), true);
    for (const c of curves)
      for (let t = 0; t <= 1; t += 0.1) {
        const p = onCubic(c!, t);
        expect(Math.hypot(p.x, p.y)).toBeCloseTo(100, 0);
      }
  });

  it('keeps one direction through a smooth point and leaves corners sharp', () => {
    const knots = smooth([0, 0], [50, 80], [120, 60], [200, 100]);
    const way = (a: RoutePoint, b: RoutePoint) => Math.atan2(b.y - a.y, b.x - a.x);
    const [a, b] = splines(knots, false);
    expect(way(a![2], a![3])).toBeCloseTo(way(b![0], b![1]), 5);
    const plain = knots.map(({ x, y }) => ({ x, y }));
    expect(splines(plain, false)).toEqual([undefined, undefined, undefined]);
    // One corner separates what happens on either side of it.
    const cut = knots.map((k, i) => (i === 1 ? { x: k.x, y: k.y } : k));
    const other = cut.map((k, i) => (i ? k : { ...k, x: -90, y: 40 }));
    expect(splines(cut, false)[1]).toEqual(splines(other, false)[1]);
  });

  it('leaves a straight pair of points straight and meets a neighbor in its direction', () => {
    const p = onCubic(splines(smooth([0, 0], [100, 0]), false)[0]!, 0.3);
    expect(p.y).toBeCloseTo(0);
    const curves = splines(smooth([0, 0], [100, 0], [200, 100]), false, (i) =>
      i ? undefined : { from: 0, to: 0 },
    );
    expect(curves[0]).toBeUndefined();
    expect(curves[1]![1].y).toBeCloseTo(0);
  });

  it('stays finite on hairpins and repeated points', () => {
    for (const knots of [smooth([0, 0], [100, 0], [0, 0.001]), smooth([5, 5], [5, 5], [9, 9])])
      for (const p of traceRoute(knots))
        expect(Number.isFinite(p.x + p.y) && Math.hypot(p.x, p.y) < 500).toBe(true);
  });

  it('draws an S from seven clicks', () => {
    const at = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ ...letterS(i / 6), smooth: true }));
    const line = traceRoute(at, 400);
    // It eases through the middle, where two circles would switch at once.
    for (let t = 0; t <= 1; t += 0.02) expect(gap(letterS(t), line)).toBeLessThan(8);
  });
});

describe('what a profile saves', () => {
  it('keeps the outline within its limit and brings the same points back', () => {
    const knots = Array.from({ length: 40 }, (_, i) => ({
      x: 20 + i * 11,
      y: 160 + 90 * Math.sin(i),
      smooth: true,
    }));
    const saved = routeDesign(knots);
    expect(saved.points.length).toBeLessThanOrEqual(128);
    expect(routeKnots(saved)).toEqual(saved.knots);
    // Something else changed the outline, so the old points no longer describe it.
    const moved = { ...saved, points: saved.points.map((p) => ({ ...p, x: p.x / 2 })) };
    expect(routeKnots(moved)).toBe(moved.points);
  });
  it('saves corners alone as a plain outline', () => {
    const points = [
      { x: 10, y: 10 },
      { x: 90, y: 40 },
    ];
    expect(routeDesign(points)).toEqual({ points });
  });
  it('stays on the canvas even where a curve swings past its points', () => {
    const { points } = routeDesign(smooth([470, 10], [475, 160], [470, 310], [20, 315]));
    expect(points.every((p) => p.x >= 0 && p.x <= 480 && p.y >= 0 && p.y <= 320)).toBe(true);
  });
  it('fills the canvas without stretching', () => {
    const big = fillCanvas(smooth([100, 100], [110, 110], [120, 100]));
    const all = traceRoute(big);
    expect(Math.min(...all.map((p) => p.x))).toBeCloseTo(20, 0);
    expect(big[2]!.x - big[0]!.x).toBeCloseTo((big[1]!.y - big[0]!.y) * 2, 5);
  });
});

describe('a stroke drawn by hand', () => {
  // The same shake every time.
  const shake = (i: number) => Math.sin(i * 12.9898) * 1.2;
  const hand = (f: (t: number) => RoutePoint, n = 240) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const p = f(i / n);
      return { x: p.x + shake(i), y: p.y + shake(i + 99) };
    });

  it('turns a shaky S into a few smooth points', () => {
    const knots = fitStroke(hand(letterS), 3);
    expect(knots.length).toBeLessThanOrEqual(12);
    expect(knots.every((k) => k.smooth)).toBe(true);
    const line = traceRoute(knots, 400);
    for (let t = 0; t <= 1; t += 0.02) expect(gap(letterS(t), line)).toBeLessThan(5);
  });
  it('closes a loop and keeps it round', () => {
    const knots = fitStroke(
      hand((t) => ({ x: 200 + 80 * Math.cos(t * 6.25), y: 160 + 80 * Math.sin(t * 6.25) })),
      3,
    );
    expect(knots[0]).toEqual(knots.at(-1));
    expect(knots.length).toBeLessThanOrEqual(10);
    for (const p of traceRoute(knots)) expect(Math.abs(Math.hypot(p.x - 200, p.y - 160) - 80)).toBeLessThan(5);
  });
  it('finds the corners of a square and keeps its sides straight', () => {
    const box: [number, number][] = [
      [100, 100],
      [250, 100],
      [250, 250],
      [100, 250],
      [100, 100],
    ];
    const knots = fitStroke(
      hand((t) => {
        const i = Math.min(3, Math.floor(t * 4)),
          u = t * 4 - i;
        const [a, b] = [box[i]!, box[i + 1]!];
        return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u };
      }),
      3,
    );
    expect(knots.filter((k) => !k.smooth).length).toBe(5);
    expect(routeCurves(knots).filter(Boolean).length).toBeLessThanOrEqual(1);
    for (const [x, y] of box) expect(gap({ x, y }, knots)).toBeLessThan(6);
  });
  it('makes a straight stroke two points and survives a dot', () => {
    expect(
      fitStroke(
        hand((t) => ({ x: 20 + 300 * t, y: 50 + 100 * t })),
        3,
      ),
    ).toHaveLength(2);
    expect(fitStroke([{ x: 1, y: 1 }], 3)).toHaveLength(1);
    expect(
      fitStroke(
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
        3,
      ),
    ).toHaveLength(1);
  });
});
