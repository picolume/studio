import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Focus, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { effectName, lightColor } from '../core/customEffect';
import { newId } from '../core/ids';
import {
  MAX_LAYERS,
  blendNames,
  countLights,
  formatLights,
  layerModes,
  newLayer,
  parseLights,
} from '../core/layers';
import type { LayerMode, LightBlend, LightLayer, LightRange, PropDesign, SequenceStep } from '../core/model';
import type { LayerView } from '../core/render';
import { ClockInput } from './EffectDesigner';
import { Btn, Num } from './kit';
import { NameInput } from './planFields';
import { StepControls } from './StepControls';
import './effect.css';

/** Takes "83–89, 100". Keeps the last good value until the text makes sense. */
export function LightsInput({
  label,
  lights,
  leds,
  empty,
  change,
}: {
  label: string;
  lights: LightRange[];
  leds: number;
  /** What no numbers means here. */
  empty: string;
  change: (lights: LightRange[]) => void;
}) {
  const [text, input] = useState<string | null>(null);
  const read = text === null ? lights : parseLights(text, leds);
  return (
    <label>
      {label}
      <input
        aria-label={label}
        aria-invalid={!read}
        placeholder={empty}
        value={text ?? formatLights(lights)}
        onChange={(e) => input(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') input(null);
        }}
        onBlur={() => {
          if (text !== null && read && formatLights(read) !== formatLights(lights)) change(read);
          input(null);
        }}
      />
      {!read && <small role="alert">Use numbers from 1 to {leds}, like 83–89, 100. List each light once.</small>}
    </label>
  );
}

