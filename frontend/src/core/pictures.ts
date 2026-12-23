import { AccessError, refs, type Sharing } from './access';
import type { RoutePoint, Show } from './model';
import { planLights } from './plans';
import { partColors, profileLights } from './props';
import { tempoMapOf } from './tempo';

/** What goes in a picture for an AI. ui/picture.ts draws it. */
export type Camera = 'Overhead' | 'Stadium' | 'Strips';
export interface Dot {
  at: RoutePoint;
  color: string;
  dark: boolean;
}
export type Frame =
  | { kind: 'show'; caption: string; show: Show; ms: number; camera: Camera }
  | { kind: 'prop'; caption: string; lights: Dot[]; labels: number[] };

export const MOST_FRAMES = 8;
const cameras: readonly Camera[] = ['Overhead', 'Stadium', 'Strips'];

/** Numbers worth writing beside a prop: both ends of each part, and a few in between. */
function numbered(total: number, starts: number[]) {
  const every = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((n) => total / n <= 12) ?? 500;
  const wanted = new Set([1, total, ...starts]);
  for (let i = every; i < total; i += every)
    if ([...wanted].every((n) => Math.abs(n - i) >= every / 2)) wanted.add(i);
  return [...wanted].sort((a, b) => a - b);
}
export function propFrame(show: Show, id: string, caption: string): Extract<Frame, { kind: 'prop' }> {
  const p = show.profiles.find((x) => x.id === id)!;
  // Nobody has drawn a plain strip, so it lies flat with the data input on the left.
  const flat = Array.from({ length: p.ledCount }, (_, i) => ({ x: 20 + (440 * (i + 0.5)) / p.ledCount, y: 160 }));
  const spots = p.design ? profileLights(p.design, p.ledCount) : flat;
  let end = 0;
  const parts = (p.design?.parts ?? []).map((x) => [end + 1, (end += x.leds)] as const);
  const lights = spots.map((at, i) => {
    const part = parts.findIndex(([from, to]) => i + 1 >= from && i + 1 <= to);
    return {
      at: at ?? flat[i]!,
      color: partColors[Math.max(0, part) % partColors.length]!,
      dark: !!p.dark?.some((r) => i + 1 >= Math.min(r.from, r.to) && i + 1 <= Math.max(r.from, r.to)),
    };
  });
  return {
    kind: 'prop',
    caption,
    lights,
    labels: numbered(
      p.ledCount,
      parts.map(([from]) => from),
    ),
  };
}
function planFrame(show: Show, id: string, caption: string): Extract<Frame, { kind: 'prop' }> {
  const map = planLights(show.plans.find((x) => x.id === id)!);
  const placed = map.lights.filter((l) => l.point);
  if (!placed.length)
    throw new AccessError(
      'nothing_to_see',
      'No light of that plan has a place yet.',
      'A plan needs a path, and a count or a spacing for its runs.',
    );
  const runs = map.runs.map((r) => r.run.id);
  const lights = placed.map((l) => ({
    // A plan measures upward, and a picture counts down from the top.
    at: { x: l.point!.x, y: -l.point!.y },
    color: partColors[Math.max(0, runs.indexOf(l.run)) % partColors.length]!,
    dark: l.dark,
  }));
  return { kind: 'prop', caption, lights, labels: numbered(lights.length, []) };
}

