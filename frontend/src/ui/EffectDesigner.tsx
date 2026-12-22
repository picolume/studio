import { ArrowLeft, ArrowRight, Copy, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  MAX_STOPS,
  customChanges,
  customStarts,
  describeStep,
  levelPercent,
  paletteAt,
  percentLevel,
  startCustom,
  toHex,
  trailLevel,
  type CustomStart,
} from '../core/customEffect';
import type { ColorStop, CustomEffect, EffectClock, Show } from '../core/model';
import { useEditor } from '../state/store';
import { Color } from './Color';
import { Btn, Num, drag, tint } from './kit';
import { NameInput } from './planFields';
import { looksIn } from '../core/parts';
import { PaletteControls } from './SavedLooks';
import './effect.css';

type Stops = CustomEffect['color']['stops'];
type Motion = NonNullable<CustomEffect['motion']>;
const plural = (n: number, what: string) => n + ' ' + what + (n === 1 ? '' : 's');

/** Colors already placed in the show, most used first. */
function showColors(show: Show) {
  const uses = new Map<string, number>();
  const add = (color: unknown) => {
    if (typeof color === 'string') uses.set(color.toLowerCase(), (uses.get(color.toLowerCase()) ?? 0) + 1);
  };
  for (const clip of show.clips)
    for (const part of looksIn(clip)) {
      part.custom?.color.stops.forEach((s) => add(s.color));
      if (part.keys) part.keys.forEach((k) => add(k.color));
      else add(part.params.color);
      add(part.params.color2);
    }
  uses.delete('#000000');
  return [...uses]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([color]) => color);
}