export function BlendControls({ step, change }: { step: SequenceStep; change: (blend?: LightBlend) => void }) {
  const { blend } = step;
  return (
    <div className="effectFields">
      <label>
        Starts with
        <select
          aria-label="Starts with"
          value={blend?.kind ?? 'cut'}
          onChange={(e) => {
            const kind = e.target.value;
            if (kind === 'cut') change(undefined);
            else
              change({
                length: { value: 1, unit: 'counts' },
                hold: false,
                ...blend,
                kind: kind as LightBlend['kind'],
              });
          }}
        >
          <option value="cut">Cut</option>
          {Object.entries(blendNames).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {blend && (
        <>
          <ClockInput label="Blend takes" clock={blend.length} change={(length) => change({ ...blend, length })} />
          <label>
            The look before
            <select
              aria-label="The look before"
              value={blend.hold ? 'hold' : 'move'}
              onChange={(e) => change({ ...blend, hold: e.target.value === 'hold' })}
            >
              <option value="move">Keeps moving</option>
              <option value="hold">Holds its last frame</option>
            </select>
          </label>
        </>
      )}
    </div>
  );
}

export function LayerControls({
  step,
  leds,
  parts,
  drawn,
  clipId,
  view,
  look,
  change,
}: {
  step: SequenceStep;
  leds: number;
  parts: PropDesign['parts'];
  drawn: boolean;
  clipId: string;
  view: LayerView | null;
  look: (view: LayerView | null) => void;
  change: (layers?: LightLayer[]) => void;
}) {
  const layers = step.layers ?? [];
  const [picked, pick] = useState<string | null>(null);
  const at = layers.findIndex((l) => l.id === picked);
  const layer = layers[at];
  const save = (next: LightLayer[]) => change(next.length ? next : undefined);
  const update = (patch: Partial<LightLayer>) =>
    save(layers.map((l) => (l.id === layer!.id ? { ...l, ...patch } : l)));
  const move = (by: number) => {
    const next = layers.filter((l) => l !== layer);
    next.splice(at + by, 0, layer!);
    save(next);
  };
  const hidden = view?.clipId === clipId ? view.hidden : [];
  const only = view?.clipId === clipId ? view.only : null;
  const see = (next: Partial<LayerView>) => {
    const full = { clipId, hidden, only, ...next };
    look(full.hidden.length || full.only ? full : null);
  };
  const add = () => {
    let n = layers.length + 1;
    while (layers.some((l) => l.name === 'Layer ' + n)) n++;
    const first = parts.length > 1 ? parts[0]!.leds : leds;
    const made = newLayer('Layer ' + n, [{ from: 1, to: Math.min(first, leds) }]);
    save([...layers, made]);
    pick(made.id);
  };
  let start = 1;
  const choices = parts.map((p) => {
    const range = { from: start, to: start + p.leds - 1 };
    start += p.leds;
    return { name: p.name, range };
  });
  return (
    <div className="layerControls">
      <div className="between">
        <h4>Layers</h4>
        <button className="active" disabled={layers.length >= MAX_LAYERS} onClick={add}>
          <Plus />
          Add layer
        </button>
      </div>
      {!layers.length && <p>Add a layer to light some of these LEDs differently while the rest keep going.</p>}
      {layers.length > 0 && (
        <ul className="layerList" aria-label="Layers, top first">
          {[...layers].reverse().map((l) => (
            <li key={l.id} className={l.off ? 'off' : ''}>
              <button aria-pressed={l === layer} onClick={() => pick(l === layer ? null : l.id)}>
                <em style={{ background: lightColor(l) }} />
                <span>
                  <b>{l.name}</b>
                  <small>
                    {l.lights.length ? formatLights(l.lights) : 'Whole strip'} · {layerModes[l.mode].name}
                    {l.off ? ' · left out' : ''}
                  </small>
                </span>
              </button>
              <Btn
                title={(only === l.id ? 'Stop isolating ' : 'Preview only ') + l.name}
                active={only === l.id}
                onClick={() => see({ only: only === l.id ? null : l.id })}
              >
                <Focus />
              </Btn>
              <Btn
                title={(hidden.includes(l.id) ? 'Show ' : 'Hide ') + l.name + ' in the preview'}
                active={hidden.includes(l.id)}
                onClick={() =>
                  see({ hidden: hidden.includes(l.id) ? hidden.filter((h) => h !== l.id) : [...hidden, l.id] })
                }
              >
                {hidden.includes(l.id) ? <EyeOff /> : <Eye />}
              </Btn>
            </li>
          ))}
          <li className="base">
            <span>Under them all: {step.segments ? step.segments.length + ' parts' : effectName(step)}</span>
          </li>
        </ul>
      )}
      {(only || hidden.length > 0) && (
        <p className="warning" role="status">
          {only
            ? 'You are previewing one layer by itself. The show still uses all of them. '
            : 'Hidden layers are only hidden here. They are still in the show. '}
          <button onClick={() => look(null)}>Show everything</button>
        </p>
      )}
      {layer && (
        <div className="effectGroup" role="group" aria-label={'Edit ' + layer.name}>
          <div className="inline">
            <Btn title="Move layer up" disabled={at === layers.length - 1} onClick={() => move(1)}>
              <ArrowUp />
            </Btn>
            <Btn title="Move layer down" disabled={!at} onClick={() => move(-1)}>
              <ArrowDown />
            </Btn>
            <Btn
              title="Duplicate layer"
              disabled={layers.length >= MAX_LAYERS}
              onClick={() => {
                const copy = {
                  ...structuredClone(layer),
                  id: newId('layer'),
                  name: layer.name.slice(0, 75) + ' copy',
                };
                save(layers.flatMap((l) => (l === layer ? [l, copy] : [l])));
                pick(copy.id);
              }}
            >
              <Copy />
            </Btn>
            <Btn title="Delete layer" onClick={() => save(layers.filter((l) => l !== layer))}>
              <Trash2 />
            </Btn>
            <span className="grow" />
            <label className="inline">
              In the show
              <button
                role="switch"
                aria-label="Layer in the show"
                aria-checked={!layer.off}
                className="switch"
                onClick={() => update({ off: layer.off ? undefined : true })}
              >
                <span />
              </button>
            </label>
          </div>
          <div className="effectFields">
            <NameInput label="Layer name" value={layer.name} onValue={(name) => update({ name })} />
            <LightsInput
              key={layer.id}
              label="Lights"
              lights={layer.lights}
              leds={leds}
              empty="Whole strip"
              change={(lights) => update({ lights })}
            />
            <label>
              Choose a part
              <select
                aria-label="Choose a part"
                value=""
                onChange={(e) =>
                  update({ lights: e.target.value === 'all' ? [] : [choices[+e.target.value]!.range] })
                }
              >
                <option value="">
                  {layer.lights.length ? countLights(layer.lights) + ' lights' : 'Whole strip'}
                </option>
                <option value="all">Whole strip</option>
                {choices.length > 1 &&
                  choices.map((c, i) => (
                    <option key={i} value={i}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="effectFields">
            <label>
              Over the lights below
              <select
                aria-label="Over the lights below"
                value={layer.mode}
                onChange={(e) => {
                  const mode = e.target.value as LayerMode;
                  // Half shows both colors. A full mix would look like Replace.
                  update({ mode, amount: mode === 'mix' ? 50 : 100 });
                }}
              >
                {Object.entries(layerModes).map(([id, m]) => (
                  <option key={id} value={id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            {layer.mode !== 'replace' && (
              <div>
                Amount
                <Num
                  label="Layer amount"
                  unit="%"
                  max={100}
                  value={layer.amount}
                  onValue={(amount) => update({ amount })}
                />
              </div>
            )}
          </div>
          <small>{layerModes[layer.mode].about}</small>
          <div className="effectFields">
            <label>
              Shows
              <select
                aria-label="Layer shows"
                value={layer.for === null ? 'all' : 'part'}
                onChange={(e) => update(e.target.value === 'all' ? { at: 0, for: null } : { for: 1 })}
              >
                <option value="all">The whole time</option>
                <option value="part">Part of the time</option>
              </select>
            </label>
            {layer.for !== null && (
              <>
                <div>
                  Starts after
                  <Num
                    label="Layer starts after"
                    step={0.05}
                    max={100000}
                    value={layer.at}
                    onValue={(v) => update({ at: v })}
                  />
                </div>
                <div>
                  Lasts
                  <Num
                    label="Layer lasts"
                    min={0.01}
                    step={0.05}
                    max={100000}
                    value={layer.for}
                    onValue={(v) => update({ for: v })}
                  />
                </div>
                <label>
                  Measured in
                  <select
                    aria-label="Layer time unit"
                    value={layer.unit}
                    onChange={(e) => update({ unit: e.target.value as LightLayer['unit'] })}
                  >
                    <option value="counts">counts</option>
                    <option value="seconds">seconds</option>
                  </select>
                </label>
              </>
            )}
          </div>
          <StepControls
            key={layer.id}
            step={{
              effect: layer.effect,
              params: layer.params,
              keys: layer.keys,
              custom: layer.custom,
              length: step.length,
            }}
            leds={layer.lights.length ? countLights(layer.lights) : leds}
            drawn={drawn}
            hideDuration
            update={({ effect, params, keys, custom }) => update({ effect, params, keys, custom })}
          />
        </div>
      )}
    </div>
  );
}
