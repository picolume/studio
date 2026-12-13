import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Sparkles, X } from 'lucide-react';
import { countsForSeconds, sortedSets } from '../core/drill';
import {
  insertionInfo,
  insertDrillSet,
  makeDrillSet,
  suggestedArrival,
  type NewSetTiming,
} from '../core/drillEdit';
import { FIELD, type FieldPoint, type Show } from '../core/model';
import { shapes, type Shape } from '../core/studio';
import { tempoMapOf } from '../core/tempo';
import { getBackend } from '../platform/backend';
import { edit, useEditor } from '../state/store';
import { Btn, drag } from './kit';
import { clamp, formationBeat, openNewDrillSet, seek, space, useSpace } from './session';

const AssistantDialog = lazy(() => import('./Assistant').then((m) => ({ default: m.AssistantDialog })));
const close = () => space({ newDrillSet: false });
const round = (n: number) => +n.toFixed(3);
export function NewDrillSet() {
  const open = useSpace((s) => s.newDrillSet);
  return (
    <div className="newSetBar">
      <button className="primary wide" onClick={openNewDrillSet}>
        <Plus /> New Drill Set
      </button>
      {open && createPortal(<Editor />, document.body)}
    </div>
  );
}

function Diagram({
  show,
  positions,
  move,
}: {
  show: Show;
  positions: Record<string, FieldPoint>;
  move: (id: string, point: FieldPoint) => void;
}) {
  const colors = new Map(show.sections.map((s) => [s.id, s.color]));
  return (
    <svg className="setDiagram" viewBox="0 0 110 63.33" aria-label="Drill set preview">
      <g transform="translate(5 5)">
        <rect width="100" height={FIELD.width} fill="#101c32" stroke="#687697" strokeWidth=".32" />
        {Array.from({ length: 19 }, (_, i) => (
          <path
            key={i}
            d={'M' + (i + 1) * 5 + ' 0v' + FIELD.width}
            stroke={i % 2 ? '#3a4862' : '#212f49'}
            strokeWidth=".26"
          />
        ))}
        {[20, 33.33].map((y) => (
          <path key={y} d={'M0 ' + y + 'h100'} stroke="#546580" strokeWidth=".38" strokeDasharray=".32 1.68" />
        ))}
        {show.performers.map((p) => {
          const spot = positions[p.id];
          if (!spot) return null;
          return (
            <circle
              key={p.id}
              cx={spot.x}
              cy={FIELD.width - spot.y}
              r={show.performers.length > 80 ? 0.7 : 1.16}
              fill={colors.get(p.sectionId ?? '') ?? '#70b7ff'}
              stroke="#daeaff"
              strokeWidth=".22"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                const scale = e.currentTarget.ownerSVGElement!.getScreenCTM()!.a;
                drag(
                  e,
                  (dx, dy) =>
                    move(p.id, {
                      x: clamp(round(spot.x + dx / scale), 0, FIELD.length),
                      y: clamp(round(spot.y - dy / scale), 0, FIELD.width),
                    }),
                  (cancel) => {
                    if (cancel) move(p.id, spot);
                  },
                );
              }}
            >
              <title>{p.label}</title>
            </circle>
          );
        })}
      </g>
    </svg>
  );
}

