import { describe, expect, it } from 'vitest';
import { compileShow, exportReadiness } from './compile';
import { reviewShow } from './review';
import { runSheet } from './runSheet';
import { afterglow } from './studio';

describe('a full band of 120', () => {
  it('accounts for all 120 people in every passage and on the run sheet', () => {
    const show = afterglow();
    const result = compileShow(show);
    expect(show.performers).toHaveLength(120);
    for (const passage of reviewShow(show, result).passages) {
      const people = passage.shows.flatMap((s) => s.seat.performers);
      expect(people).toHaveLength(120);
      expect(new Set(people).size).toBe(120);
    }
    const sheet = runSheet(show, result, '0'.repeat(16));
    for (const { label } of show.performers) expect(sheet).toMatch(new RegExp(`>\\s*${label}\\s*<`));
  });

  it('blocks export when two people have one prop ID, and names both', () => {
    const show = afterglow();
    show.performers[119]!.propId = show.performers[0]!.propId;
    const check = exportReadiness(compileShow(show));
    expect(check.canExport).toBe(false);
    const issue = check.issues.find((d) => d.code === 'duplicate-prop')!;
    expect(issue.performerIds).toEqual([show.performers[0]!.id, show.performers[119]!.id]);
    for (const i of [0, 119]) expect(issue.message).toContain(show.performers[i]!.label);
  });
});
