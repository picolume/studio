import { useState } from 'react';
import { Split, Combine } from 'lucide-react';
import type { SequenceStep } from '../core/model';
import { moveBoundary, mergeSegment, splitSegment, stripLength } from '../core/segments';
import { RECEIVER_MAX_EVENTS } from '../core/compile';
import { drag, Num } from './kit';

export function StripLayout({
  steps,
  selected,
  part,
  leds,
  focus,
  change,
}: {
  steps: SequenceStep[];
  selected: number;
  part: number;
  leds: number;
  focus: (i: number) => void;
  change: (steps: SequenceStep[]) => void;
}) {
  const [merging, ask] = useState(false);
  const parts = steps[selected]!.segments;
  const current = parts?.[part];
  const first = parts ? stripLength(parts.slice(0, part)) + 1 : 1;
  const neighbor = parts?.[part + 1] ?? parts?.[part - 1];
  const split = (
    <button
      className="active"
      disabled={(current?.leds ?? leds) < 2 || (parts?.length ?? 1) >= RECEIVER_MAX_EVENTS}
      onClick={() => {
        ask(false);
        change(splitSegment(steps, part, leds));
        focus(part + 1);
      }}
    >
      <Split />
      {parts ? 'Split part' : 'Split strip'}
    </button>
  );
  if (!parts || !current)
    return (
      <div className="between seqSplit">
        <span>Use different effects on parts of this strip.</span>
        {split}
      </div>
    );
  let end = 0;
  return (
    <div className="stripLayout">
      <div className="partMap">
        {parts.map((p, i) => {
          const start = end + 1;
          end += p.leds;
          const last = end;
          return (
            <div key={i} style={{ flex: p.leds }} className={i === part ? 'chosen' : ''}>
              <button
                title={p.name + ' · LEDs ' + start + '–' + last}
                aria-label={'Select ' + p.name}
                aria-pressed={part === i}
                onClick={() => {
                  focus(i);
                  ask(false);
                }}
              >
                <span>{p.name || 'Unnamed'}</span>
                <small>
                  {start}–{last}
                </small>
              </button>
              {i < parts.length - 1 && (
                <button
                  className="partDivider"
                  title="Drag to resize adjacent parts"
                  aria-label={'Resize after ' + p.name}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      change(moveBoundary(steps, i, last + (e.key === 'ArrowRight' ? 1 : -1)));
                    }
                  }}
                  onPointerDown={(e) => {
                    const width = e.currentTarget.parentElement!.parentElement!.getBoundingClientRect().width;
                    focus(i);
                    ask(false);
                    drag(
                      e,
                      (dx) => change(moveBoundary(steps, i, last + (dx * leds) / width)),
                      (cancel) => {
                        if (cancel) change(steps);
                      },
                    );
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="partRow">
        <select
          aria-label="Selected part"
          value={part}
          onChange={(e) => {
            focus(+e.target.value);
            ask(false);
          }}
        >
          {parts.map((p, i) => (
            <option key={i} value={i}>
              {i + 1} · {p.name}
            </option>
          ))}
        </select>
        <input
          aria-label="Part name"
          placeholder="Part name"
          maxLength={32}
          value={current.name}
          onChange={(e) =>
            change(
              steps.map((s) => ({
                ...s,
                segments: s.segments!.map((p, i) => (i === part ? { ...p, name: e.target.value } : p)),
              })),
            )
          }
        />
        <span>LED {first} –</span>
        {part < parts.length - 1 ? (
          <Num
            label="Last LED"
            min={first}
            max={first + current.leds + parts[part + 1]!.leds - 2}
            value={first + current.leds - 1}
            onValue={(v) => change(moveBoundary(steps, part, v))}
          />
        ) : (
          <b>{leds}</b>
        )}
        {split}
        <button className="soft" onClick={() => ask(!merging)}>
          <Combine />
          Merge
        </button>
      </div>
      {merging && (
        <div className="between">
          <span>
            Replace “{neighbor?.name}” with “{current.name}” across all steps?
            {parts.length === 2 && current.later && ' Its later looks will be removed.'}
          </span>
          <button onClick={() => ask(false)}>Cancel</button>
          <button
            className="danger"
            onClick={() => {
              change(mergeSegment(steps, part));
              focus(Math.min(part, parts.length - 2));
              ask(false);
            }}
          >
            Merge parts
          </button>
        </div>
      )}
    </div>
  );
}
