import type { Show, DrillSet, Observation } from './model';
import { CUE_SLOTS } from './model';
import { tempoMapOf, formatPosition } from './tempo';
import { sortedSets, defaultPosition, moveDuration } from './drill';
import { COLOR_ORDERS, LED_TYPES } from './roster';
import type { CompileResult } from './compile';
import { exactTime, offsetOf } from './music';
import { observationResults, seenWith } from './handoff';
import { remoteRules, remoteSeconds } from './remote';
import { clipLooks, reviewShow, type PassageReview } from './review';

// All user content is emitted only as text, never as markup, styles or URLs.
const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const two = (n: number) => String(n).padStart(2, '0');
export function clockTime(ms: number) {
  const cs = Math.round(ms / 10);
  return two(Math.floor(cs / 6000)) + ':' + two(Math.floor(cs / 100) % 60) + '.' + two(cs % 100);
}

function field(show: Show, set: DrillSet) {
  const grid = Array.from({ length: 19 }, (_, i) => {
    const x = 50 * (i + 1),
      label = 5 * Math.min(i + 1, 19 - i);
    return `<path d="M${x} 0V533" stroke="${i === 9 ? '#61738f' : '#c4d0de'}"/>${label % 10 ? '' : `<text x="${x}" y="517" fill="#62738e">${label}</text>`}`;
  }).join('');
  const small = show.performers.length > 42;
  const dots = show.performers
    .map((p, i) => {
      const pos = set.positions[p.id] ?? defaultPosition(i, show.performers.length);
      const x = Math.min(1000, Math.max(0, Math.round(pos.x * 10)));
      const y = Math.min(533, Math.max(0, 533 - Math.round(pos.y * 10)));
      const id = p.propId ?? '–';
      return `<g transform="translate(${x} ${y})"><title>${esc(p.label)} · ${id}</title><circle r="${small ? 6 : 12}" fill="${p.propId === null ? '#717b87' : '#4e3ab0'}" stroke="white"/>${small ? '' : `<text fill="white" font-size="${Number(id) > 99 ? 11 : 15}" y="5">${id}</text>`}</g>`;
    })
    .join('');
  return `<svg role="img" aria-label="Formation from the front sideline" viewBox="-15 -15 1030 587" xmlns="http://www.w3.org/2000/svg" text-anchor="middle" font-size="17" font-weight="bold"><rect width="1000" height="533" fill="#f1f5fa" stroke="#7586a3"/>${grid}<path d="M0 178H1000 M0 355H1000" stroke="#acbacb" stroke-dasharray="4 6"/>${dots}<text x="500" y="560" letter-spacing="3" fill="#61738f">FRONT SIDELINE</text></svg>`;
}

const style = `
*{box-sizing:border-box}
body{margin:auto;max-width:900px;font:15px/1.45 "Segoe UI",system-ui,sans-serif;color:#19223b;background:#eef1f6;overflow-wrap:anywhere}
section{padding:clamp(18px,4vw,40px);background:white;margin:0 0 14px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:2px solid #5841ba;padding-bottom:12px}
header b,h3,th{font-weight:700;font-size:.77em;text-transform:uppercase;letter-spacing:.1em;color:#5640ac}
code,time{font: .94em Consolas,monospace;white-space:nowrap}
h1,h2{line-height:1.15;letter-spacing:-.035em;margin:20px 0 10px}
h1{font-size:2.45em}h2{font-size:1.6em}
p{margin:6px 0 14px;color:#535f78}
h3{margin:24px 0 7px}
.cues{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
article{border:1px solid #c9c4e2;border-top:4px solid #6650c2;border-radius:6px;padding:11px}
article strong{display:block;font-size:1.4em;color:#483591}article time{display:block;margin:2px 0 6px}
table{width:100%;border-collapse:collapse;text-align:left;font-size:.94em}
td,th{padding:7px 6px;border-bottom:1px solid #dce1ea}
th{background:#f2f0fa}th:first-child{white-space:nowrap}tr,article,figure{break-inside:avoid}
aside{margin:18px 0;padding:10px 14px;border-left:3px solid #b9731c;background:#fff8ea}
figure{margin:20px 0 0}figcaption{border-bottom:1px solid #cdd3e0;padding-bottom:6px}
svg{width:100%;display:block}
@media(max-width:600px){body{font-size:13px}.cues{grid-template-columns:1fr 1fr}td,th{padding:6px 3px}section{overflow-x:auto}}
@page{margin:14mm}
@media print{body{font-size:10pt;background:white;print-color-adjust:exact}section{margin:0;padding:0}section+section{break-before:page}svg{max-height:90mm}td,th{padding:4pt}header{break-after:avoid}h2,h3{break-after:avoid}}
`;

