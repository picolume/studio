import { appendCorner, closeLine, MM } from './drawing';
import { addRun, editRun, emptyInstallation, reverseLegs } from './installation';
import type { PlanDrawing, PlanInstallation, PlanLine, PlanOval, PlanRun } from './model';

/** Props from the planning notes, shared by the light map and motion tests. */
export const inch = MM.in;
export function line(id: string, names: string[], ...points: [number, number][]): PlanLine {
  let out: PlanLine = { kind: 'line', id, closed: false, corners: [], sections: [] };
  points.forEach(([x, y], i) => (out = appendCorner(out, { x: x * inch, y: y * inch }, names[i - 1] ?? '', true)));
  return { ...out, sections: out.sections.map((s) => ({ ...s, id: id + ':' + s.name })) };
}
export const inches = (...pieces: PlanDrawing['pieces']): PlanDrawing => ({ unit: 'in', pieces });
export const arch = () => line('arch', ['Left', 'Top', 'Right'], [0, 0], [0, 36], [24, 36], [24, 0]);
export const strip = (patch: Partial<PlanRun> = {}, drawing = inches(arch())) =>
  editRun(addRun(emptyInstallation(), drawing, 'run'), 'run', {
    spacing: 2 * inch,
    start: inch,
    end: inch,
    ...patch,
  });
/** Reported 2026 wiring. The shape is only a sketch, as it is in the notes. */
export function band(): { drawing: PlanDrawing; installation: PlanInstallation } {
  const eye: PlanOval = {
    kind: 'oval',
    id: 'eye',
    name: 'Eye',
    x: 40 * inch,
    y: 50 * inch,
    width: 10 * inch,
    height: 6 * inch,
    rotation: 0,
    start: 0,
    clockwise: true,
  };
  const shield = closeLine(line('shield', ['A', 'B', 'C'], [30, 0], [20, 20], [30, 40], [40, 20]), 'D');
  const drawing = inches(line('leg', ['Shin', 'Thigh'], [0, 0], [3, 20], [0, 40]), shield, eye);
  const run = (name: string, leds: number, patch: Partial<PlanRun>): PlanRun => ({
    id: name,
    name,
    use: 'show',
    back: false,
    first: null,
    leds,
    spacing: null,
    start: 0,
    end: 0,
    path: [],
    ...patch,
  });
  const leg = [
    { section: 'leg:Shin', reverse: false },
    { section: 'leg:Thigh', reverse: false },
  ];
  return {
    drawing,
    installation: {
      pins: [],
      runs: [
        run('Leg up', 33, { first: 1, path: leg }),
        run('Leg down', 17, { first: 34, back: true, path: reverseLegs(leg) }),
        run('Route to shield', 27, { first: 51, use: 'dark', back: true }),
        run('Shield', 62, {
          first: 78,
          path: shield.sections.map((s) => ({ section: s.id, reverse: false })),
        }),
        run('Route to eye', 5, { first: 140, use: 'dark', back: true }),
        run('Eye', 20, { first: 145, path: [{ section: 'eye', reverse: false }] }),
      ],
    },
  };
}
