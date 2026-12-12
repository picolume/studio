import type { Beat, DrillSet, FieldPoint, Id, Performer, Show } from './model';
import { FIELD } from './model';

/**
 * Imports drill from coordinate sheets.
 *
 * Every drill program (Pyware, EnVision, Ultimate Drill Book…) prints
 * coordinates in the same notation:
 *   Set  Counts  Side 1-Side 2                        Front-Back
 *   3    16      Side 1: 2.0 steps inside 45 yd ln     8.0 steps behind Front side line
 * Two inputs are accepted:
 *   - Text: coordinate sheets copied from a PDF or printout. Several
 *     performers can be in one paste; each starts with a header line such
 *     as "Label: B3" or "Performer: B3" (or "Symbol: B  Label: 3").
 *   - CSV/TSV with a header row: performer, set, counts, and either the two
 *     notation columns (side, front-back) or numeric x / y in yards.
 *
 * Field coordinates: x is yards from the Side 1 goal line (50 = midfield),
 * y is yards from the front sideline. Side 1 is the audience's left.
 * Steps are 8-to-5: 8 steps per 5 yards.
 */

export const YARDS_PER_STEP = 5 / 8;

export type HashStyle = 'HS' | 'NCAA' | 'Pro';
/** Distance of the front hash from the front sideline, in yards. */
export const HASH_YARDS: Record<HashStyle, number> = {
  HS: 160 / 9 /* 53 ft 4 in */,
  NCAA: 20,
  Pro: 23 + 7 / 12 /* 70 ft 9 in */,
};

export interface ParseOptions {
  /** Hash spacing when a coordinate doesn't say; coordinates that say "(HS)" etc. win. */
  hash: HashStyle;
  /** Performer label for rows that appear before any performer header. */
  defaultPerformer?: string;
}

export interface DrillRow {
  performer: string;
  set: string;
  counts: number;
  point: FieldPoint;
  line: number;
}

export interface DrillParseIssue {
  line: number;
  text: string;
  message: string;
}

export interface DrillParse {
  rows: DrillRow[];
  issues: DrillParseIssue[];
  format: 'text' | 'csv';
}

const num = (s: string) => Number(s.replace(',', '.'));

/** "Side 1: 4.0 steps inside 35 yd ln", "On 50 yd ln", "Side 2: 2 steps outside G ln" → x in yards. */
export function parseSideToSide(text: string): number | null {
  const t = text.trim().replace(/\s+/g, ' ');
  const m =
    /^(?:S(?:ide)?\s*([12])\s*:?\s*)?(?:on\s+)?(?:(\d+(?:[.,]\d+)?)\s*(?:steps?|stps?)\s+(inside|outside|in|out)\s+)?(\d{1,2}|g(?:oal)?)\s*(?:yd|yard)?s?\s*(?:ln|line)?\.?$/i.exec(
      t,
    );
  if (!m) return null;
  const side = m[1] === '2' ? 2 : 1;
  const yardLine = /^g/i.test(m[4]!) ? 0 : Number(m[4]);
  if (!(yardLine >= 0 && yardLine <= 50) || yardLine % 5 !== 0) return null;
  const steps = m[2] ? num(m[2]) : 0;
  const dir = m[3] ? (/^in/i.test(m[3]) ? 1 : -1) : 0; // +1 toward the 50
  if (yardLine === 50) {
    if (!steps) return 50;
    if (!m[1]) return null; // "2 steps inside 50" is ambiguous without a side
    // Off the 50 a coordinate says "outside" toward the named side.
    return 50 + (side === 1 ? -1 : 1) * steps * YARDS_PER_STEP * (dir < 0 ? 1 : -1);
  }
  const base = side === 1 ? yardLine : 100 - yardLine;
  const toward50 = side === 1 ? 1 : -1;
  return base + toward50 * dir * steps * YARDS_PER_STEP;
}

