import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Copy, FlipHorizontal, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { newId } from '../core/ids';
import { addProfile, COLOR_ORDERS, LED_TYPES, setProfile } from '../core/roster';
import { libraryKey, profileSteps, readProfiles, routes, routeLength, resizeParts } from '../core/props';
import type {
  HardwareProfile,
  PlanDrawing,
  PlanInstallation,
  PlanSelection,
  PropDesign,
  PropPlan,
  Show,
} from '../core/model';
import { recheckSelections } from '../core/motion';
import { planLights, planProfile, savePlan, stripLights, unresolvedPlan } from '../core/plans';
import { planSchema, profileSchema } from '../core/schema';
import { edit, toast, useEditor } from '../state/store';
import { setPlaying } from '../state/commands';
import { changeHardware } from './AssignmentReview';
import { PenStyle, usePenStyle } from './canvas';
import { Btn, Num } from './kit';
import { drawnPieces } from '../core/drawing';
import { fillCanvas, fitStroke, isLoop, routeDesign, routeKnots, type Knot } from '../core/smooth';
import { emptyInstallation, followDrawing, movedLights } from '../core/installation';
import { PlanEditor, type SectionEdit } from './PlanEditor';
import { CountInput } from './planFields';
import { setReference } from './planReference';
import { ReferencePanel } from './ReferencePanel';
import { RouteCanvas } from './RouteCanvas';
import { StripLayout } from './StripLayout';
import { LightsInput } from './LightsInput';
import { withinStrip } from '../core/layers';
import './designer.css';

const useDesigner = create<{ id?: string }>(() => ({}));
export function openDesigner(id = '') {
  setPlaying(false);
  useDesigner.setState({ id });
}
// Both kinds share one canvas. Only a plan may leave its hardware unknown.
export type DraftProp = Omit<HardwareProfile, 'ledCount' | 'ledType' | 'colorOrder' | 'design'> &
  Pick<PropPlan, 'ledCount' | 'ledType' | 'colorOrder'> & {
    kind: 'profile' | 'plan';
    /** A plan leaves these points empty and measures its drawing instead. */
    design: PropDesign;
    drawing: PlanDrawing;
    installation: PlanInstallation;
    selections: PlanSelection[];
    /** The last drawing and strip somebody accepted. Edits after it are reviewed against it. */
    kept: { drawing: PlanDrawing; installation: PlanInstallation };
  };
