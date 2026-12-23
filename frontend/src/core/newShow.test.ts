import { expect, it } from 'vitest';
import { describeShow, studioInstructions } from './aiContext';
import { interpretReply } from './assistant';
import { savedEffects } from './access';
import { openingShow } from './studio';

const reply = (...actions: unknown[]) => JSON.stringify({ message: 'Draft', actions });
/** Every JSON example the assistant is shown, found by matching braces. */
function examples(text: string) {
  const found: Record<string, unknown>[] = [];
  for (let i = text.indexOf('{"op":'); i >= 0; i = text.indexOf('{"op":', i + 1)) {
    let depth = 0;
    let j = i;
    do depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
    while (depth && ++j < text.length);
    found.push(JSON.parse(text.slice(i, j + 1)));
  }
  return found;
}
const example = (op: string) => examples(studioInstructions).find((a) => a.op === op)!;

it('teaches the assistant examples that work as written', () => {
  const show = openingShow();
  const drafted = interpretReply(show, reply(example('newEffect'), example('placeEffect'))).proposal!;
  expect(drafted.show.clips.find((c) => c.start === 8)).toMatchObject({ length: 16, effect: 'custom' });
  expect(drafted.keeps).toEqual([]);
  const fresh = interpretReply(show, reply(example('newShow'), example('newEffect'))).proposal!;
  expect(fresh).toMatchObject({ newShow: true, show: { name: 'Fall show', lengthBeats: 256 } });
  // The names it is told to expect.
  expect(fresh.show.tracks.map((t) => t.name)).toEqual(['Section 1', 'Section 2', 'Section 3']);
  expect(fresh.show.groups.map((g) => g.name)).toEqual(['Section 1', 'Section 2', 'Section 3']);
  const one = interpretReply(show, reply({ ...example('newShow'), performers: 18, sections: 1 })).proposal!;
  expect(one.show.tracks.map((t) => t.name)).toEqual(['All props']);
  expect(one.show.groups.map((g) => g.name)).toEqual(['All props', ...[1, 2, 3, 4, 5, 6].map((n) => 'Trio ' + n)]);
});

it('leaves effects from the open show behind and lets the chosen ones through', () => {
  const show = interpretReply(openingShow(), reply(example('newEffect'))).proposal!.show;
  const place = { op: 'placeEffect', effect: 'Comet', track: 'Section 1', start: 0 };
  const here = savedEffects(show, [], (id) => id);
  const kept = savedEffects(
    openingShow(),
    here.map((e) => e.item),
    (id) => id,
  );
  expect(() => interpretReply(show, reply(example('newShow'), place), undefined, here)).toThrow();
  const { proposal } = interpretReply(show, reply(example('newShow'), place), undefined, kept);
  expect(proposal!.show.clips).toHaveLength(1);
  const names = (effects?: typeof here) =>
    JSON.stringify(describeShow(openingShow(), 'Overview', 0, null, [], [], null, effects));
  expect(names()).not.toContain('Comet');
  expect(names(kept)).toContain('Comet');
});
