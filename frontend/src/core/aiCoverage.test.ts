import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { allOps } from './abilities';
import { edits, fields } from './aiCoverage';
import { studioInstructions } from './aiContext';
import { showSchema } from './schema';

const source = (dir: string) =>
  readdirSync(new URL(dir, import.meta.url))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    .map((f) => ({ file: f, text: readFileSync(new URL(dir + f, import.meta.url), 'utf8') }));

/** The first argument of the call that opens at `from`, whatever it nests. */
function firstArgument(text: string, from: number) {
  let depth = 0;
  let quote = '';
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (/['"`]/.test(c)) quote = c;
    else if (/[([{]/.test(c)) depth++;
    else if (/[)\]}]/.test(c) && !depth--) return text.slice(from, i);
    else if (c === ',' && !depth) return text.slice(from, i);
  }
  return '';
}
/** The names people see in Undo, wherever the interface writes them. */
function editNames() {
  const found = new Map<string, string>();
  const strings = /(['"`])([A-Z](?:(?!\1).)*)\1/g;
  for (const { file, text } of [...source('../ui/'), ...source('../state/'), ...source('../')]) {
    // Some files put edit behind a function of their own, which takes the same label.
    const wrappers = [...text.matchAll(/(?:function|const) (\w+)(?: =)? ?\(label: string/g)].map((m) => m[1]);
    const calls = new RegExp('\\b(?:' + ['edit', 'commit', 'change', ...wrappers].join('|') + ')\\(', 'g');
    for (const call of text.matchAll(calls))
      for (const m of firstArgument(text, call.index + call[0].length).matchAll(strings))
        found.set(tidy(m[2]!), file);
    for (const m of text.matchAll(/\blabel:\s*(['"`])([A-Z](?:(?!\1).)*)\1/g)) found.set(tidy(m[2]!), file);
  }
  return found;
}
/** Without the name of the item in it. */
const tidy = (name: string) =>
  name
    .replace(/\$\{[^}]*\}/g, '…')
    .replace(/[\s“”…]+$/, '')
    .trim();
/** Labels of choices, a key and a message, not of edits. */
const choices = [
  'Current show',
  'No show',
  'Older show',
  'Unknown',
  'My effects',
  'This show',
  'ArrowRight',
  'Another effect has that name',
];

it('has a decision about AI for everything a person can edit', () => {
  const found = editNames();
  const missing = [...found].filter(([name]) => !Object.hasOwn(edits, name) && !choices.includes(name));
  expect(
    missing,
    'Add each edit to aiCoverage.ts, with the actions AI uses or why it stays with a person',
  ).toEqual([]);
  // The search still finds them, so an empty result cannot pass.
  expect(found.size).toBeGreaterThan(70);
  expect(
    Object.keys(edits).filter((name) => !found.has(name)),
    'No longer in Studio',
  ).toEqual([]);
});

type Any = any;
function inner(s: Any): Any {
  const { typeName, innerType, schema } = s._def;
  if (['ZodOptional', 'ZodNullable', 'ZodDefault'].includes(typeName)) return inner(innerType);
  return typeName === 'ZodEffects' ? inner(schema) : s;
}
function paths(s: Any, at: string[], depth: number, out: Set<string>) {
  const { typeName, type, options } = inner(s)._def;
  if (typeName === 'ZodArray') paths(type, at, depth, out);
  else if (typeName === 'ZodObject' && at.length < depth)
    for (const [k, v] of Object.entries(inner(s).shape)) paths(v, [...at, k], depth, out);
  else if (/Union/.test(typeName) && at.length < depth)
    for (const o of [...options.values()]) paths(o, at, depth, out);
  else out.add(at.join('.'));
  return out;
}

it('has a decision about AI for every field a project saves', () => {
  expect([...paths(showSchema, [], 2, new Set())].sort()).toEqual(Object.keys(fields).sort());
});

it('explains every control of a custom effect, a layer and a keyframe', () => {
  const clips = [...paths(showSchema, [], 9, new Set())].filter((p) =>
    /^clips\.(custom|layers|keys|blend)\./.test(p),
  );
  const all = clips.filter((p) => !/layers\.(custom|saved)|\.id$/.test(p));
  expect(all.length).toBeGreaterThan(40);
  // Layers say start and length, like everything else on the timeline.
  const words: Record<string, string> = { for: 'length', params: 'color' };
  for (const path of all) {
    const name = path.split('.').at(-1)!;
    const told = [name, words[name] ?? name].some((w) => new RegExp('\\b' + w + '\\b').test(studioInstructions));
    expect(told, path + ' is not explained to AI').toBe(true);
  }
});

it('only names actions that exist, and gives a reason for each one', () => {
  const decided = [...Object.values(edits), ...Object.values(fields)];
  const used = new Set(decided.flatMap((d) => ('person' in d ? [] : [...d])));
  expect([...used].filter((op) => !allOps.includes(op))).toEqual([]);
  expect(allOps.filter((op) => !used.has(op))).toEqual([]);
});
