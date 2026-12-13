import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { curves, type LightKey, type SequenceStep } from '../core/model';
import { addKey, animations, keyAt, presetKeys } from '../core/animation';
import { EFFECTS } from '../core/effects';
import { Btn, Num, drag } from './kit';
import { Color } from './Color';

export function Keyframes({
  step,
  change,
  onSeek,
}: {
  step: SequenceStep;
  change: (keys?: LightKey[]) => void;
  onSeek?: (at: number) => void;
}) {
  const [selected, select] = useState(0);
  const [draft, preview] = useState<LightKey[]>();
  const keys = draft ?? step.keys;
  const params = EFFECTS[step.effect]!.params;
  function apply(next: LightKey[], index: number) {
    change(next);
    select(index);
    onSeek?.(next[index]!.at);
  }
  if (!keys)
    return (
      <button className="soft wide" onClick={() => apply(presetKeys(step, 'Steady'), 0)}>
        {' '}
        <Plus /> Add keyframes
      </button>
    );
  const i = Math.min(selected, keys.length - 1),
    k = keys[i]!;
  const interior = i > 0 && i < keys.length - 1;
  const edit = (patch: Partial<LightKey>) =>
    apply(
      keys.map((a, j) => (i === j ? { ...a, ...patch } : a)),
      i,
    );
  function insert(at: number) {
    const next = addKey(keys!, at);
    if (next !== keys)
      apply(
        next,
        next.findIndex((a) => a.at === at),
      );
  }
  const gaps = keys.slice(1).map((b, j) => b.at - keys[j]!.at);
  const after = gaps[i] && gaps[i]! > 1 ? i : gaps.indexOf(Math.max(...gaps));
  const samples = Array.from({ length: 101 }, (_, j) => keyAt(keys, j));
  const gradient = samples.map((s) => 'rgb(' + s.rgb.join(',') + ')').join(',');
  return (
    <div className="keyEditor">
      <div className="between">
        <b>Keyframes · {keys.length}/16</b>
        <button title="Return to the static effect" onClick={() => change()}>
          Clear
        </button>
      </div>
      <select
        aria-label="Apply animation preset"
        value=""
        onChange={(e) => apply(presetKeys(step, e.target.value as (typeof animations)[number]), 0)}
      >
        <option value="" disabled>
          Apply a preset…
        </option>
        {animations
          .filter((a) =>
            a === 'Color drift' ? params.includes('color') : a === 'Accelerate' ? params.includes('speed') : true,
          )
          .map((a) => (
            <option key={a}>{a}</option>
          ))}
      </select>
      <div
        className="keyGraph"
        title="Drag points to change time and brightness. Double-click a gap to add a key."
        onDoubleClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          insert(Math.round((100 * (e.clientX - r.left)) / r.width));
        }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline
            points={samples.map((s) => s.at + ',' + (100 - s.brightness)).join(' ')}
            stroke="currentColor"
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth="2"
          />
        </svg>
        {keys.map((a, j) => (
          <button
            key={j}
            aria-pressed={i === j}
            aria-label={'Keyframe ' + (j + 1) + ' at ' + a.at + '%'}
            style={{
              left: a.at + '%',
              top: 100 - a.brightness + '%',
              background: params.includes('color') ? a.color : 'var(--accent)',
              zIndex: i === j ? 2 : 1,
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => {
              select(j);
              onSeek?.(a.at);
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              select(j);
              const box = e.currentTarget.parentElement!.getBoundingClientRect();
              let next = keys;
              drag(
                e,
                (dx, dy) => {
                  const at =
                    j === 0 || j === keys.length - 1
                      ? a.at
                      : Math.min(
                          keys[j + 1]!.at - 1,
                          Math.max(keys[j - 1]!.at + 1, Math.round(a.at + (100 * dx) / box.width)),
                        );
                  const brightness = Math.max(
                    0,
                    Math.min(100, Math.round(a.brightness - (100 * dy) / box.height)),
                  );
                  next = keys.map((b, n) => (n === j ? { ...a, at, brightness } : b));
                  preview(next);
                },
                (cancel) => {
                  preview(undefined);
                  if (!cancel && next !== keys) apply(next, j);
                },
              );
            }}
          />
        ))}
      </div>
      {params.includes('color') && (
        <div className="colorTrack" style={{ background: 'linear-gradient(to right,' + gradient + ')' }} />
      )}
      <div className="between">
        <span>
          Key {i + 1} · {k.at}%
        </span>
        <div className="inline">
          <button
            className="soft"
            disabled={keys.length >= 16}
            onClick={() => insert(keys[after]!.at + Math.round(gaps[after]! / 2))}
          >
            <Plus />
            Key
          </button>
          <Btn
            title="Delete keyframe"
            disabled={!interior}
            onClick={() =>
              apply(
                keys.filter((_, j) => j !== i),
                i - 1,
              )
            }
          >
            <Trash2 />
          </Btn>
        </div>
      </div>
      <div className="keyFields">
        <div>
          Brightness
          <Num
            label="Key brightness"
            unit="%"
            value={k.brightness}
            max={100}
            onValue={(n) => edit({ brightness: Math.round(n) })}
          />
        </div>
        {interior && (
          <div>
            Time
            <Num
              label="Key time"
              unit="%"
              value={k.at}
              min={keys[i - 1]!.at + 1}
              max={keys[i + 1]!.at - 1}
              onValue={(n) => edit({ at: Math.round(n) })}
            />
          </div>
        )}
        {params.includes('speed') && (
          <div>
            Speed
            <Num
              label="Key speed"
              unit="×"
              value={k.speed}
              step={0.05}
              min={0.05}
              max={5}
              onValue={(n) => edit({ speed: n })}
            />
          </div>
        )}
        {params.includes('width') && (
          <div>
            Width
            <Num
              label="Key width"
              unit="%"
              value={k.width * 100}
              min={5}
              max={100}
              onValue={(n) => edit({ width: Math.round(n) / 100 })}
            />
          </div>
        )}
        {i < keys.length - 1 && (
          <div>
            To next key
            <select
              aria-label="Easing to next key"
              value={k.curve}
              onChange={(e) => edit({ curve: e.target.value as LightKey['curve'] })}
            >
              {curves.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      {params.includes('color') && <Color label="Key color" value={k.color} change={(color) => edit({ color })} />}
    </div>
  );
}