/** What an AI app asked to see. Names appear only when they are shared. */
export function chooseFrames(raw: Record<string, unknown>, base: Show, next: Show, sharing: Sharing) {
  const { prop, plan, beats, camera } = raw;
  const bad = (message: string) => new AccessError('bad_request', message);
  const asked = (['prop', 'plan', 'beats'] as const).filter((k) => raw[k] !== undefined);
  const [what] = asked;
  if (!what || asked.length > 1) throw bad('Ask for a prop, a plan or beats, one at a time.');
  const r = refs(base);
  if (what !== 'beats') {
    if (camera !== undefined) throw bad('camera goes with beats.');
    const kind = what;
    const value = kind === 'prop' ? prop : plan;
    const all: { id: string; name: string }[] = kind === 'prop' ? next.profiles : next.plans;
    const known = r[kind];
    // Something this draft made has no ref yet, but the app named it.
    const item = all.find((x) =>
      known.has(x.id)
        ? known.get(x.id) === value
        : typeof value === 'string' && x.name.toLowerCase() === value.trim().toLowerCase(),
    );
    if (!item)
      throw new AccessError('unknown_ref', 'There is no ' + kind + ' like that.', 'Inspect topic ' + kind + 's.');
    const called = known.get(item.id) ?? item.name;
    const caption = sharing.names && called !== item.name ? called + ' · ' + item.name : called;
    const frame = kind === 'prop' ? propFrame(next, item.id, caption) : planFrame(next, item.id, caption);
    return {
      frames: [frame],
      note:
        'Each dot is one light, numbered from 1 at the data input. Colors only tell ' +
        (kind === 'prop' ? 'parts' : 'runs') +
        ' apart. Hollow dots always stay dark. It has no physical scale, and nobody has compared it with a real prop.',
    };
  }
  if (
    !Array.isArray(beats) ||
    !beats.length ||
    beats.length > MOST_FRAMES ||
    beats.some((b) => typeof b !== 'number' || !(b >= 0 && b < next.lengthBeats))
  )
    throw bad('beats must be 1 to ' + MOST_FRAMES + ' beats from 0 to before ' + next.lengthBeats + '.');
  if (camera !== undefined && !cameras.includes(camera as Camera))
    throw bad('camera must be ' + cameras.join(', ') + '.');
  const view = (camera as Camera | undefined) ?? (sharing.positions ? 'Overhead' : 'Strips');
  if (view !== 'Strips' && !sharing.positions)
    throw new AccessError(
      'not_shared',
      view + ' shows where people stand, which the user has not shared.',
      'Use camera Strips, or ask them to turn on Positions in Studio.',
    );
  const shown = sharing.names
    ? next
    : {
        ...next,
        performers: next.performers.map((p, i) => ({
          ...p,
          label: r.person.get(p.id)?.replace('person', '') ?? 'new ' + (i + 1),
        })),
      };
  const tm = tempoMapOf(next.tempo);
  return {
    frames: (beats as number[]).map((b): Frame => ({
      kind: 'show',
      caption: 'Beat ' + +b.toFixed(3),
      show: shown,
      ms: Math.floor(tm.beatToMs(b)),
      camera: view,
    })),
    note:
      (view === 'Strips'
        ? 'Every performer’s prop at that beat, in the order of topic performers. ' +
          (sharing.names ? '' : 'Numbers are person refs. ')
        : 'The field at that beat. ') + 'This is what the show file says, not a photo of a real prop.',
  };
}

/** The props and plans a draft adds or changes, as they are in one of the two shows. */
export function changedProps(base: Show, next: Show, show: Show) {
  const text = JSON.stringify;
  const changed = <T extends { id: string }>(was: T[], is: T[], all: T[]) =>
    all.filter((x) => {
      const other = was.find((w) => w.id === x.id);
      const now = is.find((n) => n.id === x.id);
      return now && text(other) !== text(now);
    });
  return [
    ...changed(base.profiles, next.profiles, show.profiles).map((p) => propFrame(show, p.id, p.name)),
    ...changed(base.plans, next.plans, show.plans)
      .filter((p) => planLights(p).lights.some((l) => l.point))
      .map((p) => planFrame(show, p.id, 'Plan · ' + p.name)),
  ].slice(0, 4);
}

/** What the chat in Studio sends when somebody ticks Picture: the show now, or its draft, and its props. */
export function chatFrames(base: Show, draft: { show: Show; start: number } | null, beat: number): Frame[] {
  const show = draft?.show ?? base;
  const last = Math.max(0, show.lengthBeats - 0.01);
  const beats = (draft ? [0, 2, 4] : [0]).map((n) => Math.min(last, (draft?.start ?? beat) + n));
  const tm = tempoMapOf(show.tempo);
  return [
    ...[...new Set(beats)].map((b): Frame => ({
      kind: 'show',
      caption: (draft ? 'Your last draft at beat ' : 'The show at beat ') + +b.toFixed(2),
      show,
      ms: Math.floor(tm.beatToMs(b)),
      camera: 'Overhead',
    })),
    ...show.profiles.slice(0, 4).map((p) => propFrame(show, p.id, 'Prop ' + p.name)),
  ];
}
