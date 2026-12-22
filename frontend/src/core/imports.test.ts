import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Vitest tolerates an import loop that stops a browser from starting the app.
it('has no import loops in core', () => {
  const dir = __dirname;
  const graph = new Map(
    readdirSync(dir)
      .filter((f) => /\.ts$/.test(f) && !f.includes('.test.'))
      .map((f) => {
        const source = readFileSync(join(dir, f), 'utf8');
        const uses = [...source.matchAll(/(?:import|export)\s+(type\s)?[^;]*?from '\.\/(\w+)'/g)];
        return [f.slice(0, -3), uses.filter((m) => !m[1]).map((m) => m[2]!)] as const;
      }),
  );
  expect(graph.get('installation')).toContain('drawing');
  const loops = new Set<string>();
  const done = new Set<string>();
  function visit(name: string, trail: string[]) {
    const at = trail.indexOf(name);
    if (at !== -1) return void loops.add([...trail.slice(at), name].join(' > '));
    if (done.has(name)) return;
    for (const next of graph.get(name) ?? []) visit(next, [...trail, name]);
    done.add(name);
  }
  for (const name of graph.keys()) visit(name, []);
  expect([...loops]).toEqual([]);
});
