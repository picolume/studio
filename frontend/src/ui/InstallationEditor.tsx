import { useState } from 'react';
import { ArrowDown, ArrowUp, Repeat, Trash2, X } from 'lucide-react';
import { formatLength } from '../core/drawing';
import { newId } from '../core/ids';
import {
  addLegs,
  addRun,
  centerRun,
  editRun,
  MAX_LIGHTS,
  moveRun,
  pieceSections,
  removePin,
  reverseLegs,
  sectionPaths,
  setPin,
  type LightMap,
  type RunMap,
} from '../core/installation';
import type { PlanDrawing, PlanInstallation, PlanPin, PlanRun, PropDesign } from '../core/model';
import { partsByRun } from '../core/plans';
import { Btn } from './kit';
import { CountInput, LengthInput, NameInput } from './planFields';

const uses: Record<PlanRun['use'], string> = {
  show: 'Lights',
  dark: 'Lights kept dark',
  wire: 'Plain wire, no lights',
};
const span = (first: number | null, last: number | null) =>
  first === null || last === null ? 'numbers open' : first === last ? String(first) : first + '–' + last;
function summary({ run, first, last, count, estimated }: RunMap) {
  if (run.use === 'wire') return 'wire';
  if (count === null) return 'count unknown';
  const numbers = first === null ? count + ' lights' : span(first, last);
  return (
    numbers + (estimated ? ' predicted' : '') + (run.use === 'dark' ? ' dark' : '') + (run.back ? ' back' : '')
  );
}