/** "4.0 steps in front of Front Hash (HS)", "On Back side line", "8 steps behind FSL" → y in yards. */
export function parseFrontToBack(text: string, defaultHash: HashStyle): number | null {
  const t = text.trim().replace(/\s+/g, ' ');
  const m =
    /^(?:on\s+|(\d+(?:[.,]\d+)?)\s*(?:steps?|stps?)\s+(in\s*front\s*of|in\s*front|behind|ahead\s*of|back\s*of)\s+)?(front|back|f|b)\s*\.?\s*(hash(?:\s*marks?)?|h|side\s*-?\s*line|sideline|sl)\s*(?:\(\s*(hs|high\s*school|ncaa|college|ch|pro|nfl)\s*\))?\.?$/i.exec(
      t,
    );
  if (!m) return null;
  const front = /^f/i.test(m[3]!);
  const isHash = /^h/i.test(m[4]!);
  const style: HashStyle = !m[5]
    ? defaultHash
    : /^(hs|high)/i.test(m[5])
      ? 'HS'
      : /^(pro|nfl)/i.test(m[5])
        ? 'Pro'
        : 'NCAA';
  const ref = isHash ? (front ? HASH_YARDS[style] : FIELD.width - HASH_YARDS[style]) : front ? 0 : FIELD.width;
  const steps = m[1] ? num(m[1]) : 0;
  const dir = m[2] ? (/front|ahead/i.test(m[2]) ? -1 : 1) : 0; // +1 toward the back sideline
  return ref + dir * steps * YARDS_PER_STEP;
}

// ------------------------------------------------------------------ text

const SIDE_START =
  /(?:\bS(?:ide)?\s*[12]\s*:|\bOn\s+(?:\d{1,2}|g(?:oal)?)\s*(?:yd|yard)|\b\d+(?:[.,]\d+)?\s*(?:steps?|stps?)\s+(?:inside|outside|in|out)\s+(?:\d{1,2}|g))/i;
const FB_START =
  /(?:\bOn\s+(?:front|back|f|b)\b|\b\d+(?:[.,]\d+)?\s*(?:steps?|stps?)\s+(?:in\s*front|behind|ahead|back\s+of))/i;

function performerFromHeader(line: string): string | null {
  const symbol = /\bSymbol\s*[:#]\s*([A-Za-z]{1,4})\b/i.exec(line)?.[1];
  const label = /\bLabel\s*[:#]\s*([A-Za-z]*\d+[A-Za-z]?|[A-Za-z][\w-]{0,7})\b/i.exec(line)?.[1];
  if (label) return symbol && /^\d/.test(label) ? `${symbol}${label}` : label;
  const performer = /\b(?:Performer|Player|Name|Dot)\s*[:#]\s*([^\s,;]+)/i.exec(line)?.[1];
  return performer ?? null;
}

function parseText(text: string, opts: ParseOptions): DrillParse {
  const rows: DrillRow[] = [];
  const issues: DrillParseIssue[] = [];
  let performer = opts.defaultPerformer?.trim() || '';
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    const n = i + 1;
    if (!line) return;
    const header = performerFromHeader(line);
    if (header && !SIDE_START.test(line)) {
      performer = header;
      return;
    }
    const m = /^([A-Za-z]?\d+[A-Za-z]?)\s+(\d+(?:[.,]\d+)?)\s+(.*)$/.exec(line);
    if (!m) {
      if (/side|front|steps|yd ln/i.test(line) && !/^set\b/i.test(line))
        issues.push({
          line: n,
          text: line,
          message: 'Not a coordinate row (expected set, counts, side-to-side, front-to-back).',
        });
      return;
    }
    const rest = m[3]!;
    const fbAt = rest.search(FB_START);
    if (fbAt <= 0) {
      issues.push({ line: n, text: line, message: 'Could not find the front-to-back part.' });
      return;
    }
    const x = parseSideToSide(rest.slice(0, fbAt));
    const y = parseFrontToBack(rest.slice(fbAt), opts.hash);
    if (x == null || y == null) {
      issues.push({
        line: n,
        text: line,
        message:
          x == null
            ? `Could not read "${rest.slice(0, fbAt).trim()}".`
            : `Could not read "${rest.slice(fbAt).trim()}".`,
      });
      return;
    }
    if (!performer) {
      issues.push({
        line: n,
        text: line,
        message: 'No performer yet. Add a "Label: B3" line above, or name the performer for this sheet.',
      });
      return;
    }
    rows.push({ performer, set: m[1]!.toUpperCase(), counts: num(m[2]!), point: { x, y }, line: n });
  });
  return { rows, issues, format: 'text' };
}

// ------------------------------------------------------------------ csv

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

type Col = 'performer' | 'set' | 'counts' | 'side' | 'fb' | 'x' | 'y';
function columnOf(header: string): Col | null {
  const h = header.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (/^(performer|label|name|player|dot|id|performerlabel)$/.test(h)) return 'performer';
  if (/^(set|setnumber|page)$/.test(h)) return 'set';
  if (/^(counts?|cts|ct)$/.test(h)) return 'counts';
  if (/^(side|sidetoside|side1side2|lr|lefttoright|leftright|horizontal)$/.test(h)) return 'side';
  if (/^(frontback|fronttoback|fb|vertical|depth)$/.test(h)) return 'fb';
  if (/^(x|xyards|xyd)$/.test(h)) return 'x';
  if (/^(y|yyards|yyd)$/.test(h)) return 'y';
  return null;
}

function detectCsv(text: string): { delim: string; cols: Map<Col, number>; headerLine: number } | null {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    for (const delim of ['\t', ',', ';']) {
      if (!lines[i]!.includes(delim)) continue;
      const cols = new Map<Col, number>();
      splitCsvLine(lines[i]!, delim).forEach((h, idx) => {
        const c = columnOf(h);
        if (c && !cols.has(c)) cols.set(c, idx);
      });
      const hasCoords = (cols.has('side') && cols.has('fb')) || (cols.has('x') && cols.has('y'));
      if (cols.has('set') && hasCoords) return { delim, cols, headerLine: i };
    }
  }
  return null;
}

