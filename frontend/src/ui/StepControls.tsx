import { CUSTOM, lightColor, startCustom } from '../core/customEffect';
import { EFFECTS, paramsFor } from '../core/effects';
import type { Place } from '../core/library';
import type { SequenceStep } from '../core/model';
import { Color } from './Color';
import { EffectDesigner } from './EffectDesigner';
import { Keyframes } from './Keyframes';
import { Num, tint } from './kit';
import { SavedControls } from './SavedLooks';

const effects = Object.values(EFFECTS).filter((d) => d.kind === 'native' || d.id === CUSTOM);

export function StepControls({
  step,
  update,
  shared = false,
  onSeek,
  hideDuration = false,
  leds,
  drawn,
  place,
}: {
  step: SequenceStep;
  update: (s: SequenceStep) => void;
  shared?: boolean;
  onSeek?: (at: number) => void;
  hideDuration?: boolean;
  /** Lights in the part this step plays on. */
  leds: number;
  drawn: boolean;
  /** Where this look sits in the show, when it is not a draft. */
  place?: Place;
}) {
  const params = EFFECTS[step.effect]!.params;
  const set = (key: string, value: string | number | boolean) =>
    update({ ...step, params: { ...step.params, [key]: value } });
  return (
    <div className="seqControls">
      <div className="seqFields">
        <div>
          Effect
          <select
            aria-label="Step effect"
            value={step.effect}
            onChange={(e) => {
              const effect = e.target.value;
              if (effect === CUSTOM)
                return update({
                  ...step,
                  effect,
                  params: {},
                  keys: undefined,
                  saved: undefined,
                  custom: startCustom('Traveling light', lightColor(step, '#38ceff')),
                });
              const next = paramsFor(effect);
              if (next.color && (step.params.color || step.custom)) next.color = lightColor(step);
              update({ ...step, effect, params: next, keys: undefined, custom: undefined, saved: undefined });
            }}
          >
            {!effects.some((d) => d.id === step.effect) && (
              <option value={step.effect}>{EFFECTS[step.effect]!.name}</option>
            )}
            {effects.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        {!hideDuration && (
          <div>
            {shared ? 'All parts · duration' : 'Duration'}
            <Num
              label="Step duration"
              value={step.length}
              min={0.125}
              max={100000}
              step={0.125}
              unit="beats"
              onValue={(length) => update({ ...step, length })}
            />
          </div>
        )}
      </div>
      <SavedControls
        look={step}
        leds={leds}
        place={place}
        change={({ effect, params, keys, custom, saved }) =>
          update({ ...step, effect, params, keys, custom, saved })
        }
      />
      {(['color', 'color2'] as const).map(
        (p) =>
          params.includes(p) &&
          (!step.keys || p === 'color2') && (
            <Color
              key={p}
              label={p === 'color' ? 'Color' : 'Secondary'}
              value={String(step.params[p])}
              change={(v) => set(p, v)}
            />
          ),
      )}
      {(['speed', 'width'] as const).map((p) => {
        if (step.keys || !params.includes(p)) return null;
        const v = Number(step.params[p]),
          max = p === 'speed' ? 5 : 1,
          label = p === 'speed' ? 'Speed' : 'Width';
        return (
          <div key={p} className="between">
            {label}
            <input
              type="range"
              aria-label={label}
              min=".05"
              step=".05"
              max={max}
              value={v}
              style={tint((100 * (v - 0.05)) / (max - 0.05) + '%')}
              onChange={(e) => set(p, +e.target.value)}
            />
            <span className="readout">{p === 'speed' ? v.toFixed(2) + '×' : Math.round(v * 100) + '%'}</span>
          </div>
        );
      })}
      {params.includes('reverse') && (
        <div className="between">
          Reverse
          <button
            role="switch"
            aria-label="Reverse"
            aria-checked={!!step.params.reverse}
            className="switch"
            onClick={() => set('reverse', !step.params.reverse)}
          >
            <span />
          </button>
        </div>
      )}
      {step.custom ? (
        <EffectDesigner
          effect={step.custom}
          leds={leds}
          drawn={drawn}
          change={(custom) => update({ ...step, custom })}
        />
      ) : (
        EFFECTS[step.effect]!.kind === 'native' && (
          <Keyframes step={step} onSeek={onSeek} change={(keys) => update({ ...step, keys })} />
        )
      )}
      {!params.length && !step.custom && <p>{EFFECTS[step.effect]!.description}</p>}
    </div>
  );
}