// Standalone, printable HTML. No network access, scripts or external assets.
export function runSheet(show: Show, compiled: CompileResult, hash: string) {
  const tm = tempoMapOf(show.tempo);
  const at = (beat: number) => clockTime(tm.beatToMs(beat));
  const position = (beat: number) => formatPosition(tm.position(beat));
  const marks = [...show.marks].sort((a, b) => a.beat - b.beat);
  const sets = sortedSets(show.drill);
  const people = [...show.performers].sort((a, b) => (a.propId ?? Infinity) - (b.propId ?? Infinity));
  const active = new Set(compiled.wire.events.flatMap((e) => e.props));
  const title = esc(show.name || 'Untitled show');
  const header = `<header><b>PicoLume Studio &nbsp; / &nbsp; Rehearsal</b><code>${esc(hash)}</code></header>`;
  const warnings = compiled.diagnostics.filter((d) => d.severity === 'warning');
  const cues = CUE_SLOTS.map((slot, i) => {
    const mark = marks.find((m) => m.id === show.cues[slot]);
    const ms = compiled.wire.cues[i];
    return `<article><strong>${slot}</strong><time>${ms == null ? '—' : clockTime(ms)}</time>${mark ? esc(mark.label) : 'Unassigned'}</article>`;
  }).join('');
  const timing = marks
    .map(
      (m) =>
        `<tr><td><time>${at(m.beat)}</time></td><td>${position(m.beat)}</td><td>${esc(m.label)}</td><td>${CUE_SLOTS.filter((c) => show.cues[c] === m.id).join(', ') || '—'}</td></tr>`,
    )
    .join('');
  const roster = people
    .map((p) => {
      const profile = show.profiles.find((h) => h.id === p.profileId);
      const id = p.propId;
      const strip = profile
        ? `${profile.ledCount} × ${LED_TYPES.find((l) => l.value === profile.ledType)?.label ?? 'Unknown'} · ${COLOR_ORDERS[profile.colorOrder] ?? '?'}`
        : '—';
      return `<tr><td>☐</td><td><b>${id ?? '—'}</b></td><td>${esc(p.label)}</td><td>${strip}</td><td>${profile ? Math.round((100 * profile.brightnessCap) / 255) + '%' : '—'}</td><td>${id == null ? 'Unpatched' : active.has(id) ? 'Yes' : 'No events'}</td></tr>`;
    })
    .join('');
  const music = show.audio
    ? esc(show.audio.name) +
      (show.audio.offsetMs > 0
        ? ' · Start audio at ' + clockTime(show.audio.offsetMs)
        : show.audio.offsetMs < 0
          ? ' · Music enters at ' + clockTime(-show.audio.offsetMs)
          : ' · Starts with the show')
    : 'No soundtrack';
  const review = reviewShow(show, compiled);
  const { musicMs, lightsMs } = review.ending;
  const after = musicMs === null ? 0 : lightsMs - musicMs;
  const ending =
    `Lights stop at ${exactTime(lightsMs)}` +
    (musicMs === null
      ? '. Studio does not know when the music ends.'
      : ` and the music ends at ${exactTime(musicMs)}. ` +
        (after > 0.5
          ? `The lights carry on for ${exactTime(after)} after the music.`
          : after < -0.5
            ? `The last ${exactTime(-after)} of music is dark.`
            : 'They end together.'));
  const listed = review.passages.filter((p) => review.counted && p.endMs - p.startMs > 0.5);
  const differing = listed.filter((p) => p.passage.differs);
  const offset = offsetOf(show);
  const lights = ({ shows }: PassageReview) =>
    shows
      .map(({ seat, stretches }) => {
        const looks = [...new Set(stretches.map((s) => (s.clip ? clipLooks(s.clip) : 'Nothing')))].join(', then ');
        return shows.length > 1 ? `<b>${esc(seat.name)}</b> ${esc(looks)}` : esc(looks);
      })
      .join('<br>');
  const passages = listed
    .map((p) => {
      const { label, role, brief, differs, agreed } = p.passage;
      return `<tr><td>☐</td><td><time>${exactTime(p.startMs)}</time>${offset ? `<br><small>Music ${exactTime(p.startMs + offset)}</small>` : ''}</td><td><b>${esc(label)}</b>${role ? '<br>' + esc(role) : ''}${p.cues.map((c) => `<br>Remote ${c.slot} at ${exactTime(c.ms)}`).join('')}</td><td>${brief ? esc(brief) : ''}${differs ? `<br><b>${agreed ? 'Agreed difference' : 'Difference to agree'}</b> ${esc(differs)}` : ''}</td><td>${lights(p)}</td></tr>`;
    })
    .join('');
  const pages: string[] = [];
  if (passages)
    pages.push(
      `<section>${header}<h2>${title} · Passages</h2><p>Watch each passage once and check it off. Write down the time of anything that looks wrong.</p><table><thead><tr><th>OK</th><th>Starts</th><th>Passage</th><th>What to look for</th><th>Lights</th></tr></thead><tbody>${passages}</tbody></table></section>`,
    );
  const seen = seenWith(show, hash);
  const note = (o: Observation) =>
    `<tr><td>${o.on}</td><td><b>${o.solved ? 'Solved problem' : observationResults[o.result]}</b>${o.where ? '<br>' + esc(o.where) : ''}</td><td>${esc(o.note)}${o.next ? '<br><b>Next</b> ' + esc(o.next) : ''}</td><td>${o.lighting === hash ? 'This lighting' : `Other lighting<br><code>${o.lighting}</code>`}${o.setup ? '<br>' + esc(o.setup) : ''}${o.by ? '<br>' + esc(o.by) : ''}</td></tr>`;
  const buttons = CUE_SLOTS.map((slot, i) => {
    const ms = compiled.wire.cues[i];
    const mark = marks.find((m) => m.id === show.cues[slot]);
    if (ms == null) return `<tr><td><b>${slot}</b></td><td colspan="3">Does nothing in this show.</td></tr>`;
    const landing = review.passages.filter((p) => p.startMs <= ms + 1 && ms + 1 < p.endMs).at(-1);
    return `<tr><td><b>${slot}</b></td><td>${esc(mark?.label ?? '')}</td><td><time>${exactTime(ms)}</time><br>Remote shows ${remoteSeconds(ms).replace(' ', '&nbsp;')}</td><td>${landing?.passage.phrase ? `<b>${esc(landing.passage.label)}</b>${landing.passage.brief ? '<br>' + esc(landing.passage.brief) : ''}` : landing ? lights(landing) : ''}</td></tr>`;
  }).join('');
  pages.unshift(
    `<section>${header}<h2>${title} · Operator</h2><table><thead><tr><th>Button</th><th>Press it on</th><th>Lights jump to</th><th>You should see</th></tr></thead><tbody>${buttons}</tbody></table><h3>Using the remote</h3><ul>${remoteRules.map((r) => '<li>' + esc(r) + '</li>').join('')}</ul><p>The remote needs this show.bin too. At power-on it says how many cues it found. This show has ${compiled.wire.cues.filter((c) => c != null).length}.</p></section>`,
    `<section>${header}<h2>${title} · What is known</h2><h3>Programmed</h3><p>The cue times, the ending and the lights in each passage. They come from the project. A prop has them only once this show.bin is loaded onto it.</p><h3>Simulated</h3><p>The field preview and what each remote button does. They follow the receiver and remote programs. Radio range, batteries, brightness outdoors and reaction time are not simulated.</p><h3>Observed</h3><p>${
      seen.here.length
        ? `${plural(seen.here.length, 'note')} written with this lighting loaded.`
        : 'Nobody has written down seeing this lighting on a prop.'
    }${seen.other.length ? ` ${seen.other.length} ${seen.other.length === 1 ? 'comes' : 'come'} from other lighting and may no longer hold.` : ''}</p><table><thead><tr><th>Date</th><th>Result</th><th>What somebody saw</th><th>Seen with</th></tr></thead><tbody>${[...seen.here, ...seen.other].map(note).join('')}${'<tr><td>&nbsp;<br>&nbsp;</td><td></td><td></td><td></td></tr>'.repeat(4)}</tbody></table></section>`,
  );
  for (let i = 0; i < sets.length; i += 2) {
    const figures = sets
      .slice(i, i + 2)
      .map((set, j) => {
        const prev = sets[i + j - 1];
        const counts = prev ? moveDuration(prev, set) : 0;
        return `<figure><figcaption><b>${two(i + j + 1)} &nbsp; ${esc(set.label)}</b> · ${position(set.beat)} · ${counts > 0 ? +counts.toFixed(3) + ' counts from ' + at(set.beat - counts) + ' to ' : ''}<time>${at(set.beat)}</time></figcaption>${field(show, set)}</figure>`;
      })
      .join('');
    pages.push(`<section>${header}<h2>${title} · Formations</h2>${figures}</section>`);
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Run sheet</title><style>${style}</style></head>
<body><section>${header}<h1>${title}</h1>${show.subtitle ? '<p>' + esc(show.subtitle) + '</p>' : ''}
<b>${at(show.lengthBeats)} &nbsp; · &nbsp; ${active.size} props targeted &nbsp; · &nbsp; ${compiled.eventCount} events</b>
<p>${music}</p><h3>Remote cues</h3><div class="cues">${cues}</div>
${timing ? `<h3>Rehearsal marks</h3><table><thead><tr><th>Time</th><th>Measure · count</th><th>Mark</th><th>Remote</th></tr></thead><tbody>${timing}</tbody></table>` : ''}
<h3>Ending</h3><p>${ending}</p>
<h3>Tempo</h3><p>${[...show.tempo]
    .sort((a, b) => a.startBeat - b.startBeat)
    .map((s) => at(s.startBeat) + ' · ' + s.bpm + ' BPM · ' + s.beatsPerMeasure + ' counts per measure')
    .join(' &nbsp; / &nbsp; ')}</p>
${differing.length ? `<aside><b>${differing.length} of ${show.music!.phrases.length} phrases differ from the design</b><p>Each one is marked on the Passages page.${differing.some((p) => !p.passage.agreed) ? ' ' + differing.filter((p) => !p.passage.agreed).length + ' still need somebody to agree to them.' : ''}</p></aside>` : ''}
${seen.open.length ? `<aside><b>${plural(seen.open.length, 'problem')} still open</b><p>See the page What is known.</p></aside>` : ''}
${warnings.length ? '<aside><b>Check before rehearsal</b><ul>' + warnings.map((w) => '<li>' + esc(w.message) + '</li>').join('') + '</ul></aside>' : ''}
<h3>Files</h3><p>Open <b>Project.lum</b> in Studio for edits and music. Load <b>show.bin</b> onto each receiver and the remote. The code at the top identifies this lighting file.</p></section>
<section>${header}<h2>${title} · Prop check</h2><p>Confirm each hardware ID and check off the prop after playback. The cap is the configured maximum brightness.</p>
<table><thead><tr><th>OK</th><th>ID</th><th>Performer</th><th>Strip · order</th><th>Cap</th><th>Targeted</th></tr></thead><tbody>${roster}</tbody></table></section>
${pages.join('')}</body></html>`;
}
