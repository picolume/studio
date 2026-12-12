import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import {
  applyDrill,
  autoMatch,
  buildDrill,
  parseDrill,
  type BuiltDrill,
  type HashStyle,
  type PerformerMatch,
} from '../core/drillImport';
import { FIELD } from '../core/model';
import { newId } from '../core/ids';
import { tempoMapOf } from '../core/tempo';
import { edit, toast, useEditor } from '../state/store';
import { Icon } from './icons';

const useDialog = create<{ open: boolean }>()(() => ({ open: false }));
export const openDrillImport = () => useDialog.setState({ open: true });
const close = () => useDialog.setState({ open: false });

function Preview({ built, setIndex, match }: { built: BuiltDrill; setIndex: number; match: PerformerMatch }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const W = cv.clientWidth,
      H = cv.clientHeight,
      dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k = Math.min((W - 16) / 120, (H - 16) / FIELD.width);
    const ox = (W - 120 * k) / 2,
      oy = (H - FIELD.width * k) / 2;
    const X = (x: number) => ox + (x + 10) * k,
      Y = (y: number) => oy + (FIELD.width - y) * k;
    ctx.fillStyle = '#17361f';
    ctx.fillRect(ox, oy, 120 * k, FIELD.width * k);
    ctx.strokeStyle = 'rgba(255,255,255,.25)';
    for (let x = 0; x <= 100; x += 5) {
      ctx.beginPath();
      ctx.moveTo(X(x) + 0.5, oy);
      ctx.lineTo(X(x) + 0.5, oy + FIELD.width * k);
      ctx.stroke();
    }
    const set = built.sets[setIndex];
    if (!set) return;
    for (const [label, p] of Object.entries(set.positions)) {
      ctx.beginPath();
      ctx.arc(X(p.x), Y(p.y), Math.max(2, k * 0.55), 0, Math.PI * 2);
      ctx.fillStyle = match[label] ? '#3ecf8e' : '#f2a93b';
      ctx.fill();
    }
  }, [built, setIndex, match]);
  return (
    <canvas
      ref={ref}
      style={{ width: '100%', height: 190, display: 'block', borderRadius: 6 }}
      aria-label="Drill preview"
    />
  );
}

