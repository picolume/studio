import { describe, expect, it } from 'vitest';
import {
  applyDrill,
  autoMatch,
  buildDrill,
  HASH_YARDS,
  parseDrill,
  parseFrontToBack,
  parseSideToSide,
  YARDS_PER_STEP,
} from './drillImport';
import { sampleShow } from './sample';
import { positionAt } from './drill';

const S = YARDS_PER_STEP;

describe('parseSideToSide', () => {
  it.each([
    ['On 50 yd ln', 50],
    ['Side 1: On 45 yd ln', 45],
    ['Side 2: On 45 yd ln', 55],
    ['Side 1: 4.0 steps inside 35 yd ln', 35 + 4 * S],
    ['Side 1: 4.0 steps outside 35 yd ln', 35 - 4 * S],
    ['Side 2: 2.5 steps inside 30 yd ln', 70 - 2.5 * S],
    ['Side 2: 3 steps outside 10 yd ln', 90 + 3 * S],
    ['S1: 2 stps in 40 yd ln', 40 + 2 * S],
    ['Side 1: 2.0 steps outside 50 yd ln', 50 - 2 * S],
    ['Side 2: 2.0 steps outside 50 yd ln', 50 + 2 * S],
    ['Side 1: On Goal ln', 0],
    ['Side 1: 4,0 steps inside 20 yd ln', 20 + 4 * S],
  ])('%s', (text, x) => {
    expect(parseSideToSide(text)).toBeCloseTo(x as number, 6);
  });

  it('rejects text it cannot read', () => {
    expect(parseSideToSide('Side 1: near the 35')).toBeNull();
    expect(parseSideToSide('Side 1: On 33 yd ln')).toBeNull();
    expect(parseSideToSide('2 steps outside 50 yd ln')).toBeNull();
  });
});

describe('parseFrontToBack', () => {
  const hs = HASH_YARDS.HS;
  it.each([
    ['On Front side line', 0],
    ['On Back side line', 53.33],
    ['On Front Hash (HS)', hs],
    ['4.0 steps in front of Front Hash (HS)', hs - 4 * S],
    ['8.0 steps behind Front side line', 8 * S],
    ['12.0 steps behind Front Hash (HS)', hs + 12 * S],
    ['2.0 steps in front of Back Hash (HS)', 53.33 - hs - 2 * S],
    ['3 steps behind FSL', 3 * S],
    ['On Front Hash (NCAA)', 20],
    ['6 steps in front of Back Hash (Pro)', 53.33 - HASH_YARDS.Pro - 6 * S],
  ])('%s', (text, y) => {
    expect(parseFrontToBack(text, 'HS')).toBeCloseTo(y as number, 6);
  });

  it('uses the default hash when the coordinate does not say', () => {
    expect(parseFrontToBack('On Front Hash', 'NCAA')).toBe(20);
    expect(parseFrontToBack('On the front hash-ish', 'HS')).toBeNull();
  });
});

// Invented sheet in the layout drill programs print (text copied from a PDF).
const SHEET = `Performer: Trumpet 3   Symbol: T   Label: 3
Set CountsSide 1-Side 2 Front-Back
1     0 Side 1: 4.0 steps inside 30 yd ln 6.0 steps in front of Front Hash (HS)
2    16 Side 1: On 35 yd ln On Front Hash (HS)
3     8 Side 1: On 35 yd ln On Front Hash (HS)
3A    8 Side 2: 2.0 steps outside 45 yd ln 4.0 steps behind Front side line

Label: B12
1     0 On 50 yd ln 2.0 steps behind Front Hash (HS)
2    16 Side 2: 4.0 steps inside 40 yd ln On Front Hash (HS)
3     8 Side 2: 4.0 steps inside 40 yd ln On Front Hash (HS)
3A    8 Side 2: On 40 yd ln near the hash
`;

