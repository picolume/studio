import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Copy, FlipHorizontal, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { newId } from '../core/ids';
import { addProfile, COLOR_ORDERS, LED_TYPES, setProfile } from '../core/roster';
import {
  ledPositions,
  libraryKey,
  partColors,
  profileSteps,
  readProfiles,
  routes,
  routeLength,
  resizeParts,
} from '../core/props';
import type { HardwareProfile, PropDesign, RoutePoint } from '../core/model';
import { profileSchema } from '../core/schema';
import { edit, toast, useEditor } from '../state/store';
import { setPlaying } from '../state/commands';
import { Btn, Num, drag } from './kit';
import { StripLayout } from './StripLayout';
import './designer.css';

const useDesigner = create<{ id?: string }>(() => ({}));
export function openDesigner(id = '') {
  setPlaying(false);
  useDesigner.setState({ id });
}
type DraftProp = HardwareProfile & { design: PropDesign };
function makeDraft(profile?: HardwareProfile): DraftProp {
  const base = profile ?? {
    id: newId('profile'),
    name: 'New prop',
    ledCount: 164,
    ledType: 0,
    colorOrder: 0,
    brightnessCap: 255,
  };
  return {
    ...base,
    design: base.design ?? { points: routes.Staff, parts: [{ name: 'Strip', leds: base.ledCount }] },
  };
}
export function PropDesigner() {
  const id = useDesigner((s) => s.id);
  const profiles = useEditor((s) => s.show.profiles);
  if (id === undefined) return null;
  return (
    <Designer
      initial={makeDraft(profiles.find((p) => p.id === id) ?? profiles[0])}
      close={() => useDesigner.setState({ id: undefined })}
    />
  );
}