export function DrillImport() {
  const open = useDialog((s) => s.open);
  const show = useEditor((s) => s.show);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [hash, setHash] = useState<HashStyle>('HS');
  const [startMeasure, setStartMeasure] = useState(1);
  const [defaultPerformer, setDefaultPerformer] = useState('');
  const [setIndex, setSetIndex] = useState(0);
  const [overrides, setOverrides] = useState<PerformerMatch>({});

  const tm = tempoMapOf(show.tempo);
  const parse = useMemo(
    () => (text.trim() ? parseDrill(text, { hash, defaultPerformer }) : null),
    [text, hash, defaultPerformer],
  );
  const built = useMemo(
    () => (parse ? buildDrill(parse, tm.beatOf(Math.max(1, startMeasure))) : null),
    [parse, startMeasure, tm],
  );
  const match = useMemo<PerformerMatch>(
    () => (built ? { ...autoMatch(built.performers, show.performers), ...overrides } : {}),
    [built, show.performers, overrides],
  );

  useEffect(() => {
    setSetIndex(0);
    setOverrides({});
  }, [text]);
  if (!open) return null;

  const matched = built ? built.performers.filter((l) => match[l]).length : 0;
  const added = built ? built.performers.length - matched : 0;
  const lastBeat = built?.sets.at(-1)?.beat ?? 0;
  const claimed = new Map<string, string>();
  for (const [l, id] of Object.entries(match)) if (id) claimed.set(id, l);
  const notInDrill = show.performers.filter((p) => !claimed.has(p.id));

  const loadFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 << 20)
      return toast('That file is larger than 5 MB. Export coordinates as text or CSV.', 'error');
    setFileName(f.name);
    setText(await f.text());
  };

  const doImport = () => {
    if (!built || !built.sets.length) return;
    let result = { added: 0 };
    edit('Import drill', (d) => {
      result = applyDrill(d, built, match, newId);
    });
    toast(
      `Imported ${built.sets.length} sets for ${built.performers.length} performers${result.added ? `; added ${result.added} new performer${result.added > 1 ? 's' : ''} without props` : ''}. Ctrl+Z to undo.`,
    );
    close();
    setText('');
    setFileName(null);
  };

  return (
    <div className="overlay" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="scrim" style={{ background: 'rgba(5,8,12,.35)' }} onClick={close} />
      <aside className="drawer" role="dialog" aria-label="Import drill" style={{ width: 'min(820px, 100%)' }}>
        <div className="drawer-head">
          <div>
            <h2>Import drill</h2>
            <p>Coordinate sheets from Pyware, EnVision, Ultimate Drill Book or any program that prints them</p>
          </div>
          <button className="x" aria-label="Close" autoFocus onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="drawer-body">
          <div className="note-box" style={{ marginBottom: 12 }}>
            Paste coordinate sheets copied from the PDF, or open a <b>.txt</b> or <b>.csv</b> file. Each
            performer's sheet should start with its header line (for example{' '}
            <span className="mono">Label: B3</span>). CSV files need columns for performer, set, counts, and either
            the two coordinate columns or x / y in yards.
          </div>
          <div className="dev-tools">
            <label className="sm-btn" style={{ cursor: 'pointer' }}>
              Open file…
              <input
                type="file"
                accept=".txt,.csv,.tsv,text/plain,text/csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  void loadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {fileName && (
              <span className="mono" style={{ fontSize: 12, color: 'var(--fg-2)' }}>
                {fileName}
              </span>
            )}
            <span style={{ flex: 1 }} />
            <span className="lbl">Hashes</span>
            <div className="seg" role="radiogroup" aria-label="Hash spacing">
              {(['HS', 'NCAA', 'Pro'] as const).map((h) => (
                <button
                  key={h}
                  role="radio"
                  aria-checked={hash === h}
                  className={hash === h ? 'on' : ''}
                  onClick={() => setHash(h)}
                >
                  {h === 'HS' ? 'High school' : h}
                </button>
              ))}
            </div>
          </div>
          <textarea
            className="inp mono"
            aria-label="Coordinate sheets"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFileName(null);
            }}
            placeholder={
              'Performer: Trumpet 3   Symbol: T   Label: 3\nSet  Counts  Side 1-Side 2                        Front-Back\n1    0       Side 1: 4.0 steps inside 30 yd ln    6.0 steps in front of Front Hash (HS)\n2    16      Side 1: On 35 yd ln                  On Front Hash (HS)'
            }
            style={{
              width: '100%',
              height: 150,
              padding: 8,
              resize: 'vertical',
              fontSize: 11.5,
              lineHeight: 1.45,
              marginBottom: 10,
            }}
          />
          <div className="dev-tools">
            <label className="u" htmlFor="di-m" style={{ color: 'var(--fg-2)' }}>
              Set 1 is at measure
            </label>
            <input
              id="di-m"
              className="inp mono"
              type="number"
              min={1}
              value={startMeasure}
              onChange={(e) => setStartMeasure(Math.max(1, Number(e.target.value) || 1))}
              style={{ width: 70 }}
            />
            <label className="u" htmlFor="di-p" style={{ color: 'var(--fg-2)', marginLeft: 12 }}>
              Performer for sheets without a label
            </label>
            <input
              id="di-p"
              className="inp mono"
              value={defaultPerformer}
              onChange={(e) => setDefaultPerformer(e.target.value)}
              placeholder="e.g. B3"
              style={{ width: 80 }}
            />
          </div>

          {parse && built && (
            <>
              <div className="stats">
                <div className={`stat ${built.sets.length ? 'ok' : 'warn'}`}>
                  <b>{built.sets.length}</b>
                  <span>Sets</span>
                </div>
                <div className="stat">
                  <b>{built.performers.length}</b>
                  <span>Performers</span>
                </div>
                <div className={`stat ${parse.issues.length ? 'warn' : 'mut'}`}>
                  <b>{parse.issues.length}</b>
                  <span>Lines not read</span>
                </div>
                <div className="stat">
                  <b>m{tm.position(lastBeat).measure}</b>
                  <span>Last set{lastBeat > show.lengthBeats ? ' (show gets longer)' : ''}</span>
                </div>
              </div>

              {notInDrill.length > 0 && built.sets.length > 0 && (
                <div className="note-box" style={{ marginBottom: 12 }}>
                  <b>
                    {notInDrill.length} performer{notInDrill.length > 1 ? 's' : ''} in this show{' '}
                    {notInDrill.length > 1 ? 'are' : 'is'} not in this drill
                  </b>{' '}
                  (
                  {notInDrill
                    .slice(0, 8)
                    .map((p) => p.label)
                    .join(', ')}
                  {notInDrill.length > 8 ? '…' : ''}). The preview will line them up across the field until they
                  get drill. Match them below if their drill labels differ.
                </div>
              )}
              {(parse.issues.length > 0 || built.warnings.length > 0) && (
                <div className="note-box" style={{ marginBottom: 12, maxHeight: 140, overflow: 'auto' }}>
                  {built.warnings.map((w, i) => (
                    <div key={`w${i}`}>{w}</div>
                  ))}
                  {parse.issues.slice(0, 30).map((s) => (
                    <div key={s.line}>
                      <span className="mono">Line {s.line}:</span> {s.message}{' '}
                      <span className="mono" style={{ color: 'var(--fg-3)' }}>
                        {s.text.slice(0, 80)}
                      </span>
                    </div>
                  ))}
                  {parse.issues.length > 30 && <div>…and {parse.issues.length - 30} more.</div>}
                </div>
              )}

              {built.sets.length > 0 && (
                <>
                  <div className="dev-tools">
                    <span className="lbl">Preview</span>
                    <input
                      type="range"
                      min={0}
                      max={built.sets.length - 1}
                      value={setIndex}
                      onChange={(e) => setSetIndex(Number(e.target.value))}
                      aria-label="Set"
                      style={{ flex: 1, accentColor: 'var(--accent)' }}
                    />
                    <span className="mono" style={{ fontSize: 12, width: 160, textAlign: 'right' }}>
                      Set {built.sets[setIndex]?.label} · m{tm.position(built.sets[setIndex]?.beat ?? 0).measure}
                    </span>
                  </div>
                  <Preview built={built} setIndex={setIndex} match={match} />
                  <p style={{ color: 'var(--fg-3)', fontSize: 12, margin: '6px 0 12px' }}>
                    Green: matched to a performer in this show. Amber: will be added as a new performer without a
                    prop.
                  </p>

                  <span className="lbl" style={{ display: 'block', marginBottom: 6 }}>
                    Performers · {matched} matched, {added} new
                  </span>
                  <div className="table-wrap" style={{ maxHeight: 260, overflow: 'auto' }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Drill label</th>
                          <th>Performer in this show</th>
                        </tr>
                      </thead>
                      <tbody>
                        {built.performers.map((label) => {
                          const cur = match[label] ?? '';
                          return (
                            <tr key={label}>
                              <td className="num">{label}</td>
                              <td>
                                <select
                                  className="inp"
                                  value={cur}
                                  aria-label={`Performer for ${label}`}
                                  style={{ maxWidth: 280 }}
                                  onChange={(e) =>
                                    setOverrides((o) => ({ ...o, [label]: e.target.value || null }))
                                  }
                                >
                                  <option value="">Add as a new performer</option>
                                  {show.performers.map((p) => (
                                    <option
                                      key={p.id}
                                      value={p.id}
                                      disabled={claimed.has(p.id) && claimed.get(p.id) !== label}
                                    >
                                      {p.label}
                                      {p.propId != null ? ` · prop #${p.propId}` : ''}
                                      {claimed.has(p.id) && claimed.get(p.id) !== label
                                        ? ` (used by ${claimed.get(p.id)})`
                                        : ''}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}

          <div className="dev-tools" style={{ marginTop: 14 }}>
            <button className="pill-btn primary" disabled={!built || !built.sets.length} onClick={doImport}>
              {built && built.sets.length ? `Replace drill with ${built.sets.length} sets` : 'Import'}
            </button>
            <span style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>
              Replaces the show's current drill sets. Lighting clips are not changed. Ctrl+Z undoes the import.
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
}
