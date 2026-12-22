import { useEffect, useMemo, useRef, useState } from 'react';
import { FileInput, Plus, Trash2, Undo2 } from 'lucide-react';
import { showBinary } from '../core/binary';
import { exportReadiness } from '../core/compile';
import { isLightingCode, MAX_OBSERVATIONS, observationResults, seenWith } from '../core/handoff';
import { newId } from '../core/ids';
import { CUE_SLOTS, type Observation } from '../core/model';
import { exactTime } from '../core/music';
import { lightingHash } from '../core/rehearsal';
import { lightingEnd } from '../core/remote';
import { passagesOf } from '../core/review';
import { compiled, edit, toast, useEditor } from '../state/store';
import { compareWithFile, restoreVersion, type ChosenVersion } from '../state/versions';
import { Btn } from './kit';
import { dialog } from './session';
import './remote.css';

const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

/** Code of the lighting this show exports. Null while it is worked out or cannot be exported. */
function useLightingCode() {
  const show = useEditor((s) => s.committedShow);
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    const result = compiled(show);
    setCode(null);
    if (exportReadiness(result).canExport)
      void lightingHash(showBinary(result.wire)).then((c) => {
        if (current) setCode(c);
      });
    return () => {
      current = false;
    };
  }, [show]);
  return code;
}