function parseCsv(text: string, opts: ParseOptions, csv: NonNullable<ReturnType<typeof detectCsv>>): DrillParse {
  const rows: DrillRow[] = [];
  const issues: DrillParseIssue[] = [];
  const get = (cells: string[], c: Col) => (csv.cols.has(c) ? (cells[csv.cols.get(c)!] ?? '') : '');
  text.split(/\r?\n/).forEach((raw, i) => {
    if (i <= csv.headerLine || !raw.trim()) return;
    const n = i + 1;
    const cells = splitCsvLine(raw, csv.delim);
    const performer = get(cells, 'performer') || opts.defaultPerformer?.trim() || '';
    const set = get(cells, 'set').toUpperCase();
    const counts = csv.cols.has('counts') ? num(get(cells, 'counts') || '0') : 0;
    let x: number | null;
    let y: number | null;
    if (csv.cols.has('x') && csv.cols.has('y')) {
      x = num(get(cells, 'x'));
      y = num(get(cells, 'y'));
      if (!Number.isFinite(x)) x = null;
      if (!Number.isFinite(y)) y = null;
    } else {
      x = parseSideToSide(get(cells, 'side'));
      y = parseFrontToBack(get(cells, 'fb'), opts.hash);
    }
    if (!set) return issues.push({ line: n, text: raw.trim(), message: 'Missing set.' }) && undefined;
    if (!performer) return issues.push({ line: n, text: raw.trim(), message: 'Missing performer.' }) && undefined;
    if (!Number.isFinite(counts) || counts < 0)
      return issues.push({ line: n, text: raw.trim(), message: 'Counts must be a number.' }) && undefined;
    if (x == null || y == null)
      return issues.push({ line: n, text: raw.trim(), message: 'Could not read the coordinates.' }) && undefined;
    rows.push({ performer, set, counts, point: { x, y }, line: n });
  });
  return { rows, issues, format: 'csv' };
}

/** Parses pasted or loaded drill text, detecting CSV/TSV or coordinate-sheet text. */
export function parseDrill(text: string, opts: ParseOptions): DrillParse {
  const csv = detectCsv(text);
  return csv ? parseCsv(text, opts, csv) : parseText(text, opts);
}

// ------------------------------------------------------------------ building sets

export interface BuiltDrill {
  /** Sets in order, positions keyed by drill label. */
  sets: { label: string; beat: Beat; moveCounts: number; positions: Record<string, FieldPoint> }[];
  performers: string[];
  warnings: string[];
}

/** Natural order for set labels: 1, 2, 2A, 3, 10. */
function compareSet(a: string, b: string): number {
  const pa = /^([A-Z]?)(\d+)([A-Z]?)$/.exec(a);
  const pb = /^([A-Z]?)(\d+)([A-Z]?)$/.exec(b);
  if (!pa || !pb) return a.localeCompare(b);
  return Number(pa[2]) - Number(pb[2]) || pa[1]!.localeCompare(pb[1]!) || pa[3]!.localeCompare(pb[3]!);
}

/**
 * Turns rows into drill sets. Set 1's counts are ignored; each later set
 * arrives `counts` beats after the previous one, moving the whole time
 * (a hold is two sets with the same spot).
 */