function Designer({ initial, close }: { initial: DraftProp; close: () => void }) {
  const show = useEditor((s) => s.show);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [base, setBase] = useState(initial);
  const [p, set] = useState(initial);
  const [past, history] = useState<DraftProp[]>([]),
    [future, ahead] = useState<DraftProp[]>([]);
  const [point, pick] = useState(0),
    [part, focus] = useState(0);
  const [snap, grid] = useState(true),
    [draw, pen] = useState(false),
    [testing, test] = useState(false);
  const [group, assign] = useState('');
  const [note, notify] = useState('');
  const [discard, ask] = useState<(() => void) | null>(null);
  const [remove, removing] = useState('');
  const [library, store] = useState<HardwareProfile[]>(() => {
    try {
      return readProfiles(localStorage.getItem(libraryKey));
    } catch {
      return [];
    }
  });
  const points = p.design.points,
    parts = p.design.parts;
  const selected = Math.min(point, Math.max(0, points.length - 1));
  const partIndex = Math.min(part, parts.length - 1);
  const linked = show.performers.filter((person) => person.profileId === p.id).length;
  const existing = show.profiles.some((h) => h.id === p.id);
  const modified = p !== base || !!group || !existing;
  const layout = useMemo(() => profileSteps(parts).slice(0, 1), [parts]);
  const partNames = parts.map((s) => s.name.trim().toLowerCase());
  const issue = !p.name.trim()
    ? 'Name the profile.'
    : show.profiles.some((h) => h.id !== p.id && h.name.toLowerCase() === p.name.trim().toLowerCase())
      ? 'Choose a unique profile name.'
      : !routeLength(points).at(-1)
        ? 'Draw at least two distinct points.'
        : partNames.includes('') || new Set(partNames).size !== parts.length
          ? 'Give each part a unique name.'
          : !profileSchema.safeParse(p).success
            ? 'Check the hardware settings and path.'
            : '';
  function reset(next: DraftProp) {
    setBase(next);
    set(next);
    history([]);
    ahead([]);
    pick(0);
    focus(0);
    assign('');
    pen(false);
    notify('');
    ask(null);
  }
  function guard(action: () => void) {
    if (modified) ask(() => action);
    else action();
  }
  function change(next: DraftProp) {
    history([...past.slice(-59), p]);
    ahead([]);
    set(next);
    notify('');
  }
  function path(next: RoutePoint[]) {
    change({ ...p, design: { ...p.design, points: next } });
  }
  function copy(source: HardwareProfile) {
    const name = source.name;
    let candidate = name,
      n = 2;
    while (show.profiles.some((h) => h.name.toLowerCase() === candidate.toLowerCase()))
      candidate = name + ' ' + n++;
    reset(makeDraft({ ...source, id: newId('profile'), name: candidate }));
  }
  function libraryEdit(save: boolean) {
    try {
      const current = readProfiles(localStorage.getItem(libraryKey));
      const next = save
        ? [...current, { ...profileSchema.parse(p), name: p.name.trim(), id: newId('saved') }]
        : current.filter((item) => item.id !== remove);
      localStorage.setItem(libraryKey, JSON.stringify(next));
      store(next);
      removing('');
      notify(save ? 'Saved an independent copy on this device.' : 'Removed the library copy.');
    } catch {
      notify('Could not update this device’s profile library. You can still save to the project.');
    }
  }
  function apply() {
    if (issue) return;
    const saved = { ...profileSchema.parse(p), name: p.name.trim() };
    edit('Save prop design', (d) => {
      const i = d.profiles.findIndex((h) => h.id === saved.id);
      if (i === -1) addProfile(d, saved.id, saved);
      else d.profiles[i] = saved;
      const members = d.groups.find((g) => g.id === group)?.performerIds;
      if (members) setProfile(d, members, saved.id);
    });
    close();
    toast('Saved ' + saved.name + ' to this show. Ctrl+Z to undo.');
  }
  const selectedProfile = existing ? p.id : '';
  return (
    <dialog
      className="propDesigner"
      aria-label="Prop designer"
      role="dialog"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        guard(close);
      }}
    >
      <div className="title between">
        <h2>Prop designer</h2>
        <select
          aria-label="Project profile"
          value={selectedProfile}
          onChange={(e) => {
            const next = show.profiles.find((h) => h.id === e.target.value);
            if (next) guard(() => reset(makeDraft(next)));
          }}
        >
          {!existing && <option value="">Unsaved profile</option>}
          {show.profiles.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name} · {h.ledCount} LEDs
            </option>
          ))}
        </select>
        <button className="soft" onClick={() => guard(() => copy(makeDraft()))}>
          <Plus />
          New
        </button>
        <button className="soft" onClick={() => copy(p)}>
          <Copy />
          Duplicate
        </button>
        <Btn title="Close designer" onClick={() => guard(close)}>
          <X />
        </Btn>
      </div>
      <div className="designerBody">
        <div className="designCanvas">
          <div className="between">
            <h4>LED route</h4>
            <div className="inline">
              <Btn
                title="Undo design"
                disabled={!past.length}
                onClick={() => {
                  ahead([p, ...future]);
                  set(past.at(-1)!);
                  history(past.slice(0, -1));
                  pen(false);
                }}
              >
                <Undo2 />
              </Btn>
              <Btn
                title="Redo design"
                disabled={!future.length}
                onClick={() => {
                  history([...past, p]);
                  set(future[0]!);
                  ahead(future.slice(1));
                  pen(false);
                }}
              >
                <Redo2 />
              </Btn>
              <label>
                <input type="checkbox" checked={snap} onChange={(e) => grid(e.target.checked)} /> Snap
              </label>
              <button className={testing ? 'active' : 'soft'} onClick={() => test(!testing)}>
                {testing ? 'Stop test' : 'Test chase'}
              </button>
            </div>
          </div>
          <div className="routePresets">
            {Object.entries(routes).map(([name, route]) => (
              <button
                key={name}
                onClick={() => {
                  path(route);
                  pick(0);
                  pen(false);
                }}
              >
                {name}
              </button>
            ))}
            <button
              className={draw ? 'active' : 'soft'}
              onClick={() => {
                if (!draw) {
                  path([]);
                  pick(0);
                }
                pen(!draw);
              }}
            >
              {draw ? 'Finish' : 'Draw'}
            </button>
          </div>
          <RouteCanvas
            p={p}
            selected={selected}
            pick={pick}
            snap={snap}
            draw={draw}
            testing={testing}
            part={partIndex}
            update={path}
          />
          <div className="between">
            <span>
              {points.length} points · {p.ledCount} LEDs
            </span>
            <div className="inline">
              <Btn title="Mirror route" onClick={() => path(points.map((v) => ({ ...v, x: 480 - v.x })))}>
                <FlipHorizontal />
              </Btn>
              <button
                onClick={() => {
                  path([...points].reverse());
                  pick(Math.max(0, points.length - 1 - selected));
                }}
              >
                Reverse path
              </button>
              <Btn
                title="Delete selected point"
                disabled={!points.length}
                onClick={() => path(points.filter((_, i) => i !== selected))}
              >
                <Trash2 />
              </Btn>
            </div>
          </div>
          <p>
            {draw
              ? 'Click to draw the LED path in wiring order. Choose Finish when done.'
              : 'Drag a point to move it. Click a line to add a bend. LED 1 marks the data input.'}
          </p>
          <StripLayout
            steps={layout}
            selected={0}
            part={partIndex}
            focus={focus}
            leds={p.ledCount}
            change={(next) => {
              const parts = next[0]!.segments?.map(({ name, leds }) => ({ name, leds })) ?? [
                { name: 'Strip', leds: p.ledCount },
              ];
              change({ ...p, design: { ...p.design, parts } });
            }}
          />
        </div>
        <div className="designOptions">
          <h4>Profile · {linked} assigned</h4>
          <label>
            Profile name
            <input value={p.name} maxLength={80} onChange={(e) => change({ ...p, name: e.target.value })} />
          </label>
          <div className="two">
            <div>
              LED count
              <Num
                label="Profile LED count"
                min={parts.length}
                max={4096}
                value={p.ledCount}
                onValue={(ledCount) =>
                  change({ ...p, ledCount, design: { points, parts: resizeParts(parts, ledCount) } })
                }
              />
            </div>
            <div>
              Brightness cap
              <Num
                label="Profile brightness cap"
                unit="%"
                max={100}
                value={Math.round((p.brightnessCap * 100) / 255)}
                onValue={(v) => change({ ...p, brightnessCap: Math.round((v * 255) / 100) })}
              />
            </div>
          </div>
          <div className="two">
            <label>
              LED type
              <select value={p.ledType} onChange={(e) => change({ ...p, ledType: +e.target.value })}>
                {LED_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Color order
              <select value={p.colorOrder} onChange={(e) => change({ ...p, colorOrder: +e.target.value })}>
                {COLOR_ORDERS.map((c, i) => (
                  <option key={c} value={i}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Assign on save
            <select value={group} onChange={(e) => assign(e.target.value)}>
              <option value="">Keep existing assignments</option>
              {show.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} · {g.performerIds.length} performers
                </option>
              ))}
            </select>
          </label>
          {group && <p className="warning">Replaces the selected group’s hardware assignment.</p>}
          <hr />
          <h4>My profiles · this device</h4>
          <button disabled={!!issue} className="wide soft" onClick={() => libraryEdit(true)}>
            Save a library copy
          </button>
          <p>Open a copy in any show. Changes stay separate.</p>
          {library.map((h) => (
            <div key={h.id} className="between savedProp">
              <button title={'Use ' + h.name} onClick={() => guard(() => copy(h))}>
                {h.name} · {h.ledCount}
              </button>
              <Btn title={'Remove ' + h.name} onClick={() => removing(h.id)}>
                <Trash2 />
              </Btn>
            </div>
          ))}
          {remove && (
            <div className="between">
              <button onClick={() => removing('')}>Cancel</button>
              <button className="danger" onClick={() => libraryEdit(false)}>
                Remove library copy
              </button>
            </div>
          )}
          {note && <p role="status">{note}</p>}
        </div>
      </div>
      <div className="between seqFooter">
        {discard ? (
          <>
            <span>Discard unsaved design changes?</span>
            <button onClick={() => ask(null)}>Keep editing</button>
            <button className="danger" onClick={discard}>
              Discard
            </button>
          </>
        ) : (
          <>
            <span>{issue || 'Shape and named parts are saved with the hardware profile.'}</span>
            <button className="primary" disabled={!!issue} onClick={apply}>
              Save profile
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

function RouteCanvas({
  p,
  draw,
  snap,
  testing,
  part,
  selected,
  pick,
  update,
}: {
  p: DraftProp;
  draw: boolean;
  snap: boolean;
  testing: boolean;
  part: number;
  selected: number;
  pick: (i: number) => void;
  update: (v: RoutePoint[]) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [transient, preview] = useState<RoutePoint[]>();
  const points = transient ?? p.design.points;
  const [head, advance] = useState(0);
  useEffect(() => {
    if (!testing) return;
    const id = setInterval(() => advance((t) => (t + 0.014) % 1), 32);
    return () => clearInterval(id);
  }, [testing]);
  const leds = useMemo(() => ledPositions(points, p.ledCount), [points, p.ledCount]);
  const ends = useMemo(() => {
    let n = 0;
    return p.design.parts.map((a) => (n += a.leds));
  }, [p.design.parts]);
  const rounded = (v: number, max: number) =>
    Math.max(10, Math.min(max - 10, snap ? Math.round(v / 10) * 10 : Math.round(v)));
  function location(e: { clientX: number; clientY: number }) {
    const v = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return { x: rounded(v.x, 480), y: rounded(v.y, 320) };
  }
  let group = 0;
  return (
    <svg
      className="routeCanvas"
      aria-label="Draw LED route"
      viewBox="0 0 480 320"
      ref={svg}
      onPointerDown={(e) => {
        if (!draw || points.length >= 128) return;
        update([...points, location(e)]);
        pick(points.length);
      }}
    >
      <defs>
        <pattern id="propGrid" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="10" cy="10" r=".95" fill="#384359" />
        </pattern>
      </defs>
      <rect width="480" height="320" fill="url(#propGrid)" />
      {points.slice(1).map((v, i) => (
        <line
          key={i}
          x1={points[i]!.x}
          y1={points[i]!.y}
          x2={v.x}
          y2={v.y}
          stroke="#243143"
          strokeWidth="8"
          strokeLinecap="round"
          onPointerDown={(e) => {
            if (draw || points.length >= 128) return;
            const next = points.slice();
            next.splice(i + 1, 0, location(e));
            update(next);
            pick(i + 1);
          }}
        />
      ))}
      <g pointerEvents="none">
        {leds.map((led, i) => {
          if (i >= ends[group]!) group++;
          const active = testing ? (head - i / leds.length + 1) % 1 < 0.11 : part === group;
          return (
            <circle
              key={i}
              cx={led.x}
              cy={led.y}
              r={active ? 2.8 : 2.3}
              fill={partColors[group % partColors.length]}
              opacity={active ? 1 : testing ? 0.15 : 0.6}
            />
          );
        })}
      </g>
      {points.map((v, i) => (
        <circle
          key={i}
          cx={v.x}
          cy={v.y}
          r={i === selected ? 6 : 4.5}
          fill={i === selected ? '#f3f8ff' : '#111824'}
          stroke="#81c1ff"
          strokeWidth="1.8"
          style={{ cursor: 'grab' }}
          onPointerDown={(e) => {
            if (draw) return;
            e.stopPropagation();
            pick(i);
            let next: RoutePoint[] | undefined;
            drag(
              e,
              (_, __, event) => {
                next = points.slice();
                const moved = location(event);
                next[i] = moved;
                const last = points.length - 1;
                if (
                  last > 1 &&
                  (i === last || !i) &&
                  points[0]!.x === points[last]!.x &&
                  points[0]!.y === points[last]!.y
                )
                  next[i === last ? 0 : last] = moved;
                preview(next);
              },
              (cancel) => {
                preview(undefined);
                if (!cancel && next) update(next);
              },
            );
          }}
        />
      ))}
      {points[0] && (
        <text
          x={Math.min(422, points[0].x + 10)}
          y={Math.max(16, points[0].y - 10)}
          fill="#ebf4ff"
          fontSize="11"
          pointerEvents="none"
        >
          LED 1
        </text>
      )}
    </svg>
  );
}