function planDraft({ parts, ...plan }: PropPlan): DraftProp {
  const { drawing, installation } = plan;
  return { ...plan, kind: 'plan', design: { points: [], parts }, kept: { drawing, installation } };
}
function toPlan({ kind: _, kept: _kept, design, ...plan }: DraftProp): PropPlan {
  return { ...plan, name: plan.name.trim(), parts: design.parts };
}
const emptyPlan = (): PropPlan => ({
  id: newId('plan'),
  name: 'New plan',
  drawing: { unit: 'in', pieces: [] },
  installation: emptyInstallation(),
  selections: [],
  ledCount: null,
  ledType: null,
  colorOrder: null,
  brightnessCap: 255,
  parts: [],
});
const blank = { drawing: { unit: 'in' as const, pieces: [] }, installation: emptyInstallation() };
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
    kind: 'profile',
    ...blank,
    selections: [],
    kept: blank,
    design: base.design ?? { points: routes.Staff, parts: [{ name: 'Strip', leds: base.ledCount }] },
  };
}
export function PropDesigner() {
  const id = useDesigner((s) => s.id);
  const { profiles, plans } = useEditor((s) => s.show);
  if (id === undefined) return null;
  const plan = plans.find((p) => p.id === id);
  return (
    <Designer
      initial={plan ? planDraft(plan) : makeDraft(profiles.find((p) => p.id === id) ?? profiles[0])}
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
  const [curvy, setCurvy] = usePenStyle();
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
  const { points, parts } = p.design;
  const knots = useMemo(() => routeKnots(p.design), [p.design]);
  const selected = Math.min(point, Math.max(0, knots.length - 1));
  const partIndex = Math.min(part, parts.length - 1);
  const planning = p.kind === 'plan';
  const saved: { id: string; name: string }[] = planning ? show.plans : show.profiles;
  const missing = useMemo(() => (p.kind === 'plan' ? unresolvedPlan(toPlan(p)) : []), [p]);
  const chaseable = useMemo(
    () =>
      p.kind === 'profile' ||
      (p.installation.runs.length
        ? planLights(toPlan(p)).lights.some((l) => l.point)
        : p.ledCount !== null && drawnPieces(p.drawing).length === 1),
    [p],
  );
  const linked = show.performers.filter((person) => person.profileId === p.id).length;
  const existing = saved.some((h) => h.id === p.id);
  const modified = p !== base || !!group || !existing;
  const layout = useMemo(() => profileSteps(parts).slice(0, 1), [parts]);
  const partNames = parts.map((s) => s.name.trim().toLowerCase());
  const issue = !p.name.trim()
    ? 'Name the ' + p.kind + '.'
    : saved.some((h) => h.id !== p.id && h.name.toLowerCase() === p.name.trim().toLowerCase())
      ? 'Choose a unique ' + p.kind + ' name.'
      : !planning && !routeLength(points).at(-1)
        ? 'Draw at least two distinct points.'
        : partNames.includes('') || new Set(partNames).size !== parts.length
          ? 'Give each part a unique name.'
          : !(planning ? planSchema.safeParse(toPlan(p)) : profileSchema.safeParse(p)).success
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
    const lights = (v: DraftProp) => stripLights(v.drawing, planLights(toPlan(v)), v.ledCount);
    const recheck = planning && next.selections.some((s) => s.checked);
    set(recheck ? { ...next, selections: recheckSelections(next.selections, lights(p), lights(next)) } : next);
    notify('');
  }
  /** Keeps the accepted map until somebody has reviewed every light that changed section. */
  function changePlan(drawing: PlanDrawing, installation: PlanInstallation, facts = false) {
    const next = { drawing, installation };
    const lights = (v: typeof next) => planLights({ ...toPlan(p), ...v });
    const waiting = movedLights(lights(p.kept), lights(facts ? p : next)).length > 0;
    change({ ...p, ...next, kept: waiting ? p.kept : next });
  }
  function changeDrawing(drawing: PlanDrawing, edit?: SectionEdit) {
    changePlan(drawing, followDrawing(p.installation, p.drawing, drawing, edit));
  }
  function path(next: readonly Knot[]) {
    // A redrawn route no longer matches positions copied from a plan.
    change({ ...p, design: { ...routeDesign(next), parts } });
  }
  function removeKnot() {
    if (!isLoop(knots) || (selected && selected < knots.length - 1))
      return path(knots.filter((_, i) => i !== selected));
    // Taking away the point where a closed route meets makes the next one its start.
    const rest = knots.slice(1, -1);
    path(rest.length > 2 ? [...rest, { ...rest[0]! }] : rest);
  }
  const smoothKnots = (which: (i: number) => boolean, smooth: boolean) =>
    path(knots.map(({ x, y, ...k }, i) => ({ x, y, ...((which(i) ? smooth : k.smooth) && { smooth: true }) })));
  /** Both ends of a closed route are one point. */
  const isPicked = (i: number) =>
    i === selected || (isLoop(knots) && !(i % (knots.length - 1)) && !(selected % (knots.length - 1)));
  const allSmooth = knots.length > 0 && knots.every((k) => k.smooth);
  function copy(source: DraftProp) {
    const name = source.name;
    const names = source.kind === 'plan' ? show.plans : show.profiles;
    let candidate = name,
      n = 2;
    while (names.some((h) => h.name.toLowerCase() === candidate.toLowerCase())) candidate = name + ' ' + n++;
    reset({ ...source, id: newId(source.kind), name: candidate });
  }
  function createProfile() {
    if (issue || missing.length) return;
    const plan = planSchema.parse(toPlan(p));
    if (p !== base || !existing) edit('Save prop plan', (d) => savePlan(d, plan));
    copy(makeDraft(planProfile(plan, plan.id)));
    notify('The plan is saved. Choose who uses this new profile, then save it.');
  }
  function deletePlan() {
    edit('Delete prop plan', (d) => {
      d.plans = d.plans.filter((plan) => plan.id !== p.id);
    });
    setReference(p.id, undefined);
    close();
    toast('Deleted ' + base.name + '. Ctrl+Z to undo.');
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
  function resize(ledCount: number | null) {
    const parts =
      ledCount === null
        ? []
        : p.design.parts.length
          ? resizeParts(p.design.parts, ledCount)
          : [{ name: 'Strip', leds: ledCount }];
    // A plan marks dark runs on its strip instead.
    const { dark, ...rest } = p;
    const kept = dark && ledCount !== null ? withinStrip(dark, ledCount) : [];
    const { lights: _, ...outline } = p.design;
    change({ ...rest, ...(kept.length && { dark: kept }), ledCount, design: { ...outline, parts } });
  }
  function apply() {
    if (issue) return;
    if (planning) {
      const plan = planSchema.parse(toPlan(p));
      edit('Save prop plan', (d) => savePlan(d, plan));
      close();
      toast('Saved ' + plan.name + ' as a plan. Ctrl+Z to undo.');
      return;
    }
    const saved = { ...profileSchema.parse(p), name: p.name.trim() };
    const store = (d: Show) => {
      const i = d.profiles.findIndex((h) => h.id === saved.id);
      if (i === -1) addProfile(d, saved.id, saved);
      else d.profiles[i] = saved;
    };
    const done = () => {
      close();
      toast('Saved ' + saved.name + ' to this show. Ctrl+Z to undo.');
    };
    changeHardware({
      label: 'Save prop design',
      recipe: (d) => {
        store(d);
        const members = d.groups.find((g) => g.id === group)?.performerIds;
        if (members) setProfile(d, members, saved.id);
      },
      done,
      // Only a new profile can be saved without changing the props that already use it.
      instead: existing
        ? undefined
        : {
            label: 'Save without assigning',
            run: () => {
              edit('Save prop design', store);
              done();
            },
          },
    });
  }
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
          aria-label="Project profile or plan"
          value={existing ? p.id : ''}
          onChange={(e) => {
            const plan = show.plans.find((h) => h.id === e.target.value);
            const next = show.profiles.find((h) => h.id === e.target.value);
            if (plan) guard(() => reset(planDraft(plan)));
            else if (next) guard(() => reset(makeDraft(next)));
          }}
        >
          {!existing && <option value="">Unsaved {p.kind}</option>}
          <optgroup label="Hardware profiles">
            {show.profiles.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} · {h.ledCount} LEDs
              </option>
            ))}
          </optgroup>
          {!!show.plans.length && (
            <optgroup label="Plans">
              {show.plans.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} · {h.ledCount === null ? 'LED count unknown' : h.ledCount + ' LEDs planned'}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <button className="soft" onClick={() => guard(() => copy(makeDraft()))}>
          <Plus />
          New
        </button>
        <button
          className="soft"
          title="Draw a prop before its strip is installed"
          onClick={() => guard(() => copy(planDraft(emptyPlan())))}
        >
          <Plus />
          New plan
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
            <h4>{planning ? 'Audience view' : 'LED route'}</h4>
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
              <button
                className={testing ? 'active' : 'soft'}
                disabled={!chaseable}
                title={chaseable ? undefined : 'Enter an LED count or place lights to test the chase'}
                onClick={() => test(!testing)}
              >
                {testing ? 'Stop test' : 'Test chase'}
              </button>
            </div>
          </div>
          {planning ? (
            <PlanEditor
              key={p.id}
              planId={p.id}
              drawing={p.drawing}
              installation={p.installation}
              kept={p.kept}
              change={changeDrawing}
              install={(installation) => changePlan(p.drawing, installation, true)}
              keep={() => change({ ...p, kept: { drawing: p.drawing, installation: p.installation } })}
              selections={p.selections}
              setSelections={(selections) => change({ ...p, selections })}
              leds={p.ledCount}
              setLeds={resize}
              parts={parts}
              setParts={(parts) => change({ ...p, design: { points, parts } })}
              part={partIndex}
              snap={snap}
              testing={testing && chaseable}
            />
          ) : (
            <>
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
                {!draw && knots.length > 0 && !isLoop(knots) && (
                  <button
                    className="soft"
                    title="Draw on from the last point"
                    onClick={() => {
                      pick(knots.length - 1);
                      pen(true);
                    }}
                  >
                    Continue
                  </button>
                )}
                {draw && <PenStyle smooth={curvy} choose={setCurvy} />}
              </div>
              <RouteCanvas
                key={p.id}
                p={p}
                knots={knots}
                selected={selected}
                pick={pick}
                snap={snap}
                draw={draw}
                curvy={curvy}
                finish={() => pen(false)}
                testing={testing}
                part={partIndex}
                update={path}
              />
              <div className="between">
                <span>
                  {knots.length} points · {p.ledCount} LEDs
                  {p.design.lights && ' · placed by a plan. Changing the route spaces them evenly again.'}
                </span>
                <div className="inline">
                  <Btn title="Mirror route" onClick={() => path(knots.map((v) => ({ ...v, x: 480 - v.x })))}>
                    <FlipHorizontal />
                  </Btn>
                  <button
                    onClick={() => {
                      path([...knots].reverse());
                      pick(Math.max(0, knots.length - 1 - selected));
                    }}
                  >
                    Reverse path
                  </button>
                  <Btn title="Delete selected point" disabled={!knots.length} onClick={removeKnot}>
                    <Trash2 />
                  </Btn>
                </div>
              </div>
              {!draw && knots.length > 0 && (
                <div className="inline routeShape">
                  <label>
                    <input
                      type="checkbox"
                      checked={!!knots[selected]?.smooth}
                      onChange={(e) => smoothKnots(isPicked, e.target.checked)}
                    />{' '}
                    Smooth point
                  </label>
                  <button
                    className="soft"
                    disabled={knots.length < 3}
                    onClick={() => smoothKnots(() => true, !allSmooth)}
                  >
                    {allSmooth ? 'Make all corners' : 'Smooth all'}
                  </button>
                  <button
                    className="soft"
                    title="Make the shape as large as the canvas"
                    disabled={!routeLength(points).at(-1)}
                    onClick={() => path(fillCanvas(knots))}
                  >
                    Fill canvas
                  </button>
                  {knots.length > 24 && (
                    <button
                      className="soft"
                      title="Keep the shape and leave only the points it needs"
                      onClick={() => {
                        path(fitStroke(knots, 1.5));
                        pick(0);
                      }}
                    >
                      Fewer points
                    </button>
                  )}
                </div>
              )}
              <p>
                {draw
                  ? 'Follow the strip from its data input. Click to add points, or hold the button and draw. Hold Space and drag to move the view.'
                  : 'Drag a point to move it. Click a line to add one. Scroll to zoom, and drag an empty spot to move the view.'}
              </p>
            </>
          )}
          {p.ledCount !== null && (
            <StripLayout
              steps={layout}
              selected={0}
              part={partIndex}
              focus={focus}
              leds={p.ledCount}
              change={(next) => {
                const parts = next[0]!.segments?.map(({ name, leds }) => ({ name, leds })) ?? [
                  { name: 'Strip', leds: p.ledCount! },
                ];
                change({ ...p, design: { ...p.design, parts } });
              }}
            />
          )}
          {!planning && (
            <ReferencePanel
              id={p.id}
              view={() => ({ x: 0, y: -320, w: 480, h: 320 })}
              loaded={() => notify('')}
              failed={(e) => notify(e instanceof Error ? e.message : String(e))}
            />
          )}
        </div>
        <div className="designOptions">
          <h4>{planning ? 'Plan · not installed' : `Profile · ${linked} assigned`}</h4>
          <label>
            {planning ? 'Plan' : 'Profile'} name
            <input value={p.name} maxLength={80} onChange={(e) => change({ ...p, name: e.target.value })} />
          </label>
          <div className="two">
            <div>
              LED count
              {planning ? (
                <CountInput
                  label="Planned LED count"
                  value={p.ledCount}
                  min={Math.max(1, parts.length)}
                  change={resize}
                />
              ) : (
                <Num
                  label="Profile LED count"
                  min={parts.length}
                  max={4096}
                  value={p.ledCount!}
                  onValue={resize}
                />
              )}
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
              <select
                value={p.ledType ?? ''}
                onChange={(e) => change({ ...p, ledType: e.target.value ? +e.target.value : null })}
              >
                {planning && <option value="">Unknown</option>}
                {LED_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Color order
              <select
                value={p.colorOrder ?? ''}
                onChange={(e) => change({ ...p, colorOrder: e.target.value ? +e.target.value : null })}
              >
                {planning && <option value="">Unknown</option>}
                {COLOR_ORDERS.map((c, i) => (
                  <option key={c} value={i}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {planning ? (
            <>
              <p>
                {missing.length
                  ? 'Still needed: ' + missing.join(', ') + '. You can save the plan now and fill these in later.'
                  : 'Everything needed for a profile is filled in. Check it against the build first.'}
              </p>
              <button className="wide soft" disabled={!!issue || !!missing.length} onClick={createProfile}>
                Create profile from plan
              </button>
              <p>Plans stay out of show.bin. Earlier Studio versions cannot open a show that contains one.</p>
              {existing && (
                <button className="wide danger" onClick={deletePlan}>
                  Delete plan
                </button>
              )}
            </>
          ) : (
            <>
              <LightsInput
                label="Lights kept dark"
                lights={p.dark ?? []}
                leds={p.ledCount!}
                empty="None"
                change={(dark) => change({ ...p, dark: dark.length ? dark : undefined })}
              />
              <p>Such as strip run behind the frame, like 51–77, 140–144. No clip may light these.</p>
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
                  <button title={'Use ' + h.name} onClick={() => guard(() => copy(makeDraft(h)))}>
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
            </>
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
            <span>
              {issue ||
                (planning
                  ? 'Plans are kept in the show file. No receiver output until you create a profile.'
                  : 'Shape and named parts are saved with the hardware profile.')}
            </span>
            <button className="primary" disabled={!!issue} onClick={apply}>
              Save {p.kind}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