export function buildDrill(parse: DrillParse, startBeat: Beat): BuiltDrill {
  const warnings: string[] = [];
  const bySet = new Map<string, DrillRow[]>();
  for (const r of parse.rows) bySet.set(r.set, [...(bySet.get(r.set) ?? []), r]);
  const labels = [...bySet.keys()].sort(compareSet);
  const performers = [...new Set(parse.rows.map((r) => r.performer))];

  let beat = startBeat;
  const sets: BuiltDrill['sets'] = [];
  labels.forEach((label, i) => {
    const rows = bySet.get(label)!;
    const counts = rows.map((r) => r.counts);
    const mostCommon =
      [...counts].sort((a, b) => counts.filter((c) => c === b).length - counts.filter((c) => c === a).length)[0] ??
      0;
    if (new Set(counts).size > 1)
      warnings.push(
        `Set ${label}: performers disagree on counts (${[...new Set(counts)].join(', ')}). Using ${mostCommon}.`,
      );
    if (i > 0) {
      if (mostCommon <= 0)
        warnings.push(`Set ${label} has 0 counts, so it arrives at the same moment as the set before it.`);
      beat += mostCommon;
    }
    const positions: Record<string, FieldPoint> = {};
    for (const r of rows) {
      if (positions[r.performer])
        warnings.push(`Set ${label}: ${r.performer} appears twice; using line ${r.line}.`);
      positions[r.performer] = r.point;
    }
    const missing = performers.filter((p) => !positions[p]);
    if (missing.length)
      warnings.push(
        `Set ${label}: no spot for ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ` and ${missing.length - 6} more` : ''}. They hold their previous spot.`,
      );
    sets.push({ label, beat, moveCounts: i === 0 ? 0 : mostCommon, positions });
  });
  // Fill gaps so performers hold their previous spot.
  for (let i = 1; i < sets.length; i++) {
    for (const p of performers)
      if (!sets[i]!.positions[p] && sets[i - 1]!.positions[p]) sets[i]!.positions[p] = sets[i - 1]!.positions[p]!;
  }
  const off = parse.rows.filter(
    (r) => r.point.x < -10 || r.point.x > 110 || r.point.y < -10 || r.point.y > FIELD.width + 10,
  );
  if (off.length)
    warnings.push(
      `${off.length} spot${off.length > 1 ? 's are' : ' is'} far off the field (first on line ${off[0]!.line}). Check the hash setting and the coordinates.`,
    );
  return { sets, performers, warnings };
}

// ------------------------------------------------------------------ applying

/** Drill label → existing performer id, or null to add a new performer. */
export type PerformerMatch = Record<string, Id | null>;

/** Matches drill labels to performers by label, ignoring case, spaces and leading zeros. */
export function autoMatch(drillLabels: readonly string[], performers: readonly Performer[]): PerformerMatch {
  const norm = (s: string) =>
    s
      .toUpperCase()
      .replace(/\s+/g, '')
      .replace(/^([A-Z]*)0+(\d)/, '$1$2');
  const byLabel = new Map(performers.map((p) => [norm(p.label), p.id]));
  return Object.fromEntries(drillLabels.map((l) => [l, byLabel.get(norm(l)) ?? null]));
}

/**
 * Replaces the show's drill with the imported sets and adds performers for
 * unmatched labels. Mutates `show` (use inside an Immer recipe).
 */
export function applyDrill(
  show: Show,
  built: BuiltDrill,
  match: PerformerMatch,
  newId: (prefix: string) => string,
): { added: number } {
  const idFor: Record<string, Id> = {};
  let added = 0;
  for (const label of built.performers) {
    const existing = match[label];
    if (existing && show.performers.some((p) => p.id === existing)) {
      idFor[label] = existing;
    } else {
      const id = newId('perf');
      show.performers.push({ id, label, sectionId: null, propId: null, profileId: null });
      idFor[label] = id;
      added++;
    }
  }
  show.drill = built.sets.map((s, i) => ({
    id: newId('set'),
    label: `Set ${s.label}`,
    beat: s.beat,
    moveCounts: i === 0 ? 0 : s.moveCounts,
    positions: Object.fromEntries(
      Object.entries(s.positions).map(([label, pt]) => [
        idFor[label]!,
        { x: Math.round(pt.x * 1000) / 1000, y: Math.round(pt.y * 1000) / 1000 },
      ]),
    ),
  })) satisfies DrillSet[];
  // Extend the show if the drill runs past the end.
  const last = built.sets[built.sets.length - 1];
  if (last && last.beat > show.lengthBeats) show.lengthBeats = Math.ceil(last.beat);
  return { added };
}
