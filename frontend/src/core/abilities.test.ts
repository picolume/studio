import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { abilities, allOps, nameWords, refWords, tell } from './abilities';
import { refs, savedEffects, type Sharing } from './access';
import { planAppDraft } from './appDraft';
import { studioInstructions } from './aiContext';
import { compileShow } from './compile';
import type { Show } from './model';
import { MAX_PROPOSAL_ACTIONS, planProposal } from './proposals';
import { openingShow } from './studio';
import { fillTools } from './toolText';

const all: Sharing = { names: true, positions: true, drafts: true, playback: true };
/** Every JSON example in a text, found by matching braces. */
export function examples(text: string) {
  const found: Record<string, any>[] = [];
  for (let i = text.indexOf('{"op":'); i >= 0; i = text.indexOf('{"op":', i + 1)) {
    let depth = 0;
    let j = i;
    do depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
    while (depth && ++j < text.length);
    found.push(JSON.parse(text.slice(i, j + 1)));
  }
  return found;
}

/** A show with one of everything an example points at, all of it made by the same abilities. */
function workshop(): Show {
  const opening = openingShow();
  const half = [
    {
      name: 'Left',
      leds: 82,
      effect: 'solid',
      color: '#FFFFFF',
      later: [{ at: 2, light: { effect: 'solid', color: '#00FF00' } }],
    },
    { name: 'Right', leds: 82, effect: 'solid', color: '#FF0000' },
  ];
  const design = {
    color: {
      stops: [
        { at: 0, color: '#FFFFFF' },
        { at: 100, color: '#0044FF' },
      ],
    },
  };
  const { show } = planProposal({ ...opening, clips: [], lengthBeats: 128 }, [
    { op: 'rename', name: 'Workshop' },
    {
      op: 'lighting',
      track: opening.tracks[0]!.id,
      start: 8,
      steps: [
        {
          length: 16,
          parts: half,
          layers: [{ name: 'Tips', light: { effect: 'sparkle', color: '#FFFFFF' } }],
          blend: { kind: 'cross', length: 2 },
        },
      ],
      saveAs: 'Blue and gold',
      as: 'split',
    },
    { op: 'newEffect', name: 'Comet', design },
    { op: 'palette', name: 'Fall', colors: [{ color: '#8B2500' }, { color: '#FFB347' }] },
    { op: 'group', name: 'Spare', performers: [opening.performers[0]!.id] },
    { op: 'tempo', beat: 32, bpm: 90 },
    { op: 'prop', name: 'Spare hoop', leds: 120 },
    { op: 'phrase', name: 'Verse 1', from: 16, to: 48 },
    { op: 'moment', name: 'Big hit', beat: 64 },
    {
      op: 'plan',
      name: 'Tall arch',
      stripType: 'WS2812B',
      colorOrder: 'GRB',
      unit: 'in',
      pieces: [
        {
          points: [
            [0, 0],
            [0, 60],
          ],
          closed: false,
        },
      ],
      runs: [{ leds: 164, path: [{ section: 1 }] }],
    },
    { op: 'formation', beat: 60, shape: 'Block', name: 'Late' },
  ]);
  return show;
}

describe('what AI is told', () => {
  it('is written into the helper', () => {
    const file = readFileSync(new URL('../../../internal/access/tools.json', import.meta.url), 'utf8').replace(
      /\r\n/g,
      '\n',
    );
    const tools = JSON.parse(file);
    expect(fillTools(tools), 'Run npm run abilities').toBe(file);
    // Some apps cut a longer description off.
    for (const t of tools) expect(t.description.length, t.name).toBeLessThan(2048);
    expect(JSON.stringify(tools)).not.toMatch(/‹|›/);
  });

  it('fits in a request to every provider', () => {
    // The limit in app_ai.go.
    expect(new TextEncoder().encode(studioInstructions).length).toBeLessThan(64000);
    expect(studioInstructions).not.toMatch(/‹|›/);
    for (const op of allOps) expect(studioInstructions).toContain('"op":"' + op + '"');
    expect(studioInstructions).toContain('up to ' + MAX_PROPOSAL_ACTIONS + ' ordered actions');
  });
});

describe('every example', () => {
  const show = workshop();
  const effects = savedEffects(show, [], () => 'effect1');
  const cases = abilities.flatMap((t) => {
    // Refs point at the first of a kind. These need a different one.
    const text = tell(t, refWords);
    return examples(text).map((a, i) => ({ name: t.op + (i ? ' ' + (i + 1) : ''), op: t.op, action: a }));
  });
  /** What an example needs first, or a target that suits it better than the first one. */
  const before: Record<string, object[]> = {
    // Split clips have to follow a prop to its new size.
    prop: [{ op: 'deleteClip', clip: 'clip1' }],
    editProp: [{ op: 'deleteClip', clip: 'clip1' }],
    giveProp: [{ op: 'deleteClip', clip: 'clip1' }],
    fitParts: [{ op: 'editProp', prop: 'prop1', leds: 120 }],
    groupSections: [{ op: 'section', section: 'section1', name: 'Band' }],
  };
  const change: Record<string, (a: Record<string, any>) => Record<string, any>> = {
    deleteGroup: (a) => ({ ...a, group: refs(show).group.get(show.groups.find((g) => g.name === 'Spare')!.id) }),
    // The rest of these would repeat what the show already has.
    relight: (a) => ({ ...a, part: 1 }),
    blend: (a) => ({ ...a, length: 3 }),
    giveProp: (a) => ({ ...a, prop: 'prop2' }),
    deleteProp: (a) => ({ ...a, prop: 'prop2' }),
    extend: (a) => ({ ...a, length: 192 }),
    numberProps: (a) => ({ ...a, first: 40 }),
    editSet: (a) => ({ ...a, set: refs(show).set.get(show.drill.find((s) => s.label === 'Late')!.id), beat: 62 }),
  };
  it('covers every action', () => {
    expect(new Set(cases.map((c) => c.op))).toEqual(new Set(allOps));
    expect(new Set(allOps).size).toBe(allOps.length);
  });
  it.each(cases)('works for an outside app: $name', ({ op, action }) => {
    const { show: next, changes } = planAppDraft(
      show,
      [...(before[op] ?? []), (change[op] ?? ((a) => a))(action)],
      all,
      effects,
    );
    expect(changes.length).toBeGreaterThan(0);
    expect(JSON.stringify(next)).not.toBe(JSON.stringify(show));
    expect(() => compileShow(next)).not.toThrow();
  });
  it('names something real for the chat', () => {
    for (const t of abilities) expect(() => examples(tell(t, nameWords))).not.toThrow();
  });
});
