import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const page = readFileSync('public/manual.html', 'utf8');
const all = (pattern: RegExp) => [...page.matchAll(pattern)].map((m) => m[1]!);

it('has no broken links and an address for every heading', () => {
  const ids = all(/\bid="([^"]+)"/g);
  expect(new Set(ids).size).toBe(ids.length);
  expect(all(/href="#([^"]+)"/g).filter((id) => !ids.includes(id))).toEqual([]);
  expect(all(/<h3(?! id=)[^>]*>(.*?)<\/h3>/g)).toEqual([]);
});

it('uses every picture and describes each one', () => {
  expect([...new Set(all(/src="manual\/([^"]+)"/g))].sort()).toEqual(readdirSync('public/manual').sort());
  expect(all(/<img src="([^"]+)"(?! alt="[^"]{10})/g)).toEqual([]);
});