function Editor() {
  const show = useEditor((s) => s.show);
  const api = getBackend().assistant;
  const ref = useRef<HTMLDialogElement>(null);
  const [arrival, arrive] = useState(() => String(suggestedArrival(show, formationBeat())));
  const beat = arrival === '' ? NaN : Number(arrival);
  const sets = sortedSets(show.drill);
  const { prior, next, shortened, gap, error } = insertionInfo(show, beat);
  const [choice, choose] = useState(prior ? 'Previous' : 'Custom');
  const [duplicate, copy] = useState(prior?.id ?? sets[0]?.id ?? '');
  const [shape, preset] = useState<Shape>('Wings');
  const [name, rename] = useState('');
  const [duration, change] = useState<{ unit: 'counts' | 'seconds'; value: string } | null>(null);
  const [adjustments, adjust] = useState<Record<string, FieldPoint>>({});
  const [request, ask] = useState<NewSetTiming | null>(null);
  const kind = choice === 'Previous' && !prior ? 'Custom' : choice;
  const tm = tempoMapOf(show.tempo);
  const limit = prior ? (tm.beatToMs(beat) - tm.beatToMs(prior.beat)) / 1000 : 0;
  const secondsMode = duration?.unit === 'seconds';
  const raw = duration ? Number(duration.value) : Math.min(8, gap);
  const counts = prior ? (secondsMode ? countsForSeconds(prior, { beat }, tm, raw) : raw) : 0;
  const seconds = prior ? (tm.beatToMs(beat) - tm.beatToMs(Math.max(0, beat - counts))) / 1000 : 0;
  const issue =
    error ||
    (prior &&
    (duration?.value === '' || !Number.isFinite(raw) || raw < 0 || raw > (secondsMode ? limit : gap) + 1e-9)
      ? 'Choose up to ' + round(gap) + ' counts or ' + round(limit) + ' seconds.'
      : '');
  const label = name.trim() || (kind === 'Preset' ? shape : 'Set ' + (sets.length + 1));
  const draft = useMemo(() => {
    if (issue || kind === 'AI') return null;
    return makeDrillSet(
      show,
      { beat, moveCounts: counts, label },
      kind === 'Preset'
        ? { kind, shape }
        : kind === 'Duplicate'
          ? { kind, id: duplicate }
          : { kind: kind === 'Previous' ? 'Previous' : 'Custom' },
    );
  }, [show, issue, kind, beat, counts, label, shape, duplicate]);
  useEffect(() => {
    if (request) return;
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, [request]);
  function finish() {
    space({ selected: [], camera: 'Overhead' });
    close();
  }
  if (request && api)
    return (
      <Suspense fallback={null}>
        <AssistantDialog api={api} newSet={request} close={() => ask(null)} applied={finish} />
      </Suspense>
    );
  const positions = { ...draft?.positions, ...adjustments };
  function submit() {
    if (issue) return;
    if (kind === 'AI') return ask({ beat, label, moveCounts: counts });
    if (!draft) return;
    edit('Add drill set', (d) => insertDrillSet(d, { ...draft, positions }));
    seek(beat);
    finish();
  }
  return (
    <dialog
      className="newSetDialog"
      ref={ref}
      role="dialog"
      aria-label="New Drill Set"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="title between">
        <h2>New Drill Set</h2>
        <Btn title="Close" onClick={close}>
          <X />
        </Btn>
      </div>
      <div className="dialogBody">
        <div className="setForm">
          <div>
            <label>
              Set name
              <input placeholder={label} value={name} maxLength={80} onChange={(e) => rename(e.target.value)} />
            </label>
            <label>
              Start from
              <select
                value={kind}
                onChange={(e) => {
                  choose(e.target.value);
                  adjust({});
                }}
              >
                <option disabled={!prior} value="Previous">
                  Previous set
                </option>
                <option disabled={!sets.length} value="Duplicate">
                  Duplicate a set
                </option>
                <option value="Preset">Preset formation</option>
                <option value="Custom">Custom · current positions</option>
                {api && <option value="AI">Generate with AI</option>}
              </select>
            </label>
            {kind === 'Duplicate' && (
              <label>
                Copy positions from
                <select
                  value={duplicate}
                  onChange={(e) => {
                    copy(e.target.value);
                    adjust({});
                  }}
                >
                  {sets.map((s, i) => (
                    <option key={s.id} value={s.id}>
                      {i + 1}. {s.label} · Beat {round(s.beat)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === 'Preset' && (
              <div className="shapeChoices">
                {shapes.map((s) => (
                  <button
                    key={s}
                    className={shape === s ? 'active' : 'soft'}
                    onClick={() => {
                      preset(s);
                      adjust({});
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            {draft ? (
              <Diagram
                show={show}
                positions={positions}
                move={(id, p) => adjust((prev) => ({ ...prev, [id]: p }))}
              />
            ) : (
              <div className="setPlaceholder">
                {kind === 'AI' ? (
                  <>
                    <Sparkles />
                    Describe your formation and review it in the assistant.
                  </>
                ) : (
                  'Check your timing to see the preview.'
                )}
              </div>
            )}
            {draft && (
              <div className="between">
                <small>Drag dots to adjust positions.</small>
                <button disabled={!Object.keys(adjustments).length} onClick={() => adjust({})}>
                  Reset
                </button>
              </div>
            )}
          </div>
        </div>
        <hr />
        <div className="setTiming">
          <label>
            Arrival beat
            <input
              type="number"
              step="any"
              min={0}
              max={100000}
              value={arrival}
              onChange={(e) => arrive(e.target.value)}
            />
          </label>
          <label>
            Move counts
            <input
              type="number"
              min={0}
              step="any"
              disabled={!prior}
              value={prior && duration && !secondsMode ? duration.value : round(counts)}
              onChange={(e) => change({ unit: 'counts', value: e.target.value })}
            />
          </label>
          <label>
            Seconds
            <input
              type="number"
              min={0}
              step="any"
              disabled={!prior}
              value={prior && secondsMode ? duration.value : round(seconds)}
              onChange={(e) => change({ unit: 'seconds', value: e.target.value })}
            />
          </label>
        </div>
        {issue ? (
          <p role="alert" className="error">
            {issue}
          </p>
        ) : (
          <>
            <p>
              {prior
                ? 'From ' +
                  (prior.label || 'previous set') +
                  ' · Hold ' +
                  round(gap - counts) +
                  ' counts · ' +
                  (counts ? 'Start moving at beat ' + round(beat - counts) : 'Instant change')
                : 'This is the first set. There is no incoming move.'}
            </p>
            {shortened && next && (
              <p className="warn">
                The move into {next.label} will shorten to {round(next.beat - beat)} counts.
              </p>
            )}
            {beat > show.lengthBeats && (
              <p className="warn">Adding this set will extend the show to {beat} beats.</p>
            )}
          </>
        )}
      </div>
      <div className="setFooter">
        <button onClick={close}>Cancel</button>
        <button className="primary" disabled={!!issue} onClick={submit}>
          {kind === 'AI' ? (
            <>
              <Sparkles />
              Continue to AI
            </>
          ) : (
            <>
              <Plus />
              Create set
            </>
          )}
        </button>
      </div>
    </dialog>
  );
}