/** Describes the strip that follows the drawing, in signal order. */
export function InstallationEditor({
  drawing,
  installation,
  map,
  change,
  leds,
  setLeds,
  parts,
  setParts,
  runId,
  pickRun,
  light,
  find,
}: {
  drawing: PlanDrawing;
  installation: PlanInstallation;
  map: LightMap;
  change: (next: PlanInstallation) => void;
  leds: number | null;
  setLeds: (count: number) => void;
  parts: PropDesign['parts'];
  setParts: (parts: PropDesign['parts']) => void;
  runId: string | undefined;
  pickRun: (id: string | undefined) => void;
  light: number | null;
  find: (address: number | null) => void;
}) {
  const { unit } = drawing;
  const { runs, pins } = installation;
  const paths = sectionPaths(drawing);
  const chosen = map.runs.find((r) => r.run.id === runId) ?? map.runs[0];
  const run = chosen?.run;
  const patch = (next: Partial<PlanRun>) => run && change(editRun(installation, run.id, next));
  const spare = [...paths.values()].filter((p) => !run?.path.some((l) => l.section === p.id));
  // A traced outline can have dozens of sections, so offer each piece whole.
  const whole = drawing.pieces
    .map((piece) => ({ piece, sections: pieceSections(piece).filter((id) => spare.some((s) => s.id === id)) }))
    .filter((v) => v.sections.length > 1);
  const centered = chosen && centerRun(chosen);
  const split = partsByRun(map);
  const counted = map.total !== null && !map.estimated && map.total > 0 && map.total <= MAX_LIGHTS;
  function add() {
    const id = newId('run');
    change(addRun(installation, drawing, id));
    pickRun(id);
  }
  if (!run || !chosen)
    return (
      <div className="planRuns">
        <p>A run is one length of strip. Add them in the order the signal travels, starting at the data input.</p>
        <div>
          <button className="active" onClick={add}>
            Place lights
          </button>
        </div>
      </div>
    );
  return (
    <div className="planRuns">
      <div className="between">
        <h4>Runs in signal order</h4>
        <button className="soft" disabled={runs.length >= 64} onClick={add}>
          Add run
        </button>
      </div>
      <div className="planSections" role="group" aria-label="Runs">
        {map.runs.map((r) => (
          <button
            key={r.run.id}
            aria-pressed={r === chosen}
            className={r === chosen ? 'active' : 'soft'}
            onClick={() => pickRun(r.run.id)}
          >
            {r.run.name} · {summary(r)}
          </button>
        ))}
      </div>
      <div className="planFields">
        <NameInput label="Run name" value={run.name} onValue={(name) => patch({ name })} />
        <label>
          Type
          <select
            value={run.use}
            onChange={(e) => {
              const use = e.target.value as PlanRun['use'];
              patch(use === 'wire' ? { use, first: null, leds: null } : { use });
            }}
          >
            {Object.entries(uses).map(([use, label]) => (
              <option key={use} value={use}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {run.use !== 'wire' && (
          <>
            <div>
              Counted lights
              <CountInput
                label="Counted lights"
                hint={chosen.estimated ? chosen.count + ' predicted' : 'Unknown'}
                min={1}
                value={run.leds}
                change={(count) => patch({ leds: count })}
              />
            </div>
            <div>
              First number
              <CountInput
                label="First number"
                hint={chosen.first === null ? 'After last run' : chosen.first + ' (follows)'}
                min={1}
                value={run.first}
                change={(first) => patch({ first })}
              />
            </div>
            <LengthInput
              label="Spacing"
              unit={unit}
              hint={chosen.implied === null ? 'Unknown' : '≈ ' + formatLength(chosen.implied, unit)}
              value={run.spacing}
              onValue={(spacing) => patch({ spacing })}
              onClear={() => patch({ spacing: null })}
            />
            <LengthInput
              label="First light at"
              zero
              unit={unit}
              value={run.start}
              onValue={(start) => patch({ start })}
            />
            <LengthInput
              label="Keep clear at end"
              zero
              unit={unit}
              value={run.end}
              onValue={(end) => patch({ end })}
            />
          </>
        )}
        <label className="check">
          <input type="checkbox" checked={run.back} onChange={(e) => patch({ back: e.target.checked })} /> On the
          back
        </label>
      </div>
      <div className="planSections" role="group" aria-label="Path of this run">
        <span>Path</span>
        {run.path.map((l) => {
          const name = paths.get(l.section)?.name;
          return (
            <span key={l.section} className="inline">
              {name}
              {l.reverse && ' reversed'}
              <Btn
                title={'Reverse ' + name + ' in this run'}
                onClick={() =>
                  patch({
                    path: run.path.map((v) => (v === l ? { ...v, reverse: !v.reverse } : v)),
                  })
                }
              >
                <Repeat />
              </Btn>
              <Btn
                title={'Take ' + name + ' out of this run'}
                onClick={() => patch({ path: run.path.filter((v) => v !== l) })}
              >
                <X />
              </Btn>
            </span>
          );
        })}
        {!run.path.length && <span>not drawn</span>}
        {spare.length > 0 && (
          <select
            aria-label="Add a section to this run"
            value=""
            onChange={(e) => {
              const piece = whole.find((v) => v.piece.id === e.target.value);
              change(addLegs(installation, run.id, drawing, piece?.sections ?? [e.target.value]));
            }}
          >
            <option value="">Add a section…</option>
            {whole.map(({ piece, sections }) => (
              <option key={piece.id} value={piece.id}>
                {paths.get(sections[0]!)!.name} to {paths.get(sections.at(-1)!)!.name}
              </option>
            ))}
            {spare.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="inline planActions">
        <button
          className="soft"
          disabled={!run.path.length}
          title="The drawing and any recorded lights stay where they are"
          onClick={() => patch({ path: reverseLegs(run.path) })}
        >
          Feed from the other end
        </button>
        {centered && (
          <button className="soft" onClick={() => patch(centered)}>
            Center the lights
          </button>
        )}
        <Btn
          title="Move run earlier"
          disabled={run === runs[0]}
          onClick={() => change(moveRun(installation, run.id, -1))}
        >
          <ArrowUp />
        </Btn>
        <Btn
          title="Move run later"
          disabled={run === runs.at(-1)}
          onClick={() => change(moveRun(installation, run.id, 1))}
        >
          <ArrowDown />
        </Btn>
        <button
          className="danger"
          onClick={() => {
            change({ ...installation, runs: runs.filter((r) => r !== run) });
            pickRun(undefined);
          }}
        >
          <Trash2 />
          Delete run
        </button>
      </div>
      {chosen.sections.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Section</th>
              <th>Length</th>
              <th>First to last center</th>
              <th>Lights</th>
              <th>Count</th>
            </tr>
          </thead>
          <tbody>
            {chosen.sections.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{formatLength(s.length, unit)}</td>
                <td>
                  {s.from === null || s.to === null
                    ? '–'
                    : formatLength(s.from, unit) + ' to ' + formatLength(s.to, unit)}
                </td>
                <td>{s.count ? span(s.first, s.last) : '–'}</td>
                <td>{s.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <LightDetails
        key={`${light} ${JSON.stringify(pins.find((p) => p.address === light))}`}
        light={light}
        find={find}
        map={map}
        pin={pins.find((p) => p.address === light)}
        drawing={drawing}
        record={(pin) => change(setPin(installation, pin))}
        forget={(address) => change(removePin(installation, address))}
      />
      <h4>Review</h4>
      <div role="status">
        {map.total === null
          ? 'Some counts are still unknown.'
          : map.estimated
            ? map.total + ' lights predicted. Count the installed strip before relying on this.'
            : map.total + ' lights · ' + map.active + ' active · ' + map.dark + ' kept dark'}
      </div>
      {map.issues.length > 0 && (
        <ul aria-label="Light map review">
          {map.issues.map((issue, i) => (
            <li key={i} className={issue.kind}>
              {issue.message}
            </li>
          ))}
        </ul>
      )}
      <div className="inline planActions">
        {counted && map.total !== leds && (
          <button className="soft" disabled={map.total! < parts.length} onClick={() => setLeds(map.total!)}>
            Use {map.total} as the LED count
          </button>
        )}
        {counted &&
          map.total === leds &&
          split.length > 1 &&
          split.reduce((n, p) => n + p.leds, 0) === leds &&
          JSON.stringify(split) !== JSON.stringify(parts) && (
            <button className="soft" title="Replaces the named parts below" onClick={() => setParts(split)}>
              Use one part per run
            </button>
          )}
      </div>
      {map.dark > 0 && (
        <p>
          Dark lights are labeled here and in the profile’s parts. Studio does not force them off yet, so leave
          them black in each sequence.
        </p>
      )}
    </div>
  );
}

/** Finds one light and records where somebody measured it. */
function LightDetails({
  light,
  find,
  map,
  pin,
  drawing,
  record,
  forget,
}: {
  light: number | null;
  find: (address: number | null) => void;
  map: LightMap;
  pin: PlanPin | undefined;
  drawing: PlanDrawing;
  record: (pin: PlanPin) => void;
  forget: (address: number) => void;
}) {
  const { unit } = drawing;
  const paths = sectionPaths(drawing);
  const found = map.lights.find((l) => l.address === light);
  const run = map.runs.find((r) => r.run.id === found?.run);
  // Nothing counts as measured until somebody records it.
  const [draft, revise] = useState<{ section?: string; from?: PlanPin['from']; at?: number | null }>({});
  const id = draft.section ?? pin?.section ?? found?.section ?? undefined;
  const section = id ? paths.get(id) : undefined;
  // Offer the current estimate as the starting point for a measurement.
  let at: number | null = pin?.at ?? null;
  if (draft.at !== undefined) at = draft.at;
  else if (!pin && section && found && found.distance !== null && run) {
    let start = 0;
    for (const l of run.run.path) {
      const length = paths.get(l.section)?.length ?? 0;
      if (l.section === section.id) at = l.reverse ? length - (found.distance - start) : found.distance - start;
      start += length;
    }
    if (at !== null) at = Math.max(0, Math.min(section.length, at));
  }
  const from = draft.from ?? pin?.from ?? 'start';
  return (
    <div className="planFields">
      <div>
        Find light
        <CountInput label="Find light" hint="Number" min={1} value={light} change={find} />
      </div>
      {light !== null && (
        <>
          <label>
            On section
            <select
              value={section?.id ?? ''}
              onChange={(e) => revise({ section: e.target.value, from, at: null })}
            >
              {!section && <option value="">Choose…</option>}
              {[...paths.values()].map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <LengthInput
            label="Measured distance"
            zero
            unit={unit}
            value={at}
            onValue={(mm) => revise({ ...draft, at: mm })}
          />
          <label>
            Measured from
            <select
              value={from}
              disabled={!section}
              onChange={(e) => {
                if (section && e.target.value !== from)
                  revise({
                    ...draft,
                    from: e.target.value as PlanPin['from'],
                    at: at === null ? null : Math.max(0, section.length - at),
                  });
              }}
            >
              <option value="start">Start of section</option>
              <option value="end">End of section</option>
            </select>
          </label>
          <button
            className="soft"
            disabled={!section || at === null || (!!pin && !Object.keys(draft).length)}
            onClick={() => record({ address: light, section: section!.id, from, at: at! })}
          >
            Record position
          </button>
          {pin && (
            <button className="soft" onClick={() => forget(light)}>
              Remove measurement
            </button>
          )}
          <small>
            {!found
              ? 'No run has a light ' + light + '.'
              : 'Light ' +
                light +
                ' · ' +
                (run?.run.name ?? '') +
                (found.dark ? ' · kept dark' : '') +
                (found.back ? ' · back' : '') +
                (found.distance === null
                  ? ' · no drawn position'
                  : ' · ' + formatLength(found.distance, unit) + ' along the run') +
                (found.pinned ? ' · measured' : ' · estimated')}
          </small>
        </>
      )}
    </div>
  );
}