export function ClockInput({
  label,
  clock,
  change,
}: {
  label: string;
  clock: EffectClock;
  change: (next: EffectClock) => void;
}) {
  const bpm = useEditor((s) => s.show.tempo[0]?.bpm ?? 120);
  const counts = clock.unit === 'counts';
  return (
    <div className="effectClock">
      {label}
      <div className="inline">
        <Num
          label={label}
          min={0.05}
          max={3600}
          step={0.01}
          value={clock.value}
          onValue={(value) => change({ ...clock, value })}
        />
        <select
          aria-label={label + ' unit'}
          value={clock.unit}
          onChange={(e) => {
            // Keep the pace somebody is looking at when the unit changes.
            const unit = e.target.value as EffectClock['unit'];
            const value =
              unit === clock.unit ? clock.value : counts ? (clock.value * 60) / bpm : (clock.value * bpm) / 60;
            change({ unit, value: Math.max(0.05, Math.min(3600, Math.round(value * 1000) / 1000)) });
          }}
        >
          <option value="seconds">seconds</option>
          <option value="counts">counts</option>
        </select>
      </div>
    </div>
  );
}
function Level({ label, value, change }: { label: string; value: number; change: (level: number) => void }) {
  return (
    <div>
      {label}
      <Num
        label={label}
        unit="%"
        step={0.1}
        max={100}
        value={levelPercent(value)}
        onValue={(v) => change(percentLevel(v))}
      />
    </div>
  );
}
function Choice<T extends string>({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: T;
  options: [T, string, boolean?][];
  change: (value: T) => void;
}) {
  return (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value as T)}>
        {options.map(([id, text, disabled]) => (
          <option key={id} value={id} disabled={disabled}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="effectGroup" role="group" aria-label={title}>
      <h4>{title}</h4>
      {children}
    </div>
  );
}

function StopEditor({ color, change }: { color: CustomEffect['color']; change: (stops: Stops) => void }) {
  const [chosen, choose] = useState(0);
  const [draft, preview] = useState<Stops>();
  const show = useEditor((s) => s.show);
  const stops = draft ?? color.stops;
  const i = Math.min(chosen, stops.length - 1),
    current = stops[i]!;
  const bar = Array.from({ length: 101 }, (_, at) => toHex(paletteAt({ ...color, stops, loop: false }, at)));
  const edit = (patch: Partial<ColorStop>) => change(stops.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const limits = (j: number) => [(stops[j - 1]?.at ?? -1) + 1, (stops[j + 1]?.at ?? 101) - 1] as const;
  /** Colors trade places. Their positions on the bar stay put. */
  function swap(j: number) {
    const other = stops[j]!;
    change(
      stops.map((s, k) =>
        k === i
          ? { ...s, color: other.color, name: other.name }
          : k === j
            ? { ...s, color: current.color, name: current.name }
            : s,
      ),
    );
    choose(j);
  }
  /** Puts a color in the widest gap beside the chosen one, or null when both neighbors are touching. */
  function gap() {
    const [low, high] = [stops[i - 1]?.at ?? 0, stops[i + 1]?.at ?? 100];
    const after = high - current.at,
      before = current.at - low;
    if (Math.max(after, before) < 1 || (stops.length > 1 && Math.max(after, before) < 2)) return null;
    return after >= before
      ? { at: i === stops.length - 1 ? high : current.at + (after >> 1), index: i + 1 }
      : { at: i === 0 ? low : low + (before >> 1), index: i };
  }
  const room = stops.length < MAX_STOPS ? gap() : null;
  function insert(next: (at: number) => ColorStop) {
    if (!room) return;
    change([...stops.slice(0, room.index), next(room.at), ...stops.slice(room.index)]);
    choose(room.index);
  }
  const colors = showColors(show);
  return (
    <>
      <div className="stopBar" style={{ background: `linear-gradient(to right,${bar.join(',')})` }}>
        {stops.map((s, j) => (
          <button
            key={j}
            aria-label={(s.name || s.color) + ' at ' + s.at + '%'}
            aria-pressed={i === j}
            title="Drag to move this color"
            style={{ left: s.at + '%', background: s.color }}
            onClick={() => choose(j)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const [min, max] = limits(j);
              const at = Math.max(min, Math.min(max, s.at + (e.key === 'ArrowRight' ? 1 : -1)));
              change(stops.map((v, k) => (k === j ? { ...v, at } : v)));
              choose(j);
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              choose(j);
              const { width } = e.currentTarget.parentElement!.getBoundingClientRect();
              const [min, max] = limits(j);
              let next: Stops | undefined;
              drag(
                e,
                (dx) => {
                  const at = Math.max(min, Math.min(max, Math.round(s.at + (100 * dx) / width)));
                  next = color.stops.map((v, k) => (k === j ? { ...v, at } : v));
                  preview(next);
                },
                (cancel) => {
                  preview(undefined);
                  if (!cancel && next && next[j]!.at !== s.at) change(next);
                },
              );
            }}
          />
        ))}
      </div>
      <div className="between">
        <span>
          Color {i + 1} of {stops.length}
        </span>
        <div className="inline">
          <Btn title="Swap with the color before" disabled={!i} onClick={() => swap(i - 1)}>
            <ArrowLeft />
          </Btn>
          <Btn title="Swap with the color after" disabled={i === stops.length - 1} onClick={() => swap(i + 1)}>
            <ArrowRight />
          </Btn>
          <Btn title="Duplicate color" disabled={!room} onClick={() => insert((at) => ({ ...current, at }))}>
            <Copy />
          </Btn>
          <Btn
            title="Add a color"
            disabled={!room}
            onClick={() =>
              insert((at) => ({ at, color: toHex(paletteAt({ ...color, stops, loop: false }, at)), name: '' }))
            }
          >
            <Plus />
          </Btn>
          <Btn
            title="Remove color"
            disabled={stops.length === 1}
            onClick={() => change(stops.filter((_, j) => j !== i))}
          >
            <Trash2 />
          </Btn>
        </div>
      </div>
      <div className="effectFields">
        <label>
          Color name
          <input
            key={i + current.name}
            aria-label="Color name"
            placeholder="Optional"
            maxLength={32}
            defaultValue={current.name}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={(e) => {
              if (e.target.value.trim() !== current.name) edit({ name: e.target.value.trim() });
            }}
          />
        </label>
        {stops.length > 1 && (
          <div>
            Position
            <Num
              label="Color position"
              unit="%"
              min={limits(i)[0]}
              max={limits(i)[1]}
              value={current.at}
              onValue={(at) => edit({ at })}
            />
          </div>
        )}
      </div>
      <Color label="Color" value={current.color} change={(v) => edit({ color: v })} />
      {colors.length > 0 && (
        <div className="showColors" role="group" aria-label="Colors in this show">
          <small>In this show</small>
          {colors.map((v) => (
            <button
              key={v}
              aria-label={'Use ' + v}
              title={v}
              style={{ background: v }}
              onClick={() => edit({ color: v })}
            />
          ))}
        </div>
      )}
    </>
  );
}

/** Edits one custom effect. Color, motion and brightness never change each other. */
export function EffectDesigner({
  effect,
  leds,
  drawn,
  change,
}: {
  effect: CustomEffect;
  /** Lights in the part this plays on. */
  leds: number;
  /** Someone has drawn where these lights sit. */
  drawn: boolean;
  change: (next: CustomEffect) => void;
}) {
  const [opened] = useState(effect);
  const { color: c, motion: m, brightness: b } = effect;
  const color = (patch: Partial<CustomEffect['color']>) => change({ ...effect, color: { ...c, ...patch } });
  const bright = (patch: Partial<CustomEffect['brightness']>) =>
    change({ ...effect, brightness: { ...b, ...patch } });
  const move = (patch: Partial<Motion>) => m && change({ ...effect, motion: { ...m, ...patch } });
  const changes = customChanges(opened, effect);
  const moves = c.along === 'path' || c.along === 'height';
  const longest = m ? Math.max(0, leds - m.head) : 0;
  return (
    <div className="effectDesigner">
      <small>
        Preview only. Receivers cannot play custom effects yet, so a show that uses one will not export.
      </small>
      <div className="effectFields">
        <NameInput label="Effect name" value={effect.name} onValue={(name) => change({ ...effect, name })} />
        <label>
          Start over from
          <select
            aria-label="Start over from"
            value=""
            onChange={(e) => change(startCustom(e.target.value as CustomStart, c.stops[0]!.color))}
          >
            <option value="">Choose a look…</option>
            {Object.keys(customStarts).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <Group title="Color">
        <StopEditor color={c} change={(stops) => color({ stops })} />
        <PaletteControls color={c} change={color} />
        <div className="effectFields">
          <Choice
            label="Where colors go"
            value={c.along}
            options={[
              ['path', 'Along the path'],
              ['height', 'By height'],
              ['time', 'Over time'],
              ['head', 'On the moving head', !m],
            ]}
            change={(along) =>
              color({
                along,
                clock:
                  along === 'time'
                    ? (c.clock ?? { value: 8, unit: 'counts' })
                    : c.along === 'time'
                      ? null
                      : c.clock,
              })
            }
          />
          {c.stops.length > 1 && (
            <div>
              Edge softness
              <Num
                label="Edge softness"
                unit="%"
                max={100}
                value={c.softness}
                onValue={(softness) => color({ softness })}
              />
            </div>
          )}
          {c.stops.length > 1 && (
            <Choice
              label="Edges over time"
              value={c.soften ? 'change' : 'same'}
              options={[
                ['same', 'Stay the same'],
                ['change', 'Change while it plays'],
              ]}
              change={(v) =>
                color({
                  soften:
                    v === 'change' ? { to: c.softness < 50 ? 100 : 0, at: 2, for: 1, unit: 'seconds' } : undefined,
                })
              }
            />
          )}
          {c.stops.length > 1 && c.soften && (
            <>
              <div>
                Softness after
                <Num
                  label="Softness after"
                  unit="%"
                  max={100}
                  value={c.soften.to}
                  onValue={(to) => color({ soften: { ...c.soften!, to } })}
                />
              </div>
              <div>
                Starts changing at
                <Num
                  label="Edges start changing at"
                  step={0.05}
                  max={100000}
                  value={c.soften.at}
                  onValue={(at) => color({ soften: { ...c.soften!, at } })}
                />
              </div>
              <div>
                Change takes
                <Num
                  label="Edge change takes"
                  step={0.05}
                  max={100000}
                  value={c.soften.for}
                  onValue={(v) => color({ soften: { ...c.soften!, for: v } })}
                />
              </div>
              <Choice
                label="Measured in"
                value={c.soften.unit}
                options={[
                  ['seconds', 'seconds'],
                  ['counts', 'counts'],
                ]}
                change={(unit) => color({ soften: { ...c.soften!, unit } })}
              />
            </>
          )}
          {c.stops.length > 1 && c.along !== 'head' && (
            <Choice
              label="After the last color"
              value={c.loop ? 'loop' : 'stop'}
              options={[
                ['stop', c.along === 'time' ? 'Stay on it' : 'Stop there'],
                ['loop', 'Lead back to the first'],
              ]}
              change={(v) => color({ loop: v === 'loop' })}
            />
          )}
          {c.stops.length > 1 && c.along === 'path' && (
            <Choice
              label="Pattern length"
              value={c.size === null ? 'whole' : 'lights'}
              options={[
                ['whole', 'Whole part once'],
                ['lights', 'Repeat every…'],
              ]}
              change={(v) => color({ size: v === 'whole' ? null : Math.max(2, Math.min(leds, 20)) })}
            />
          )}
          {c.along === 'path' && c.size !== null && (
            <div>
              Repeat every
              <Num
                label="Lights in the pattern"
                unit="lights"
                min={2}
                max={4096}
                value={c.size}
                onValue={(size) => color({ size })}
              />
            </div>
          )}
          {c.along === 'time' && c.clock && (
            <ClockInput label="Color change lasts" clock={c.clock} change={(clock) => color({ clock })} />
          )}
          {moves && c.stops.length > 1 && (
            <Choice
              label="Color movement"
              value={c.clock ? (c.backward ? 'back' : 'ahead') : 'still'}
              options={[
                ['still', 'Stay in place'],
                ['ahead', c.along === 'height' ? 'Move up' : 'Move toward the end'],
                ['back', c.along === 'height' ? 'Move down' : 'Move toward the start'],
              ]}
              change={(v) =>
                color({
                  clock: v === 'still' ? null : (c.clock ?? { value: 8, unit: 'counts' }),
                  backward: v === 'back',
                })
              }
            />
          )}
          {moves && c.stops.length > 1 && c.clock && (
            <ClockInput label="One pattern takes" clock={c.clock} change={(clock) => color({ clock })} />
          )}
        </div>
        {c.along === 'height' && !drawn && (
          <p className="warning">
            Nobody has drawn where these lights sit, so the colors follow the path for now.
          </p>
        )}
      </Group>
      <Group title="Motion">
        <div className="effectFields">
          <Choice
            label="Movement"
            value={m ? 'head' : 'still'}
            options={[
              ['still', 'Light the whole part'],
              ['head', 'Moving head and trail'],
            ]}
            change={(v) => {
              if (v === 'head') return change({ ...effect, motion: startCustom().motion });
              change({ ...effect, motion: null, color: c.along === 'head' ? { ...c, along: 'path' } : c });
            }}
          />
          {m && <ClockInput label="One lap takes" clock={m.clock} change={(clock) => move({ clock })} />}
        </div>
        {m && (
          <>
            <small>
              {describeStep(m.clock, leds)} on {plural(leds, 'light')}.
            </small>
            <div className="effectFields">
              <div>
                Trail behind the head
                <Num
                  label="Trail behind the head"
                  unit="lights"
                  max={Math.max(longest, m.trail)}
                  value={m.trail}
                  onValue={(trail) => move({ trail })}
                />
              </div>
              <div>
                Head width
                <Num
                  label="Head width"
                  unit="lights"
                  min={1}
                  max={Math.max(leds, m.head)}
                  value={m.head}
                  onValue={(head) => move({ head })}
                />
              </div>
              <Level label="Head level" value={m.peak} change={(peak) => move({ peak })} />
              <Level label="End of trail" value={m.tail} change={(tail) => move({ tail })} />
              <Level label="Other lights" value={m.rest} change={(rest) => move({ rest })} />
              <Choice
                label="Trail fade"
                value={m.fade}
                options={[
                  ['even', 'Even'],
                  ['fast', 'Drops quickly'],
                  ['slow', 'Stays bright longer'],
                ]}
                change={(fade) => move({ fade })}
              />
              <Choice
                label="Path"
                value={m.closed ? 'closed' : 'open'}
                options={[
                  ['open', 'Open ends'],
                  ['closed', 'Closed loop'],
                ]}
                change={(v) => move({ closed: v === 'closed' })}
              />
            </div>
            <div className="between">
              Keep level with a longer run
              <button
                role="switch"
                aria-label="Keep level with a longer run"
                aria-checked={!!m.over}
                className="switch"
                onClick={() => move({ over: m.over ? undefined : Math.max(2, leds) })}
              >
                <span />
              </button>
            </div>
            {!!m.over && (
              <label>
                Lights in that run
                <Num
                  label="Lights in that run"
                  min={2}
                  max={4096}
                  value={m.over}
                  onValue={(over) => move({ over })}
                />
              </label>
            )}
            <div className="between">
              Reverse travel
              <button
                role="switch"
                aria-label="Reverse travel"
                aria-checked={m.reverse}
                className="switch"
                onClick={() => move({ reverse: !m.reverse })}
              >
                <span />
              </button>
            </div>
            <div>
              <b>
                {plural(m.head, 'head light')} + {plural(m.trail, 'trailing light')}
              </b>
              <ol className="trailLevels" aria-label="Level behind the head">
                {Array.from({ length: Math.min(24, m.head + m.trail + 1) }, (_, i) => {
                  const level = Math.round(trailLevel(m, i));
                  return (
                    <li key={i} style={tint(levelPercent(level) + '%')} title={level + ' of 255'}>
                      {Math.round(levelPercent(level))}
                    </li>
                  );
                })}
              </ol>
              {m.head + m.trail > leds && (
                <p className="warning">The head and trail are longer than these {plural(leds, 'light')}.</p>
              )}
            </div>
          </>
        )}
      </Group>
      <Group title="Brightness">
        <div className="effectFields">
          <Choice
            label="Over time"
            value={b.clock ? 'pulse' : 'steady'}
            options={[
              ['steady', 'Steady'],
              ['pulse', 'Rise and fall'],
            ]}
            change={(v) =>
              bright(
                v === 'pulse'
                  ? { clock: { value: 4, unit: 'counts' }, low: Math.min(b.low, b.high, 45) }
                  : { clock: null, low: b.high },
              )
            }
          />
          {b.clock ? (
            <>
              <ClockInput label="One pulse takes" clock={b.clock} change={(clock) => bright({ clock })} />
              <Level label="Lowest" value={b.low} change={(v) => bright({ low: Math.min(v, b.high) })} />
              <Level label="Highest" value={b.high} change={(v) => bright({ high: Math.max(v, b.low) })} />
            </>
          ) : (
            <Level label="Brightness" value={b.high} change={(v) => bright({ high: v, low: v })} />
          )}
        </div>
        <small>This scales the whole part. The hardware limit is separate and still applies last.</small>
      </Group>
      {(m || c.clock || b.clock || c.soften) && (
        <Group title="Clock">
          <Choice
            label="Movement starts with"
            value={effect.follows ?? 'clip'}
            options={[
              ['clip', 'This clip'],
              ['show', 'The show'],
            ]}
            change={(v) => change({ ...effect, follows: v === 'show' ? 'show' : undefined })}
          />
          <small>
            {effect.follows
              ? 'It runs from the start of the show, so a split or a new clip does not restart it.'
              : 'It starts again with every clip.'}
          </small>
        </Group>
      )}
      {changes.length > 0 && (
        <div className="effectChanges" role="group" aria-label="Changes">
          <div className="between">
            <b>Changed since you opened this</b>
            <button className="soft" onClick={() => change(opened)}>
              <RotateCcw />
              Put back
            </button>
          </div>
          <ul>
            {changes.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