function AddNote({ code, close }: { code: string | null; close: () => void }) {
  const show = useEditor((s) => s.committedShow);
  const places = useMemo(() => [...new Set(passagesOf(show).map((p) => p.label))], [show]);
  const [result, setResult] = useState<Observation['result']>('good');
  return (
    <form
      className="addNote"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const text = (key: string) => String(data.get(key) ?? '').trim();
        const lighting = text('lighting').toLowerCase();
        if (!isLightingCode(lighting))
          return toast('Copy the 16-character code from the top of the run sheet you used.', 'error');
        const entry: Observation = { id: newId('seen'), on: text('on'), lighting, result, note: text('note') };
        for (const key of ['where', 'setup', 'next', 'by'] as const)
          if (text(key)) entry[key] = text(key).slice(0, 200);
        if (entry.where) entry.where = entry.where.slice(0, 60);
        edit('Write a field note', (d) => {
          d.observations = [...(d.observations ?? []), entry];
        });
        close();
      }}
    >
      <div className="two">
        <label>
          Date
          <input name="on" type="date" required defaultValue={today()} />
        </label>
        <label>
          Result
          <select value={result} onChange={(e) => setResult(e.target.value as Observation['result'])}>
            {Object.entries(observationResults).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        What did you see?
        <textarea
          name="note"
          required
          maxLength={500}
          rows={2}
          placeholder="Prop 7 stayed dark from the big hit"
        />
      </label>
      <div className="two">
        <label>
          When in the show
          <select name="where" defaultValue="">
            <option value="">Whole show</option>
            {places.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Props, place and conditions
          <input name="setup" maxLength={200} placeholder="Props 1 to 9, practice field, dusk" />
        </label>
        <label>
          What to check next
          <input name="next" maxLength={200} />
        </label>
        <label>
          Seen by
          <input name="by" maxLength={60} placeholder="Optional" />
        </label>
      </div>
      <label>
        Lighting that was loaded
        <input name="lighting" required defaultValue={code ?? ''} spellCheck={false} />
      </label>
      <p>
        Use the code from the top of the run sheet you rehearsed with.
        {code ? ' The one filled in is for the show as it is now.' : ''}
      </p>
      <div className="inline">
        <button className="primary">Save note</button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Notes({ code }: { code: string | null }) {
  const show = useEditor((s) => s.committedShow);
  const [adding, setAdding] = useState(false);
  const { here, other, open } = seenWith(show, code);
  const change = (label: string, id: string, recipe: (o: Observation) => void) =>
    edit(label, (d) => recipe(d.observations!.find((o) => o.id === id)!));
  const all = [...here, ...other];
  return (
    <section>
      <div className="between">
        <h4>Field notes{open.length > 0 && ` · ${open.length} still open`}</h4>
        {!adding && (
          <button className="soft" disabled={all.length >= MAX_OBSERVATIONS} onClick={() => setAdding(true)}>
            <Plus />
            Write a note
          </button>
        )}
      </div>
      {adding && <AddNote key={code} code={code} close={() => setAdding(false)} />}
      {!all.length && !adding && <p>Nobody has written down what they saw on real props.</p>}
      <ul className="fieldNotes">
        {all.map((o) => (
          <li key={o.id}>
            <div>
              <b className={o.result === 'problem' && !o.solved ? 'warning' : ''}>
                {o.solved ? 'Solved' : observationResults[o.result]}
              </b>{' '}
              · {o.on}
              {o.where && ' · ' + o.where}
              {o.by && ' · ' + o.by}
              <p>{o.note}</p>
              {o.setup && <small>{o.setup}</small>}
              {o.next && <small>Next: {o.next}</small>}
              {o.lighting !== code && (
                <small className="warning">
                  Seen with other lighting ({o.lighting}). It may not hold for the show as it is now.
                </small>
              )}
            </div>
            {o.result === 'problem' && (
              <button
                onClick={() =>
                  change(o.solved ? 'Reopen a problem' : 'Mark a problem solved', o.id, (d) => {
                    if (d.solved) delete d.solved;
                    else d.solved = true;
                  })
                }
              >
                {o.solved ? 'Reopen' : 'Solved'}
              </button>
            )}
            <Btn
              title="Delete note"
              onClick={() =>
                edit('Delete a field note', (d) => {
                  d.observations = d.observations!.filter((x) => x.id !== o.id);
                  if (!d.observations.length) delete d.observations;
                })
              }
            >
              <Trash2 size={14} />
            </Btn>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Versions() {
  const show = useEditor((s) => s.committedShow);
  const input = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState<ChosenVersion | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function choose(file: File) {
    setBusy(true);
    setError('');
    setVersion(null);
    try {
      setVersion(await compareWithFile(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const stale = version && version.against !== show;
  const same = version?.rows.every((r) => r.same);
  const canRestore = version && (!version.show.audio || version.sameMusic);
  return (
    <section>
      <div className="between">
        <h4>Earlier versions</h4>
        <input
          hidden
          type="file"
          aria-label="Earlier version"
          accept=".zip,.lum"
          ref={input}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void choose(file);
          }}
        />
        <button className="soft" disabled={busy} onClick={() => input.current?.click()}>
          <FileInput />
          {busy ? 'Reading…' : 'Compare with a file'}
        </button>
      </div>
      {!version && !error && (
        <p>Choose a rehearsal ZIP or .lum file to see what changed since then. The open show stays as it is.</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {version && (
        <>
          <p role="status">
            {stale
              ? 'The show changed since this comparison. Choose the file again.'
              : same
                ? `${version.name} holds the same show.`
                : `What is different now from ${version.name}:`}
          </p>
          {!stale && !same && (
            <table>
              <tbody>
                {version.rows.map((r) => (
                  <tr key={r.what}>
                    <th scope="row">{r.what}</th>
                    <td className={r.same ? '' : 'warning'}>{r.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!stale && !same && canRestore && (
            <>
              <button
                className="soft"
                onClick={() => {
                  try {
                    restoreVersion(version);
                    setVersion(null);
                    toast(`Went back to ${version.name}. Undo brings the newer show back.`);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <Undo2 />
                Go back to this version
              </button>
              <p>
                This changes the open show only. Load the show.bin from the same ZIP onto every receiver and the
                remote too. Field notes are kept.
              </p>
            </>
          )}
          {!stale && !same && !canRestore && (
            <p>That version has another recording. To go back to it, choose Open show and pick the file.</p>
          )}
        </>
      )}
    </section>
  );
}

export function Handoff() {
  const show = useEditor((s) => s.committedShow);
  const code = useLightingCode();
  const result = compiled(show);
  const ready = exportReadiness(result).canExport;
  const { here } = seenWith(show, code);
  const cues = CUE_SLOTS.flatMap((s, i) => {
    const ms = result.wire.cues[i];
    return ms == null ? [] : [`${s} ${exactTime(ms)}`];
  });
  const worked = here.filter((o) => o.result === 'good' || o.solved).length;
  return (
    <div className="handoff">
      <div className="evidence">
        <div>
          <h4>Programmed</h4>
          <p>
            {ready ? (
              <>
                Lighting <code>{code ?? '…'}</code>
              </>
            ) : (
              'This show cannot be exported yet.'
            )}
          </p>
          <p>
            {cues.join(', ') || 'No remote cues'}. Lights end at {exactTime(lightingEnd(result))}.
          </p>
          <small>From the project. A prop has it only once the show.bin is loaded.</small>
        </div>
        <div>
          <h4>Simulated</h4>
          <p>The field preview, Show review and what the remote does.</p>
          <button className="soft" onClick={() => dialog('remote')}>
            Practice the remote
          </button>
          <small>Follows the receiver and remote programs. Radio, batteries and daylight are not included.</small>
        </div>
        <div>
          <h4>Observed</h4>
          <p className={here.length ? '' : 'warning'}>
            {!code
              ? 'Nothing for this version.'
              : here.length
                ? `${here.length} field ${here.length === 1 ? 'note' : 'notes'} with this lighting: ${worked} worked, ${here.length - worked} open.`
                : 'Nobody has written down seeing this lighting on a prop.'}
          </p>
          <small>Only what people write below. Studio never adds a note by itself.</small>
        </div>
      </div>
      <Notes code={code} />
      <Versions />
      <section>
        <h4>Hand it over</h4>
        <p>
          The rehearsal ZIP holds the project, the lighting file and a run sheet with the operator page and these
          notes.
        </p>
        <button className="soft" disabled={!ready} onClick={() => dialog('rehearsal')}>
          Preview rehearsal ZIP
        </button>
      </section>
    </div>
  );
}