describe('parseDrill (coordinate sheet text)', () => {
  const p = parseDrill(SHEET, { hash: 'HS' });

  it('reads performers from headers and every coordinate row', () => {
    expect(p.format).toBe('text');
    expect([...new Set(p.rows.map((r) => r.performer))]).toEqual(['T3', 'B12']);
    expect(p.rows).toHaveLength(7);
    expect(p.rows[3]).toMatchObject({ performer: 'T3', set: '3A', counts: 8 });
    expect(p.rows[3]!.point.x).toBeCloseTo(55 + 2 * S);
  });

  it('reports the rows it cannot read, with line numbers', () => {
    expect(p.issues).toHaveLength(1);
    expect(p.issues[0]).toMatchObject({ line: 12 });
  });

  it('needs a performer for a sheet without headers', () => {
    const rows = '1  0 On 50 yd ln On Front side line\n2  8 On 50 yd ln On Front Hash (HS)';
    expect(parseDrill(rows, { hash: 'HS' }).issues).toHaveLength(2);
    expect(parseDrill(rows, { hash: 'HS', defaultPerformer: 'G4' }).rows.map((r) => r.performer)).toEqual([
      'G4',
      'G4',
    ]);
  });
});

describe('parseDrill (CSV)', () => {
  it('reads notation columns with quotes and any column order', () => {
    const csv =
      'Label,Set,Counts,Side 1-Side 2,Front-Back\nB1,1,0,"Side 1: On 40 yd ln","On Front Hash (HS)"\nB1,2,16,"Side 1: 2.0 steps inside 40 yd ln","4.0 steps behind Front Hash (HS)"\n';
    const p = parseDrill(csv, { hash: 'HS' });
    expect(p.format).toBe('csv');
    expect(p.rows).toHaveLength(2);
    expect(p.rows[1]!.point.x).toBeCloseTo(40 + 2 * S);
  });

  it('reads numeric x/y in yards and tab-separated files', () => {
    const tsv = 'performer\tset\tcounts\tx\ty\nW1\t1\t0\t42.5\t20\nW1\t2\t8\t45\t18.75\nW1\t3\tx\t1\t1\n';
    const p = parseDrill(tsv, { hash: 'HS' });
    expect(p.rows.map((r) => r.point)).toEqual([
      { x: 42.5, y: 20 },
      { x: 45, y: 18.75 },
    ]);
    expect(p.issues).toHaveLength(1);
  });
});

describe('buildDrill and applyDrill', () => {
  const p = parseDrill(SHEET, { hash: 'HS' });
  const built = buildDrill(p, 4);

  it('orders sets naturally and places them by counts from the start beat', () => {
    expect(built.sets.map((s) => [s.label, s.beat, s.moveCounts])).toEqual([
      ['1', 4, 0],
      ['2', 20, 16],
      ['3', 28, 8],
      ['3A', 36, 8],
    ]);
  });

  it('keeps a performer in place when a set is missing for them', () => {
    expect(built.sets[3]!.positions.B12).toEqual(built.sets[2]!.positions.B12);
    expect(built.warnings.some((w) => w.includes('Set 3A') && w.includes('B12'))).toBe(true);
  });

  it('matches labels to existing performers and adds the rest', () => {
    const show = sampleShow();
    const match = autoMatch(built.performers, show.performers);
    expect(match).toEqual({ T3: null, B12: 'B12' });
    let n = 0;
    const { added } = applyDrill(show, built, match, (p) => `${p}_${++n}`);
    expect(added).toBe(1);
    expect(show.performers.at(-1)).toMatchObject({ label: 'T3', propId: null });
    expect(show.drill).toHaveLength(4);
    expect(show.drill[0]!.label).toBe('Set 1');
    const b12 = positionAt(show, 'B12', 4);
    expect(b12.x).toBe(50);
    // halfway through the 16-count move into set 2
    const mid = positionAt(show, 'B12', 12);
    expect(mid.x).toBeCloseTo((50 + (60 - 4 * S)) / 2, 3);
  });

  it('flags counts that disagree between performers', () => {
    const csv = 'performer,set,counts,x,y\nA1,1,0,10,10\nA1,2,8,12,10\nA2,1,0,20,10\nA2,2,16,22,10\n';
    expect(buildDrill(parseDrill(csv, { hash: 'HS' }), 0).warnings[0]).toMatch(/disagree/);
  });
});
